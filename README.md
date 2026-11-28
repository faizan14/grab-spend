# Grab Spend

Personal Grab spending dashboard for **Mohammad Faizan Karim** (Thailand, THB).

- **Family:** open the public dashboard link — view-only (sample data until the owner syncs).
- **Owner:** sync Help Centre booking history with a Bearer token (never stored) or the desktop helper.
- **Unofficial** personal tool — not an official Grab API.

## Run locally

```bash
npm install
cp .env.local.example .env.local   # set OWNER_SYNC_SECRET
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

## Owner sync

1. Desktop helper (preferred): see `helper/README.md`
2. Or Settings → paste Bearer from help.grab.com Network → `bookinghistory` → Sync
3. Never paste tokens into chat

## Family share

Publish with Cursor **publish-app** as **public**. Family uses the link to view. They do not paste tokens.
