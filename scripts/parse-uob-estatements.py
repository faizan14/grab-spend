#!/usr/bin/env python3
"""Parse UOB Thailand eStatement PDFs into data/bank-statement.json."""
from __future__ import annotations

import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

import pymupdf

MONTHS = {
    m: i
    for i, m in enumerate(
        ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
        1,
    )
}
DATE_RE = re.compile(r"^(\d{2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$")
AMT_RE = re.compile(r"^([\d,]+\.\d{2})\s*$")
SKIP = {
    "BALANCE B/F",
    "BALANCE C/F",
    "Total",
    "Payment",
    "THB",
    "TH",
    "Trans Date",
    "Value Date",
    "Description",
    "Withdrawals",
    "Deposits",
    "Balance",
}
VENDOR_RULES = [
    # Specific merchants before mall / market location labels (e.g. UNIQLO-EMQUARTIER).
    (re.compile(r"GRAB", re.I), "Grab"),
    (re.compile(r"K\s*SHOP", re.I), "K Shop"),
    (re.compile(r"BANGKOK BANK MERCHAN", re.I), "Bangkok Bank Merchant"),
    (re.compile(r"UNIQLO", re.I), "Uniqlo"),
    (re.compile(r"IKEA", re.I), "IKEA"),
    (re.compile(r"APPLE", re.I), "Apple"),
    (re.compile(r"2C2P.*BTASKEE|BTASKEE", re.I), "BTaskee"),
    (re.compile(r"2C2P.*AGODA|2C2P_AGODA", re.I), "Agoda (2C2P)"),
    (re.compile(r"2C2P.*TRIP|TRIP\.COM", re.I), "Trip.com"),
    (re.compile(r"BEIRUT", re.I), "Beirut Restaurant"),
    (re.compile(r"MANEE", re.I), "SCB Manee Shop"),
    (re.compile(r"AGODA SERVICES|AGODA", re.I), "Agoda payroll / services"),
    (re.compile(r"BIG\s*C", re.I), "Big C"),
    (re.compile(r"BEAM\s*CHECKOUT", re.I), "Beam Checkout"),
    (re.compile(r"LINE\s*PAY|LINEPAY", re.I), "LINE Pay"),
    (re.compile(r"MRT|BEM", re.I), "MRT / BEM"),
    (re.compile(r"WITHHOLD", re.I), "Withholding tax"),
    (re.compile(r"INTEREST|BONUS INTEREST", re.I), "Interest"),
    (re.compile(r"TOPS", re.I), "Tops"),
    (re.compile(r"H\s*&\s*M|H&M", re.I), "H&M"),
    (re.compile(r"ZARA", re.I), "Zara"),
    (re.compile(r"SKECHERS", re.I), "Skechers"),
    (re.compile(r"KINOKUNIYA", re.I), "Kinokuniya"),
    (re.compile(r"POWERBUY", re.I), "PowerBuy"),
    (re.compile(r"WATSONS", re.I), "Watsons"),
    (re.compile(r"B2S", re.I), "B2S"),
    (re.compile(r"EMQUARTIER|GOURMET\s*MARKET", re.I), "EmQuartier Gourmet Market"),
    (re.compile(r"CENTRAL", re.I), "Central Department Store"),
]


def period_year(text: str) -> int:
    m = re.search(r"Period:\s*\d{2}\s+\w+\s+(\d{4})\s+to", text)
    return int(m.group(1)) if m else 2026


def is_code(s: str) -> bool:
    if re.fullmatch(r"\d{6,}", s):
        return True
    if (
        re.fullmatch(r"[0-9A-Za-z*]{8,}", s)
        and sum(c.isdigit() for c in s) >= 4
        and " " not in s
    ):
        return True
    if s.startswith(("EXT", "KB", "000", "14B", "918", "333")):
        return True
    return False


def join_merchant(desc_lines: list[str]) -> str:
    parts: list[str] = []
    for line in desc_lines:
        s = re.sub(r"\s+", " ", line).strip()
        if not s or s in SKIP or is_code(s):
            continue
        if s.upper() in {"TH", "THAILAND"}:
            continue
        parts.append(s)
    text = " ".join(parts)
    text = re.sub(r"\s+BANGKOK(?:\s+TH)?$", "", text, flags=re.I)
    text = re.sub(r"\s+SAMUTPRAKAN.*$", "", text, flags=re.I)
    text = re.sub(r"\(\*\)$", "", text).strip()
    return text


def vendor_of(kind: str, desc_lines: list[str]) -> str:
    blob = " ".join([kind] + desc_lines)
    for rx, name in VENDOR_RULES:
        if rx.search(blob):
            return name
    kind_up = kind.upper()
    if kind_up.startswith("CASH WD"):
        return "ATM cash withdrawal"
    if kind_up.startswith("TRF WD"):
        return "ATM transfer out"
    if kind_up.startswith("TRF DEP") or kind_up.startswith("FUNDS TRF") or kind_up == "CASH":
        return "Deposit / transfer in"
    if kind_up.startswith("CREDIT ADJ"):
        return "Credit adjustment"
    if kind_up.startswith("CA TRF OUT"):
        merchant = join_merchant(desc_lines)
        return merchant or "PromptPay transfer"
    merchant = join_merchant(desc_lines)
    if merchant:
        return merchant.title() if merchant.isupper() and len(merchant) > 3 else merchant
    return kind.title()


def direction_of(kind: str) -> str:
    u = kind.upper()
    if "WITHHOLD" in u:
        return "debit"
    if u.startswith("MISC CR") or "INTEREST CREDIT" in u or "BONUS INTEREST" in u:
        return "credit"
    if u.startswith("CREDIT ADJ"):
        return "credit"
    if u.startswith("TRF DEP") or u.startswith("FUNDS TRF"):
        return "credit"
    if u.startswith("CA TRF IN"):
        return "credit"
    if u == "CASH" or (u.startswith("CASH ") and "WD" not in u):
        return "credit"
    if u.startswith("CASH WD") or u.startswith("TRF WD"):
        return "debit"
    if u.startswith("CA TRF OUT") or u.startswith("MISC DR"):
        return "debit"
    return "debit"


def parse_file(path: Path) -> list[dict]:
    doc = pymupdf.open(path)
    text = "\n".join(page.get_text("text") for page in doc)
    year = period_year(text)
    if "Account Transaction Details" in text:
        text = text.split("Account Transaction Details", 1)[1]
    for end in ("End of Transaction Details", "สิ้นสุดรายการเดินบัญชี"):
        if end in text:
            text = text.split(end, 1)[0]
    noise = {
        "รายการเดินบัญชี",
        "Account Transaction Details",
        "วันที่ทำรายการ",
        "Trans Date",
        "วันที่มีผล",
        "Value Date",
        "รายละเอียด",
        "Description",
        "ถอน บาท",
        "Withdrawals",
        "ฝาก บาท",
        "Deposits",
        "ยอดคงเหลือ",
        "Balance",
        "THB",
    }
    lines = [
        ln.strip()
        for ln in text.splitlines()
        if ln.strip()
        and ln.strip() not in noise
        and not ln.strip().startswith("Page ")
        and "UOB STASH" not in ln.strip()
    ]

    txns: list[dict] = []
    i = 0
    while i < len(lines):
        m1 = DATE_RE.match(lines[i])
        if not m1 or i + 1 >= len(lines) or not DATE_RE.match(lines[i + 1]):
            i += 1
            continue
        day, mon = int(m1.group(1)), MONTHS[m1.group(2)]
        date_iso = f"{year:04d}-{mon:02d}-{day:02d}T12:00:00+07:00"
        i += 2
        if i >= len(lines):
            break
        kind = lines[i]
        i += 1
        if kind == "BALANCE B/F":
            while i < len(lines) and not (
                DATE_RE.match(lines[i])
                and i + 1 < len(lines)
                and DATE_RE.match(lines[i + 1])
            ):
                i += 1
            continue
        if kind == "Total":
            break
        desc: list[str] = []
        amounts: list[float] = []
        while i < len(lines):
            if DATE_RE.match(lines[i]) and i + 1 < len(lines) and DATE_RE.match(lines[i + 1]):
                break
            if AMT_RE.match(lines[i]):
                amounts.append(float(lines[i].replace(",", "")))
                i += 1
                while i < len(lines) and AMT_RE.match(lines[i]):
                    amounts.append(float(lines[i].replace(",", "")))
                    i += 1
                break
            desc.append(lines[i])
            i += 1
        if not amounts:
            continue
        amount = amounts[0]
        direction = direction_of(kind)
        vendor = vendor_of(kind, desc)
        description = " / ".join(
            re.sub(r"\s+", " ", x).strip()
            for x in [kind] + desc
            if x and x not in SKIP and not is_code(x)
        )
        raw = f"{date_iso}|{vendor}|{description}|{amount}|{direction}|{path.name}"
        tid = hashlib.sha256(raw.encode()).hexdigest()[:24]
        txns.append(
            {
                "id": tid,
                "dateTime": date_iso,
                "vendor": vendor,
                "description": description,
                "currency": "THB",
                "amount": round(amount, 2),
                "direction": direction,
                "sourceFile": path.name,
            }
        )
    return txns


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    pdf_dir = root / "data" / "bank"
    out = root / "data" / "bank-statement.json"
    files = sorted(pdf_dir.glob("*.pdf"))
    if not files:
        print(f"No PDFs in {pdf_dir}", file=sys.stderr)
        return 1
    all_txns: list[dict] = []
    for path in files:
        parsed = parse_file(path)
        print(f"{path.name}: {len(parsed)} rows")
        all_txns.extend(parsed)
    seen: set[str] = set()
    uniq: list[dict] = []
    for row in all_txns:
        if row["id"] in seen:
            continue
        seen.add(row["id"])
        uniq.append(row)
    uniq.sort(key=lambda t: t["dateTime"])
    out.write_text(json.dumps(uniq, ensure_ascii=False, indent=2) + "\n")
    debit = sum(t["amount"] for t in uniq if t["direction"] == "debit")
    credit = sum(t["amount"] for t in uniq if t["direction"] == "credit")
    print(f"Wrote {len(uniq)} unique rows -> {out}")
    print(f"Debit {debit:.2f} | Credit {credit:.2f}")
    print("Top vendors:", Counter(t["vendor"] for t in uniq).most_common(12))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
