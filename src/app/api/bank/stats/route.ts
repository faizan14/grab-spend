import { DATA_OWNER } from "@/lib/owner";
import { ensureBankSeed, listBankGrouped } from "@/lib/bank";

export const dynamic = "force-dynamic";

/** Public read — family view-only bank statement groups. */
export async function GET() {
  const owner = DATA_OWNER;
  const seed = await ensureBankSeed(owner);
  const grouped = await listBankGrouped(owner);

  return Response.json(
    {
      currency: "THB",
      timezone: "Asia/Bangkok",
      mode: grouped.count > 0 ? "pdf" : "empty",
      seedAvailable: seed.count > 0 || grouped.count > 0,
      totals: {
        spent: grouped.spent,
        received: grouped.received,
        count: grouped.count,
        vendors: grouped.vendors.length,
        categories: grouped.categories.length,
      },
      vendors: grouped.vendors,
      categories: grouped.categories,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
