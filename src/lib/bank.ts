import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "./db";

export type BankTxnSeed = {
  id?: string;
  dateTime: string;
  vendor: string;
  description?: string | null;
  currency?: string;
  amount: number | string;
  direction?: "debit" | "credit";
};

export type BankTxnRow = {
  id: string;
  owner: string;
  date_time: string;
  vendor: string;
  description: string | null;
  currency: string;
  amount: string | number;
  direction: string;
  source: string;
  synced_at: string;
};

export type VendorGroup = {
  vendor: string;
  amount: number;
  count: number;
  transactions: BankTxnRow[];
};

function txnId(row: BankTxnSeed): string {
  if (row.id?.trim()) return row.id.trim();
  const raw = [
    row.dateTime,
    row.vendor,
    row.description ?? "",
    String(row.amount),
    row.direction ?? "debit",
  ].join("|");
  return createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

/** Load committed seed JSON (produced from a bank statement PDF). */
export async function loadBankStatementSeed(): Promise<BankTxnSeed[]> {
  try {
    const path = join(process.cwd(), "data", "bank-statement.json");
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw) as BankTxnSeed[] | { transactions: BankTxnSeed[] };
    if (Array.isArray(parsed)) return parsed;
    return Array.isArray(parsed.transactions) ? parsed.transactions : [];
  } catch {
    return [];
  }
}

export async function upsertBankTransactions(
  owner: string,
  rows: BankTxnSeed[],
  source: "pdf" | "manual" = "pdf",
): Promise<number> {
  let n = 0;
  for (const row of rows) {
    const vendor = (row.vendor || "Unknown").trim() || "Unknown";
    const amount = Number(row.amount) || 0;
    const direction = row.direction === "credit" ? "credit" : "debit";
    await sql(
      `insert into bank_transactions (
        id, owner, date_time, vendor, description, currency, amount, direction, source, synced_at
      ) values ($1,$2,$3::timestamptz,$4,$5,$6,$7::numeric,$8,$9,now())
      on conflict (owner, id) do update set
        date_time = excluded.date_time,
        vendor = excluded.vendor,
        description = excluded.description,
        currency = excluded.currency,
        amount = excluded.amount,
        direction = excluded.direction,
        source = excluded.source,
        synced_at = now()`,
      [
        txnId(row),
        owner,
        row.dateTime,
        vendor,
        row.description ?? null,
        row.currency || "THB",
        amount,
        direction,
        source,
      ],
    );
    n += 1;
  }
  return n;
}

export async function ensureBankSeed(owner: string): Promise<{
  seeded: boolean;
  count: number;
}> {
  const existing = await sql<{ c: string }>(
    `select count(*)::text as c from bank_transactions where owner = $1`,
    [owner],
  );
  const count = Number(existing[0]?.c ?? 0);
  if (count > 0) return { seeded: false, count };

  const seed = await loadBankStatementSeed();
  if (seed.length === 0) return { seeded: false, count: 0 };
  const n = await upsertBankTransactions(owner, seed, "pdf");
  return { seeded: true, count: n };
}

export async function listBankByVendor(owner: string): Promise<{
  spent: number;
  received: number;
  count: number;
  vendors: VendorGroup[];
}> {
  const rows = await sql<BankTxnRow>(
    `select * from bank_transactions
     where owner = $1
     order by vendor asc, date_time desc`,
    [owner],
  );

  const map = new Map<string, VendorGroup>();
  let spent = 0;
  let received = 0;
  for (const row of rows) {
    const amount = Number(row.amount) || 0;
    if (row.direction === "credit") received += amount;
    else spent += amount;
    const key = row.vendor || "Unknown";
    const group = map.get(key) ?? {
      vendor: key,
      amount: 0,
      count: 0,
      transactions: [],
    };
    // Vendor section totals: spend positive, credits reduce the section total.
    group.amount += row.direction === "credit" ? -amount : amount;
    group.count += 1;
    group.transactions.push(row);
    map.set(key, group);
  }

  const vendors = [...map.values()].sort((a, b) => {
    // Prefer highest spend (positive), then largest credit magnitude.
    if (a.amount !== b.amount) return b.amount - a.amount;
    return a.vendor.localeCompare(b.vendor);
  });
  return { spent, received, count: rows.length, vendors };
}
