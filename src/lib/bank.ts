import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  BANK_CATEGORY_ORDER,
  classifyBankCategory,
  type BankCategory,
} from "./bank-categories";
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

export type ClassifiedBankTxn = BankTxnRow & { category: BankCategory };

export type VendorGroup = {
  vendor: string;
  category: BankCategory;
  amount: number;
  count: number;
  transactions: ClassifiedBankTxn[];
};

export type CategoryGroup = {
  category: BankCategory;
  amount: number;
  count: number;
  vendors: string[];
  transactions: ClassifiedBankTxn[];
};

function classifyRow(row: BankTxnRow): ClassifiedBankTxn {
  return {
    ...row,
    category: classifyBankCategory(row.vendor, row.description, row.direction),
  };
}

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
  const seed = await loadBankStatementSeed();
  if (count === 0) {
    if (seed.length === 0) return { seeded: false, count: 0 };
    const n = await upsertBankTransactions(owner, seed, "pdf");
    return { seeded: true, count: n };
  }

  // Cheap repairs for older PDF seeds (wrong direction / vendor labels).
  await sql(
    `update bank_transactions
     set direction = 'credit', synced_at = now()
     where owner = $1
       and direction = 'debit'
       and (
         description ilike 'CA TRF IN%'
         or description ilike 'TRF DEP%'
         or description ilike 'FUNDS TRF%'
       )`,
    [owner],
  );
  await sql(
    `update bank_transactions
     set vendor = 'Uniqlo', synced_at = now()
     where owner = $1
       and description ilike '%UNIQLO%'
       and vendor <> 'Uniqlo'`,
    [owner],
  );

  return { seeded: false, count };
}

export async function listBankGrouped(owner: string): Promise<{
  spent: number;
  received: number;
  count: number;
  vendors: VendorGroup[];
  categories: CategoryGroup[];
}> {
  const rows = await sql<BankTxnRow>(
    `select * from bank_transactions
     where owner = $1
     order by vendor asc, date_time desc`,
    [owner],
  );

  const classified = rows.map(classifyRow);
  const vendorMap = new Map<string, VendorGroup>();
  const categoryMap = new Map<BankCategory, CategoryGroup>();
  let spent = 0;
  let received = 0;

  for (const row of classified) {
    const amount = Number(row.amount) || 0;
    if (row.direction === "credit") received += amount;
    else spent += amount;

    const signed = row.direction === "credit" ? -amount : amount;
    const vendorKey = row.vendor || "Unknown";
    const vendorGroup = vendorMap.get(vendorKey) ?? {
      vendor: vendorKey,
      category: row.category,
      amount: 0,
      count: 0,
      transactions: [],
    };
    vendorGroup.amount += signed;
    vendorGroup.count += 1;
    vendorGroup.transactions.push(row);
    vendorMap.set(vendorKey, vendorGroup);

    const catGroup = categoryMap.get(row.category) ?? {
      category: row.category,
      amount: 0,
      count: 0,
      vendors: [],
      transactions: [],
    };
    catGroup.amount += signed;
    catGroup.count += 1;
    catGroup.transactions.push(row);
    if (!catGroup.vendors.includes(vendorKey)) catGroup.vendors.push(vendorKey);
    categoryMap.set(row.category, catGroup);
  }

  const vendors = [...vendorMap.values()].sort((a, b) => {
    if (a.amount !== b.amount) return b.amount - a.amount;
    return a.vendor.localeCompare(b.vendor);
  });

  const categories = BANK_CATEGORY_ORDER.map((c) => categoryMap.get(c))
    .filter((g): g is CategoryGroup => Boolean(g))
    .sort((a, b) => b.amount - a.amount);

  return { spent, received, count: rows.length, vendors, categories };
}
