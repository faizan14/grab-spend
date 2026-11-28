import { DATA_OWNER } from "@/lib/owner";
import {
  dataMode,
  ensureSampleData,
  getBreakdown,
  getTotals,
  lastSyncAt,
  listRecent,
} from "@/lib/transactions";

export const dynamic = "force-dynamic";

/** Public read — family view-only. No auth. */
export async function GET() {
  const owner = DATA_OWNER;
  await ensureSampleData(owner);

  const [totals, breakdown, recent, mode, syncedAt] = await Promise.all([
    getTotals(owner, "THB"),
    getBreakdown(owner, "THB"),
    listRecent(owner, 50),
    dataMode(owner),
    lastSyncAt(owner),
  ]);

  return Response.json(
    {
      currency: "THB",
      timezone: "Asia/Bangkok",
      mode,
      lastSyncAt: syncedAt,
      totals,
      breakdown,
      recent,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
