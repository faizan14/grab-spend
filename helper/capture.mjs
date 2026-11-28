#!/usr/bin/env node
/**
 * Desktop-only Grab Help Centre token helper for Grab Spend.
 *
 * Opens help.grab.com in a persistent Chromium profile. After you log in once,
 * navigates toward booking history, intercepts Authorization Bearer on
 * bookinghistory requests, writes helper/data/grab-token.json (gitignored),
 * and POSTs to the dashboard ingest API.
 *
 * Does NOT run on a phone. Never prints the full token.
 */
import { chromium } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROFILE_DIR = join(__dirname, ".browser-profile");
const DATA_DIR = join(__dirname, "data");
const TOKEN_FILE = join(DATA_DIR, "grab-token.json");
const ENV_FILE = join(__dirname, ".env");

async function loadEnvFile() {
  try {
    const text = await readFile(ENV_FILE, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq < 1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = val;
    }
  } catch {
    // optional
  }
}

function mask(token) {
  if (!token || token.length < 12) return "••••";
  return `${token.slice(0, 4)}…${token.slice(-4)}`;
}

function decodeExp(token) {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
    );
    return payload.exp ? new Date(payload.exp * 1000).toISOString() : null;
  } catch {
    return null;
  }
}

async function persistAndPost(token) {
  const clean = String(token).replace(/^Bearer\s+/i, "").trim();
  await mkdir(DATA_DIR, { recursive: true });
  const record = {
    updatedAt: new Date().toISOString(),
    expiresAt: decodeExp(clean),
    masked: mask(clean),
    token: clean,
  };
  await writeFile(TOKEN_FILE, `${JSON.stringify(record, null, 2)}\n`, {
    mode: 0o600,
  });
  console.log(`Saved local token file (${record.masked}).`);

  const base = (process.env.DASHBOARD_URL || "http://127.0.0.1:3000").replace(
    /\/$/,
    "",
  );
  const secret =
    process.env.OWNER_SYNC_SECRET?.trim() ||
    process.env.HELPER_SECRET?.trim();
  if (!secret) {
    console.warn(
      "OWNER_SYNC_SECRET unset — wrote local file only. Set helper/.env to sync to the dashboard.",
    );
    return { posted: false };
  }

  // Sync immediately with the captured token — server does not store it.
  const res = await fetch(`${base}/api/token/ingest`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-owner-secret": secret,
      "x-helper-secret": secret,
    },
    body: JSON.stringify({ token: clean, months: 7 }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Sync failed HTTP ${res.status}`);
  }
  console.log(
    `Synced to dashboard (${body.bookingsUpserted ?? "?"} bookings). Token not stored on server.`,
  );
  return { posted: true };
}

async function captureOnce({ headless }) {
  await mkdir(PROFILE_DIR, { recursive: true });
  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless,
    viewport: { width: 1280, height: 900 },
    args: ["--disable-blink-features=AutomationControlled"],
  });

  let captured = null;
  const done = new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 180_000);
    context.on("request", (req) => {
      const url = req.url();
      if (!/bookinghistory/i.test(url)) return;
      const auth = req.headers()["authorization"] || "";
      const m = auth.match(/^Bearer\s+(.+)$/i);
      if (m?.[1]) {
        captured = m[1].trim();
        clearTimeout(timer);
        resolve(captured);
      }
    });
  });

  const page = context.pages()[0] || (await context.newPage());
  console.log(
    "Opening help.grab.com — log in if needed, then open booking / transaction history.",
  );
  console.log(
    "Waiting up to 3 minutes for a bookinghistory request with Authorization…",
  );

  await page.goto("https://help.grab.com/", {
    waitUntil: "domcontentloaded",
    timeout: 120_000,
  });

  // Best-effort navigation toward history pages (UI varies by locale).
  try {
    await page.waitForTimeout(1500);
    const link = page
      .locator(
        'a:has-text("history"), a:has-text("History"), a:has-text("booking"), a:has-text("transaction")',
      )
      .first();
    if (await link.count()) {
      await link.click({ timeout: 5000 }).catch(() => {});
    }
  } catch {
    // User can navigate manually in headed mode.
  }

  const token = await done;
  await context.close();

  if (!token) {
    throw new Error(
      "No bookinghistory Bearer captured. Stay on the past-bookings page until the Network request fires, then re-run.",
    );
  }

  await persistAndPost(token);
  return token;
}

async function main() {
  await loadEnvFile();
  const watch = process.argv.includes("--watch");
  const headless =
    process.env.HEADLESS === "1" || process.argv.includes("--headless");
  const minutes = Number(process.env.WATCH_MINUTES || 60);

  console.log("Grab Spend desktop helper (not for phones).");
  console.log(
    `Dashboard: ${process.env.DASHBOARD_URL || "http://127.0.0.1:3000"}`,
  );

  for (;;) {
    try {
      await captureOnce({ headless: watch ? headless : headless });
    } catch (err) {
      console.error(err instanceof Error ? err.message : err);
      if (!watch) process.exit(1);
    }
    if (!watch) break;
    console.log(`Sleeping ${minutes} minutes before next capture…`);
    await new Promise((r) => setTimeout(r, minutes * 60_000));
  }
}

main();
