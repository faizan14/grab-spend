import { sql } from "./db";
import { novemberSeedBookings } from "./seed";
import type { GrabBooking, Totals, TransactionRow, TypeBreakdown } from "./types";

const TZ = "Asia/Bangkok";

export async function upsertBookings(
  owner: string,
  bookings: GrabBooking[],
  source: "live" | "sample" | "pdf",
): Promise<number> {
  let n = 0;
  for (const b of bookings) {
    await sql(
      `insert into transactions (
        id, owner, date_time, type, taxi_type, receipt_type,
        currency, amount, pick_up_location, drop_off_location, source, synced_at
      ) values ($1,$2,$3::timestamptz,$4,$5,$6,$7,$8::numeric,$9,$10,$11,now())
      on conflict (owner, id) do update set
        date_time = excluded.date_time,
        type = excluded.type,
        taxi_type = excluded.taxi_type,
        receipt_type = excluded.receipt_type,
        currency = excluded.currency,
        amount = excluded.amount,
        pick_up_location = excluded.pick_up_location,
        drop_off_location = excluded.drop_off_location,
        source = excluded.source,
        synced_at = now()`,
      [
        b.id,
        owner,
        b.dateTime,
        (b.type || "other").toLowerCase(),
        b.taxiType ?? null,
        b.receiptType ?? null,
        b.currency || "THB",
        Number(b.amount) || 0,
        b.pickUpLocation ?? null,
        b.dropOffLocation ?? null,
        source,
      ],
    );
    n += 1;
  }
  return n;
}

export async function ensureSampleData(owner: string): Promise<void> {
  const rows = await sql<{ c: string }>(
    `select count(*)::text as c from transactions where owner = $1`,
    [owner],
  );
  if (Number(rows[0]?.c ?? 0) > 0) return;
  const bookings = await novemberSeedBookings();
  await upsertBookings(owner, bookings, "pdf");
}

/** Replace sample rows with November PDF seed (idempotent upsert). */
export async function importNovemberPdfSeed(owner: string): Promise<number> {
  const bookings = await novemberSeedBookings();
  await sql(`delete from transactions where owner = $1 and source = 'sample'`, [
    owner,
  ]);
  return upsertBookings(owner, bookings, "pdf");
}

export async function dataMode(
  owner: string,
): Promise<"live" | "pdf" | "sample"> {
  const live = await sql<{ c: string }>(
    `select count(*)::text as c from transactions where owner = $1 and source = 'live'`,
    [owner],
  );
  if (Number(live[0]?.c ?? 0) > 0) return "live";
  const pdf = await sql<{ c: string }>(
    `select count(*)::text as c from transactions where owner = $1 and source = 'pdf'`,
    [owner],
  );
  if (Number(pdf[0]?.c ?? 0) > 0) return "pdf";
  return "sample";
}

export async function listRecent(
  owner: string,
  limit = 40,
): Promise<TransactionRow[]> {
  return sql<TransactionRow>(
    `select * from transactions
     where owner = $1
     order by date_time desc
     limit $2`,
    [owner, limit],
  );
}

function bangkokDayStartIso(daysOffset = 0): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === "year")?.value);
  const m = Number(parts.find((p) => p.type === "month")?.value);
  const d = Number(parts.find((p) => p.type === "day")?.value);
  const start = new Date(Date.UTC(y, m - 1, d + daysOffset, -7, 0, 0));
  return start.toISOString();
}

export async function getTotals(owner: string, currency = "THB"): Promise<Totals> {
  const todayStart = bangkokDayStartIso(0);
  const weekStart = bangkokDayStartIso(-6);
  const monthStart = (() => {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = fmt.formatToParts(new Date());
    const y = Number(parts.find((p) => p.type === "year")?.value);
    const m = Number(parts.find((p) => p.type === "month")?.value);
    return new Date(Date.UTC(y, m - 1, 1, -7, 0, 0)).toISOString();
  })();

  const sumSince = async (since: string | null) => {
    const rows = since
      ? await sql<{ amount: string; count: string }>(
          `select coalesce(sum(amount),0)::text as amount, count(*)::text as count
           from transactions where owner = $1 and currency = $2 and date_time >= $3::timestamptz`,
          [owner, currency, since],
        )
      : await sql<{ amount: string; count: string }>(
          `select coalesce(sum(amount),0)::text as amount, count(*)::text as count
           from transactions where owner = $1 and currency = $2`,
          [owner, currency],
        );
    return {
      amount: Number(rows[0]?.amount ?? 0),
      count: Number(rows[0]?.count ?? 0),
    };
  };

  const [today, week, month, all] = await Promise.all([
    sumSince(todayStart),
    sumSince(weekStart),
    sumSince(monthStart),
    sumSince(null),
  ]);

  return {
    today: today.amount,
    week: week.amount,
    month: month.amount,
    all: all.amount,
    count: all.count,
  };
}

export async function getBreakdown(
  owner: string,
  currency = "THB",
): Promise<TypeBreakdown[]> {
  const rows = await sql<{ type: string; amount: string; count: string }>(
    `select type, coalesce(sum(amount),0)::text as amount, count(*)::text as count
     from transactions
     where owner = $1 and currency = $2
     group by type
     order by sum(amount) desc`,
    [owner, currency],
  );
  return rows.map((r) => ({
    type: r.type,
    amount: Number(r.amount),
    count: Number(r.count),
  }));
}

export async function getSettings(owner: string) {
  const rows = await sql<{ auto_refresh: boolean }>(
    `select auto_refresh from settings where owner = $1`,
    [owner],
  );
  return rows[0] ?? null;
}

export async function setAutoRefresh(owner: string, enabled: boolean) {
  await sql(
    `insert into settings (owner, auto_refresh, updated_at)
     values ($1, $2, now())
     on conflict (owner) do update set auto_refresh = $2, updated_at = now()`,
    [owner, enabled],
  );
}

export async function lastSyncAt(owner: string): Promise<string | null> {
  const rows = await sql<{ finished_at: string | null }>(
    `select finished_at::text as finished_at from sync_runs
     where owner = $1 and status = 'ok'
     order by finished_at desc nulls last
     limit 1`,
    [owner],
  );
  return rows[0]?.finished_at ?? null;
}
