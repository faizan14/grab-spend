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

export type MonthKey = string; // YYYY-MM in Asia/Bangkok

/** Distinct Bangkok calendar months that have spend, newest first. */
export async function listMonths(owner: string): Promise<MonthKey[]> {
  const rows = await sql<{ month: string }>(
    `select to_char(date_time at time zone 'Asia/Bangkok', 'YYYY-MM') as month
     from transactions
     where owner = $1
     group by 1
     order by 1 desc`,
    [owner],
  );
  return rows.map((r) => r.month).filter(Boolean);
}

function monthBounds(month: MonthKey): { start: string; end: string } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  // Bangkok is UTC+7; month start 00:00 Bangkok = previous day 17:00 UTC
  const start = new Date(Date.UTC(y, mo - 1, 1, -7, 0, 0));
  const end = new Date(Date.UTC(y, mo, 1, -7, 0, 0));
  return { start: start.toISOString(), end: end.toISOString() };
}

export async function listRecent(
  owner: string,
  limit = 40,
  month?: MonthKey | null,
): Promise<TransactionRow[]> {
  const bounds = month ? monthBounds(month) : null;
  if (bounds) {
    return sql<TransactionRow>(
      `select * from transactions
       where owner = $1
         and date_time >= $2::timestamptz
         and date_time < $3::timestamptz
       order by date_time desc
       limit $4`,
      [owner, bounds.start, bounds.end, limit],
    );
  }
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

export async function getTotals(
  owner: string,
  currency = "THB",
  month?: MonthKey | null,
): Promise<Totals> {
  const bounds = month ? monthBounds(month) : null;
  const todayStart = bangkokDayStartIso(0);
  const weekStart = bangkokDayStartIso(-6);
  const calendarMonthStart = (() => {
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

  const sumRange = async (since: string | null, until: string | null) => {
    if (since && until) {
      const rows = await sql<{ amount: string; count: string }>(
        `select coalesce(sum(amount),0)::text as amount, count(*)::text as count
         from transactions
         where owner = $1 and currency = $2
           and date_time >= $3::timestamptz
           and date_time < $4::timestamptz`,
        [owner, currency, since, until],
      );
      return {
        amount: Number(rows[0]?.amount ?? 0),
        count: Number(rows[0]?.count ?? 0),
      };
    }
    if (since) {
      const rows = await sql<{ amount: string; count: string }>(
        `select coalesce(sum(amount),0)::text as amount, count(*)::text as count
         from transactions
         where owner = $1 and currency = $2 and date_time >= $3::timestamptz`,
        [owner, currency, since],
      );
      return {
        amount: Number(rows[0]?.amount ?? 0),
        count: Number(rows[0]?.count ?? 0),
      };
    }
    const rows = await sql<{ amount: string; count: string }>(
      `select coalesce(sum(amount),0)::text as amount, count(*)::text as count
       from transactions where owner = $1 and currency = $2`,
      [owner, currency],
    );
    return {
      amount: Number(rows[0]?.amount ?? 0),
      count: Number(rows[0]?.count ?? 0),
    };
  };

  if (bounds) {
    const inMonth = async (since: string) => {
      const start = since > bounds.start ? since : bounds.start;
      return sumRange(start, bounds.end);
    };
    const [today, week, monthTotal] = await Promise.all([
      inMonth(todayStart),
      inMonth(weekStart),
      sumRange(bounds.start, bounds.end),
    ]);
    return {
      today: today.amount,
      week: week.amount,
      month: monthTotal.amount,
      all: monthTotal.amount,
      count: monthTotal.count,
    };
  }

  const [today, week, monthSum, all] = await Promise.all([
    sumRange(todayStart, null),
    sumRange(weekStart, null),
    sumRange(calendarMonthStart, null),
    sumRange(null, null),
  ]);

  return {
    today: today.amount,
    week: week.amount,
    month: monthSum.amount,
    all: all.amount,
    count: all.count,
  };
}

export async function getBreakdown(
  owner: string,
  currency = "THB",
  month?: MonthKey | null,
): Promise<TypeBreakdown[]> {
  const bounds = month ? monthBounds(month) : null;
  const rows = bounds
    ? await sql<{ type: string; amount: string; count: string }>(
        `select type, coalesce(sum(amount),0)::text as amount, count(*)::text as count
         from transactions
         where owner = $1 and currency = $2
           and date_time >= $3::timestamptz
           and date_time < $4::timestamptz
         group by type
         order by sum(amount) desc`,
        [owner, currency, bounds.start, bounds.end],
      )
    : await sql<{ type: string; amount: string; count: string }>(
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
