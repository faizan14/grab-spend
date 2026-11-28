import { DATA_OWNER } from "@/lib/owner";
import {
  ensureSampleData,
  getBreakdown,
  getTotals,
  hasLiveData,
  lastSyncAt,
  listRecent,
} from "@/lib/transactions";

export const dynamic = "force-dynamic";

/** Public read — family view-only. No auth. */
export async function GET() {
  const owner = DATA_OWNER;
  await ensureSampleData(owner);

  const [totals, breakdown, recent, live, syncedAt] = await Promise.all([
    getTotals(owner, "THB"),
    getBreakdown(owner, "THB"),
    listRecent(owner, 50),
    hasLiveData(owner),
    lastSyncAt(owner),
  ]);

  return Response.json(
    {
      currency: "THB",
      timezone: "Asia/Bangkok",
      mode: live ? "live" : "sample",
      lastSyncAt: syncedAt,
      totals,
      breakdown,
      recent,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
