/**
 * Classification sanity check against data/bank-statement.json.
 * Mirrors src/lib/bank-categories.ts — keep in sync when rules change.
 * Run: node scripts/verify-bank-categories.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function includesAny(hay, needles) {
  return needles.some((n) => hay.includes(n));
}

function hasFeeToken(hay) {
  return (
    /\bwithhold(?:ing)?(?:\s+tax)?\b/.test(hay) ||
    /\b(?:bank|service|card|atm|transfer|fx|foreign)\s+(?:fee|charge|charges)\b/.test(
      hay,
    ) ||
    /\b(?:fee|fees|charges?)\b/.test(hay) ||
    /\b(?:gst|vat|stamp\s+duty|commission|fx\s*markup|markup)\b/.test(hay)
  );
}

const RULES = [
  {
    category: "fees",
    test: (v, d) => hasFeeToken(`${v} ${d}`),
  },
  {
    category: "income",
    test: (v, d, dir) => {
      const hay = `${v} ${d}`;
      if (
        includesAny(hay, [
          "ca trf in",
          "trf dep",
          "funds trf",
          "interest credit",
          "bonus interest",
          "credit adj",
          "misc cr",
          "misc credit",
        ])
      ) {
        return true;
      }
      return (
        dir === "credit" &&
        includesAny(hay, [
          "agoda payroll",
          "agoda services",
          "salary",
          "interest",
          "deposit / transfer",
        ])
      );
    },
  },
  {
    category: "shopping",
    test: (v, d) =>
      includesAny(`${v} ${d}`, [
        "uniqlo",
        "ikea",
        "zara",
        "skechers",
        "apple",
        "h&m",
        "kinokuniya",
        "powerbuy",
        "watsons",
        "b2s",
        "office mate",
        "officemate",
        "asia books",
      ]),
  },
  {
    category: "groceries",
    test: (v, d) =>
      includesAny(`${v} ${d}`, [
        "big c",
        "gourmet market",
        "emquartier-gourmet",
        "isf foods",
        "tops",
        "villa market",
        "foodland",
      ]),
  },
  {
    category: "dining",
    test: (v, d) =>
      includesAny(`${v} ${d}`, [
        "restaurant",
        "beirut",
        "food hall",
        "siam paragon food",
        "yogurtland",
        "long john",
        "laem charoen",
        "swensens",
        "mcdonald",
        "mcd-",
        "elbasha",
        "cafe",
        "coffee",
        "sunmoulin",
      ]),
  },
  {
    category: "transport",
    test: (v, d) =>
      includesAny(`${v} ${d}`, [
        "grab",
        "grabtaxi",
        "mrt",
        "bem",
        "fare payment",
        "bts",
        "taxi",
      ]),
  },
  {
    category: "home_services",
    test: (v, d) =>
      includesAny(`${v} ${d}`, [
        "btaskee",
        "2c2p / btaskee",
        "logistics",
        "emspher",
      ]),
  },
  {
    category: "utilities",
    test: (v, d) =>
      includesAny(`${v} ${d}`, [
        "metropolitan electri",
        "trueiservice",
        "true i",
        "opn*true",
        "water",
        "electric",
      ]),
  },
  {
    category: "shopping",
    test: (v, d) =>
      includesAny(`${v} ${d}`, [
        "central dept",
        "central world",
        "centralworld",
        "paragon",
        "mega bang",
        "mjt-",
      ]),
  },
  {
    category: "transfers",
    test: (v, d) =>
      includesAny(`${v} ${d}`, [
        "promptpay",
        "bangkok bank merchan",
        "atm transfer",
        "atm cash",
        "k shop",
        "line pay",
        "linepay",
        "mpay",
        "payment by qr",
        "beam checkout",
        "ntt data",
        "ksher",
        "2c2p(thailand)",
        "trip.com",
        "agoda (2c2p)",
        "cash wd",
        "trf wd",
        "ca trf out",
      ]),
  },
];

function classifyBankCategory(vendor, description, direction = "debit") {
  const v = (vendor || "").toLowerCase();
  const d = (description || "").toLowerCase();
  const dir = (direction || "debit").toLowerCase();
  for (const rule of RULES) {
    if (rule.test(v, d, dir)) return rule.category;
  }
  if (dir === "credit") return "income";
  return "other";
}

const rows = JSON.parse(
  readFileSync(join(root, "data/bank-statement.json"), "utf8"),
);

const by = new Map();
for (const r of rows) {
  const cat = classifyBankCategory(r.vendor, r.description, r.direction);
  const cur = by.get(cat) || { debit: 0, credit: 0, n: 0 };
  cur.n += 1;
  cur[r.direction] += r.amount;
  by.set(cat, cur);
}

const fees = by.get("fees") || { debit: 0, n: 0 };
const feeRows = rows.filter(
  (r) => classifyBankCategory(r.vendor, r.description, r.direction) === "fees",
);

console.log("Category debit totals:");
for (const [cat, s] of [...by.entries()].sort(
  (a, b) => b[1].debit - a[1].debit,
)) {
  console.log(
    `  ${cat.padEnd(14)} n=${String(s.n).padStart(3)} debit=${s.debit.toFixed(2)} credit=${s.credit.toFixed(2)}`,
  );
}

console.log("\nFee rows:");
for (const r of feeRows) {
  console.log(
    `  ${r.direction} ${r.amount.toFixed(2)} | ${r.vendor} | ${r.description}`,
  );
}

const assert = (cond, msg) => {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exitCode = 1;
  } else {
    console.log("OK:", msg);
  }
};

assert(
  Math.abs(fees.debit - 33.56) < 0.01,
  "fees debit is withholding tax only (33.56)",
);
assert(
  feeRows.every((r) => /withhold/i.test(`${r.vendor} ${r.description}`)),
  "every fee row is withholding tax",
);
assert(
  rows
    .filter((r) => /uniqlo/i.test(`${r.vendor} ${r.description || ""}`))
    .every(
      (r) =>
        classifyBankCategory(r.vendor, r.description, r.direction) ===
        "shopping",
    ),
  "Uniqlo → shopping",
);
assert(
  rows
    .filter((r) => /apple/i.test(r.vendor))
    .every(
      (r) =>
        classifyBankCategory(r.vendor, r.description, r.direction) ===
        "shopping",
    ),
  "Apple → shopping (not dining/hospitality)",
);
assert(
  rows
    .filter((r) =>
      /ca trf in/i.test(`${r.vendor} ${r.description || ""}`),
    )
    .every(
      (r) =>
        r.direction === "credit" &&
        classifyBankCategory(r.vendor, r.description, r.direction) ===
          "income",
    ),
  "CA TRF IN → credit + income",
);
assert(
  classifyBankCategory("UOB", "SERVICE CHARGE", "debit") === "fees",
  "SERVICE CHARGE → fees",
);
assert(
  classifyBankCategory("Card", "FOREIGN FX MARKUP", "debit") === "fees",
  "FX MARKUP → fees",
);
assert(
  classifyBankCategory("Tax", "GST DEBIT", "debit") === "fees",
  "GST → fees",
);
assert(
  classifyBankCategory("Grab", "GRABTAXI A.RATCHATHEWITH", "debit") ===
    "transport",
  "Grab RATCHATHEWITH is not withhold/fees",
);
