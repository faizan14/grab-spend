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

/** Whole-word / token style match so "fee" does not hit unrelated merchants. */
function hasFeeToken(hay: string): boolean {
  return (
    /\bwithhold(?:ing)?(?:\s+tax)?\b/.test(hay) ||
    /\b(?:bank|service|card|atm|transfer|fx|foreign)\s+(?:fee|charge|charges)\b/.test(
      hay,
    ) ||
    /\b(?:fee|fees|charges?)\b/.test(hay) ||
    /\b(?:gst|vat|stamp\s+duty|commission|fx\s*markup|markup)\b/.test(hay)
  );
}

/**
 * Rule-based classification from vendor + description (+ direction).
 * Order matters: first match wins.
 *
 * Prefer specific merchant tokens in the description before broad vendor
 * labels (e.g. UNIQLO must not stay under an EmQuartier grocery vendor).
 */
const RULES: Rule[] = [
  {
    category: "fees",
    test: (v, d) => hasFeeToken(`${v} ${d}`),
  },
  {
    category: "income",
    test: (v, d, dir) => {
      const hay = `${v} ${d}`;
      // Inflow ledger labels — even if the PDF seed stored the wrong direction.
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
