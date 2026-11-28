export type BankCategory =
  | "groceries"
  | "dining"
  | "transport"
  | "shopping"
  | "home_services"
  | "utilities"
  | "fees"
  | "income"
  | "transfers"
  | "other";

const CATEGORY_LABELS: Record<BankCategory, string> = {
  groceries: "Groceries",
  dining: "Dining",
  transport: "Transport",
  shopping: "Shopping",
  home_services: "Home services",
  utilities: "Utilities",
  fees: "Fees & tax",
  income: "Income",
  transfers: "Transfers & cash",
  other: "Other",
};

export function labelBankCategory(category: string): string {
  return CATEGORY_LABELS[category as BankCategory] ?? category;
}

type Rule = {
  category: BankCategory;
  test: (vendor: string, description: string, direction: string) => boolean;
};

function includesAny(hay: string, needles: string[]): boolean {
  return needles.some((n) => hay.includes(n));
}

/**
 * Rule-based classification from vendor + description (+ direction).
 * Order matters: first match wins.
 */
const RULES: Rule[] = [
  {
    category: "income",
    test: (v, d, dir) =>
      dir === "credit" &&
      includesAny(`${v} ${d}`, [
        "agoda payroll",
        "agoda services",
        "salary",
        "interest",
        "bonus interest",
        "deposit / transfer",
        "funds trf",
        "trf dep",
        "credit adj",
        "ca trf in",
        "misc cr",
      ]),
  },
  {
    category: "fees",
    test: (v, d) =>
      includesAny(`${v} ${d}`, [
        "withholding",
        "withhold tax",
        "fee",
        "charge",
      ]),
  },
  {
    category: "groceries",
    test: (v, d) =>
      includesAny(`${v} ${d}`, [
        "big c",
        "emquartier",
        "gourmet market",
        "isf foods",
        "gourmet",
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
        "hospitality",
        "cafe",
        "coffee",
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
    category: "shopping",
    test: (v, d) =>
      includesAny(`${v} ${d}`, [
        "ikea",
        "uniqlo",
        "central",
        "zara",
        "skechers",
        "apple",
        "paragon",
        "mega bang",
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
        "cash",
        "trf wd",
        "ca trf out",
      ]),
  },
];

export function classifyBankCategory(
  vendor: string,
  description: string | null | undefined,
  direction: string = "debit",
): BankCategory {
  const v = (vendor || "").toLowerCase();
  const d = (description || "").toLowerCase();
  const dir = (direction || "debit").toLowerCase();
  for (const rule of RULES) {
    if (rule.test(v, d, dir)) return rule.category;
  }
  if (dir === "credit") return "income";
  return "other";
}

export const BANK_CATEGORY_ORDER: BankCategory[] = [
  "groceries",
  "dining",
  "transport",
  "shopping",
  "home_services",
  "utilities",
  "fees",
  "transfers",
  "income",
  "other",
];
