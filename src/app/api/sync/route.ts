import { fetchBookingHistory, normalizeToken } from "@/lib/grab";
import { sql } from "@/lib/db";
import { DATA_OWNER, requireOwner } from "@/lib/owner";
import { upsertBookings } from "@/lib/transactions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Owner-only sync. Bearer is used for this request only — never written to DB or logs.
 */
export async function POST(request: Request) {
  let body: {
    token?: string;
    months?: number;
    ownerSecret?: string;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    // empty body ok if GRAB_TOKEN env set
  }

  const gate = await requireOwner(request, body.ownerSecret);
  if (!gate.ok) return gate.response;

  const envToken = process.env.GRAB_TOKEN?.trim();
  const raw = body.token || envToken;
  if (!raw || typeof raw !== "string") {
    return Response.json(
      {
        error:
          "Provide a Grab Bearer token in the sync request (owner only), or set GRAB_TOKEN on the server.",
      },
      { status: 400, headers: { "cache-control": "private, no-store" } },
    );
  }

  const token = normalizeToken(raw);
  // Do not retain `raw` beyond this handler; never log it.
  const owner = DATA_OWNER;

  const run = await sql<{ id: string }>(
    `insert into sync_runs (owner, status) values ($1, 'running') returning id::text`,
    [owner],
  );
  const runId = run[0]?.id;

  try {
    let months = 7;
    if (body.months && body.months >= 1 && body.months <= 13) {
      months = body.months;
    }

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
      {
        ok: true,
        monthsFetched,
        bookingsUpserted: upserted,
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    const message =
      error instanceof Error && error.message === "TOKEN_REJECTED"
        ? "Grab refused the token (expired or invalid). Capture a fresh one — they last about two hours."
        : "Sync failed. Try again with a fresh token.";

    await sql(
      `update sync_runs set finished_at = now(), status = 'error', error_message = $2
       where id = $1::bigint`,
      [runId, message],
    );

    const status =
      error instanceof Error && error.message === "TOKEN_REJECTED" ? 401 : 502;
    return Response.json(
      { error: message },
      { status, headers: { "cache-control": "private, no-store" } },
    );
  }
}
