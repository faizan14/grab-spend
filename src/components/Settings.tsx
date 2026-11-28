"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type OwnerProbe = {
  isOwner: boolean;
  identityAvailable: boolean;
  secretConfigured: boolean;
};

export function Settings() {
  const [probe, setProbe] = useState<OwnerProbe | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [ownerSecret, setOwnerSecret] = useState("");
  const [token, setToken] = useState("");
  const [envToken, setEnvToken] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [ownerRes, tokenRes] = await Promise.all([
      fetch("/api/owner"),
      fetch("/api/token"),
    ]);
    if (ownerRes.ok) {
      const o = (await ownerRes.json()) as OwnerProbe;
      setProbe(o);
      if (o.isOwner) setUnlocked(true);
    }
    if (tokenRes.ok) {
      const t = (await tokenRes.json()) as {
        ownerOnly?: boolean;
        envTokenConfigured?: boolean;
      };
      if (!t.ownerOnly) setEnvToken(Boolean(t.envTokenConfigured));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function unlock() {
    setError(null);
    const res = await fetch("/api/owner", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ownerSecret }),
    });
    if (!res.ok) {
      setError("Owner secret rejected.");
      return;
    }
    setUnlocked(true);
    setStatus("Owner unlock OK for this session (secret stays in memory only).");
  }

  async function syncNow() {
    setSyncing(true);
    setError(null);
    setStatus(null);
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(ownerSecret ? { "x-owner-secret": ownerSecret } : {}),
        },
        body: JSON.stringify({
          token: token.trim() || undefined,
          months: 7,
          ownerSecret: ownerSecret || undefined,
        }),
      });
      const body = (await res.json()) as {
        error?: string;
        bookingsUpserted?: number;
        monthsFetched?: number;
      };
      if (!res.ok) {
        setError(body.error ?? "Sync failed");
      } else {
        setToken("");
        setStatus(
          `Synced ${body.bookingsUpserted ?? 0} bookings (${body.monthsFetched ?? 0} months). Token was not stored.`,
        );
      }
    } catch {
      setError("Network error");
    } finally {
      setSyncing(false);
    }
  }

  const showOwnerPanel = unlocked || probe?.isOwner;

  return (
    <div className="settings-page">
      <section className="settings-hero">
        <p className="eyebrow fade-up">Grab Spend</p>
        <h1 className="hero-title fade-up delay-1">Owner sync</h1>
        <p className="lede fade-up delay-2">
          Family shares are view-only. Only Mohammad syncs a Help Centre Bearer —
          used for that request, never saved. Prefer the desktop helper on a
          laptop; phones are for viewing.
        </p>
      </section>

      <div className="settings-grid">
        <section className="panel fade-up delay-1">
          {!showOwnerPanel ? (
            <>
              <h2>Family view</h2>
              <p className="muted">
                You can browse the dashboard without a token. Sync controls stay
                with the owner.
              </p>
              {probe?.secretConfigured && (
                <div className="token-form">
                  <label htmlFor="owner-secret">Owner sync secret</label>
                  <input
                    id="owner-secret"
                    className="token-input"
                    style={{ minHeight: "2.8rem", resize: "none" }}
                    type="password"
                    autoComplete="off"
                    value={ownerSecret}
                    onChange={(e) => setOwnerSecret(e.target.value)}
                    placeholder="OWNER_SYNC_SECRET"
                  />
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={ownerSecret.length < 4}
                    onClick={() => void unlock()}
                  >
                    Unlock owner sync
                  </button>
                </div>
              )}
              {!probe?.secretConfigured && !probe?.identityAvailable && (
                <p className="muted">
                  Owner sync will appear when Cursor identity matches the owner
                  or when <code>OWNER_SYNC_SECRET</code> is configured.
                </p>
              )}
            </>
          ) : (
            <>
              <h2>Sync now</h2>
              <p className="muted">
                Paste a Bearer from help.grab.com (or leave blank if{" "}
                <code>GRAB_TOKEN</code> is set on the server). It is sent once
                and discarded.
              </p>
              {envToken && (
                <p className="banner-ok">
                  Server <code>GRAB_TOKEN</code> is configured — you can sync
                  without pasting.
                </p>
              )}
              <div className="token-form">
                {!probe?.isOwner && (
                  <>
                    <label htmlFor="owner-secret-2">Owner sync secret</label>
                    <input
                      id="owner-secret-2"
                      className="token-input"
                      style={{ minHeight: "2.8rem", resize: "none" }}
                      type="password"
                      autoComplete="off"
                      value={ownerSecret}
                      onChange={(e) => setOwnerSecret(e.target.value)}
                    />
                  </>
                )}
                <label htmlFor="grab-token">Grab Bearer (optional if env set)</label>
                <textarea
                  id="grab-token"
                  className="token-input"
                  rows={4}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="eyJ… — not stored after sync"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
                <div className="dash-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={
                      syncing || (!token.trim() && !envToken)
                    }
                    onClick={() => void syncNow()}
                  >
                    {syncing ? "Syncing…" : "Sync bookings"}
                  </button>
                  <Link href="/" className="btn-ghost">
                    Back to dashboard
                  </Link>
                </div>
              </div>
            </>
          )}

          {(status || error) && (
            <p className={error ? "banner-error" : "banner-ok"}>
              {error ?? status}
            </p>
          )}
        </section>

        <section className="panel howto fade-up delay-2">
          <h2>Desktop helper</h2>
          <p className="muted">
            Run on a laptop (not a phone). Captures <code>bookinghistory</code>{" "}
            Authorization and calls owner sync — still does not store the token
            on the server.
          </p>
          <ol className="steps">
            <li>
              <code>cd helper && cp .env.example .env</code> — set{" "}
              <code>OWNER_SYNC_SECRET</code> / <code>HELPER_SECRET</code> to
              match the dashboard.
            </li>
            <li>
              <code>npm install && npx playwright install chromium</code>
            </li>
            <li>
              <code>npm run capture</code> — log into help.grab.com once, open
              booking history.
            </li>
            <li>Optional: <code>npm run watch</code> every ~60 minutes.</li>
          </ol>
          <h2 style={{ marginTop: "1.25rem" }}>Manual token (fallback)</h2>
          <ol className="steps">
            <li>Desktop browser → help.grab.com → booking history.</li>
            <li>Network → <code>bookinghistory</code> → copy Bearer.</li>
            <li>Paste above and sync (owner only). Never paste into chat.</li>
          </ol>
          <p className="disclaimer tight">
            Unofficial personal-use path. Not an official Grab API. Public family
            link is view-only.
          </p>
        </section>
      </div>
    </div>
  );
}
