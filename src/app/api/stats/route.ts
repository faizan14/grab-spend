import { DATA_OWNER } from "@/lib/owner";
import {
  dataMode,
  ensureSampleData,
  getBreakdown,
  getTotals,
  lastSyncAt,
  listMonths,
  listRecent,
  type MonthKey,
} from "@/lib/transactions";

export const dynamic = "force-dynamic";

function parseMonth(raw: string | null): MonthKey | null {
  if (!raw || raw === "all") return null;
  return /^\d{4}-\d{2}$/.test(raw) ? raw : null;
}

/** Public read — family view-only. No auth. */
export async function GET(request: Request) {
  const owner = DATA_OWNER;
  await ensureSampleData(owner);

  const url = new URL(request.url);
  const month = parseMonth(url.searchParams.get("month"));

  const [totals, breakdown, recent, mode, syncedAt, months] = await Promise.all([
    getTotals(owner, "THB", month),
    getBreakdown(owner, "THB", month),
    listRecent(owner, 50, month),
    dataMode(owner),
    lastSyncAt(owner),
    listMonths(owner),
  ]);

  return Response.json(
    {
      currency: "THB",
      timezone: "Asia/Bangkok",
      mode,
      lastSyncAt: syncedAt,
      month: month ?? "all",
      months,
      totals,
      breakdown,
      recent,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
