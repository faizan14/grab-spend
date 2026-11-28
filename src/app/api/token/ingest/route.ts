import { normalizeToken } from "@/lib/grab";
import { DATA_OWNER, requireOwner } from "@/lib/owner";
import { fetchBookingHistory } from "@/lib/grab";
import { sql } from "@/lib/db";
import { upsertBookings } from "@/lib/transactions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Desktop helper entry: owner-gated sync in one shot.
 * Token is used immediately and never written to the database.
 */
export async function POST(request: Request) {
  let body: { token?: string; months?: number; ownerSecret?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Prefer explicit helper secret header mapped to owner secret
  const headerSecret =
    request.headers.get("x-owner-secret") ||
    request.headers.get("x-helper-secret");

  const gate = await requireOwner(
    request,
    body.ownerSecret || headerSecret,
  );
  if (!gate.ok) return gate.response;

  if (typeof body.token !== "string" || body.token.length < 20) {
    return Response.json(
      { error: "token required" },
      { status: 400, headers: { "cache-control": "private, no-store" } },
    );
  }

  const token = normalizeToken(body.token);
  const owner = DATA_OWNER;
  const months =
    body.months && body.months >= 1 && body.months <= 13 ? body.months : 7;

  const run = await sql<{ id: string }>(
    `insert into sync_runs (owner, status) values ($1, 'running') returning id::text`,
    [owner],
  );
  const runId = run[0]?.id;

  try {
    const { bookings, monthsFetched } = await fetchBookingHistory(token, months);
    const upserted = await upsertBookings(owner, bookings, "live");
    await sql(
      `delete from transactions where owner = $1 and source in ('sample', 'pdf')`,
      [owner],
    );
    await sql(
      `update sync_runs set finished_at = now(), status = 'ok',
       months_fetched = $2, bookings_upserted = $3 where id = $1::bigint`,
      [runId, monthsFetched, upserted],
    );
    return Response.json(
      { ok: true, monthsFetched, bookingsUpserted: upserted, storedToken: false },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const message =
      error instanceof Error && error.message === "TOKEN_REJECTED"
        ? "Grab refused the token."
        : "Sync failed.";
    await sql(
      `update sync_runs set finished_at = now(), status = 'error', error_message = $2
       where id = $1::bigint`,
      [runId, message],
    );
    return Response.json(
      { error: message },
      {
        status:
          error instanceof Error && error.message === "TOKEN_REJECTED"
            ? 401
            : 502,
        headers: { "cache-control": "private, no-store" },
      },
    );
  }
}
