import type { GrabBooking } from "./types";

const BOOKING_HISTORY_URL =
  "https://api.grab.com/helpcenter/v1/passengers/bookinghistory";

/** Grab answers for any window that starts within the last 365 days. */
const MAX_AGE_MS = 365 * 24 * 3600_000 - 3600_000;

export function normalizeToken(raw: string): string {
  return raw.replace(/^Bearer\s+/i, "").trim();
}

export function decodeJwtExpiry(token: string): Date | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const payload = JSON.parse(
      Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString(
        "utf8",
      ),
    ) as { exp?: number };
    if (!payload.exp) return null;
    return new Date(payload.exp * 1000);
  } catch {
    return null;
  }
}

export function maskToken(token: string): string {
  if (token.length <= 8) return "••••";
  return `${token.slice(0, 4)}…${token.slice(-4)}`;
}

type WindowResult =
  | { ok: true; items: GrabBooking[] }
  | { ok: false; status: number; items: [] };

async function fetchWindow(
  token: string,
  start: Date,
  end: Date,
): Promise<WindowResult> {
  const response = await fetch(BOOKING_HISTORY_URL, {
    method: "POST",
    headers: {
      accept: "application/json, text/plain, */*",
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      origin: "https://help.grab.com",
      referer: "https://help.grab.com/",
      "user-agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    },
    body: JSON.stringify({
      creationTimeStart: start.toISOString(),
      creationTimeEnd: end.toISOString(),
    }),
  });

  if (response.status === 401 || response.status === 403) {
    const err = new Error("TOKEN_REJECTED");
    throw err;
  }

  const body = (await response.json().catch(() => ({}))) as {
    errors?: unknown;
    receiptItems?: GrabBooking[];
  };

  if (!response.ok || body.errors) {
    return { ok: false, status: response.status, items: [] };
  }

  return { ok: true, items: body.receiptItems ?? [] };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchBookingHistory(
  token: string,
  months = 7,
): Promise<{ bookings: GrabBooking[]; monthsFetched: number }> {
  const clean = normalizeToken(token);
  const now = new Date();
  const oldest = new Date(now.getTime() - MAX_AGE_MS);
  const byId = new Map<string, GrabBooking>();
  let monthsFetched = 0;

  for (let back = 0; back < months; back += 1) {
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1),
    );
    const end = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back + 1, 1) - 1,
    );
    if (end < oldest) break;
    const start = monthStart < oldest ? oldest : monthStart;
    const result = await fetchWindow(clean, start, end);
    if (!result.ok) break;
    monthsFetched += 1;
    for (const item of result.items) {
      if (item?.id) byId.set(item.id, item);
    }
    if (start.getTime() === oldest.getTime()) break;
    await sleep(250);
  }

  return {
    bookings: [...byId.values()].sort((a, b) =>
      a.dateTime.localeCompare(b.dateTime),
    ),
    monthsFetched,
  };
}
