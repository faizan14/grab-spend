# Grab Spend — desktop token helper

Runs on a **laptop / desktop** (or always-on home machine). Captures the Help Centre Bearer from `bookinghistory` requests and pushes it to the dashboard.

**Phones cannot run this reliably** (no durable Chromium profile / Playwright). Use the phone only to view the dashboard after the desktop has synced a token.

## Setup

```bash
cd helper
cp .env.example .env
# Edit HELPER_SECRET to match the dashboard (grab-spend/.env.local or Cursor secret)
npm install
npx playwright install chromium
```

On the dashboard side (repo root):

```bash
# grab-spend/.env.local
HELPER_SECRET=local-dev-change-me
```

## Capture once

```bash
npm run capture
```

A Chromium window opens with a persistent profile under `.browser-profile/`. Log into help.grab.com once, open booking history, and wait until the helper detects `bookinghistory`. It then:

1. Writes `data/grab-token.json` (gitignored, mode 0600)
2. `POST`s to `{DASHBOARD_URL}/api/token/ingest`

## Watch (refresh while logged in)

```bash
npm run watch
# or HEADLESS=1 npm run watch   # after first interactive login
```

Default interval: 60 minutes (JWT ~2 hours). Profile cookies must still be valid.

## Security

- Never commit `.env`, `data/`, or `.browser-profile/`
- Never paste tokens into chat
- For a published dashboard, set `DASHBOARD_URL` to the app origin and the same `HELPER_SECRET` as the Cursor-bound secret
