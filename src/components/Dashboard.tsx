"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatThb, formatWhen, labelMonth, labelType } from "@/lib/format";
import type { Totals, TypeBreakdown, TransactionRow } from "@/lib/types";
import { SpendPie } from "./SpendPie";

type StatsPayload = {
  currency: string;
  timezone: string;
  mode: "live" | "pdf" | "sample";
  lastSyncAt: string | null;
  month: string;
  months: string[];
  totals: Totals;
  breakdown: TypeBreakdown[];
  recent: TransactionRow[];
};

type OwnerProbe = {
  isOwner: boolean;
  identityAvailable: boolean;
  secretConfigured: boolean;
};

export function Dashboard() {
  const [stats, setStats] = useState<StatsPayload | null>(null);
  const [owner, setOwner] = useState<OwnerProbe | null>(null);
  const [month, setMonth] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (selectedMonth: string) => {
    setError(null);
    try {
      const qs =
        selectedMonth && selectedMonth !== "all"
          ? `?month=${encodeURIComponent(selectedMonth)}`
          : "";
      const [statsRes, ownerRes] = await Promise.all([
        fetch(`/api/stats${qs}`),
        fetch("/api/owner"),
      ]);
      if (!statsRes.ok) {
        setError("Could not load spending data.");
        setLoading(false);
        return;
      }
      const payload = (await statsRes.json()) as StatsPayload;
      setStats(payload);
      if (ownerRes.ok) setOwner((await ownerRes.json()) as OwnerProbe);
    } catch {
      setError("Could not reach the dashboard API.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load(month);
  }, [load, month]);

  if (loading && !stats) {
    return (
      <div className="dash-shell">
        <p className="muted pulse">Loading Grab Spend…</p>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="dash-shell">
        <p className="error-text">{error ?? "Nothing to show."}</p>
      </div>
    );
  }

  const maxType = Math.max(...stats.breakdown.map((b) => b.amount), 1);
  const filtered = month !== "all";
  const monthLabel = filtered ? labelMonth(month) : "All months";

  return (
    <div className="dash-shell">
      <section className="dash-hero">
        <div>
          <p className="eyebrow fade-up">Mohammad Faizan Karim · Thailand</p>
          <h1 className="dash-title fade-up delay-1">Grab Spend</h1>
          <p className="lede fade-up delay-2">
            Family view · totals in THB · Asia/Bangkok.{" "}
            {stats.mode === "pdf" ? (
              <span className="live-pill">November statement (PDF)</span>
            ) : stats.mode === "sample" ? (
              <span className="sample-pill">Sample data until owner syncs</span>
            ) : (
              <span className="live-pill">Live bookings</span>
            )}
          </p>
        </div>
        <div className="dash-actions fade-up delay-2">
          <button
            type="button"
            className="btn-ghost"
            onClick={() => void load(month)}
          >
            Refresh
          </button>
          {owner?.isOwner ? (
            <Link href="/settings" className="btn-primary">
              Owner sync
            </Link>
          ) : (
            <Link href="/settings" className="btn-ghost">
              About sync
            </Link>
          )}
        </div>
      </section>

      <section className="month-filter fade-up delay-1" aria-label="Month filter">
        <p className="month-filter-label">Month</p>
        <div className="month-chips" role="listbox" aria-label="Select month">
          <button
            type="button"
            role="option"
            aria-selected={month === "all"}
            className={month === "all" ? "month-chip active" : "month-chip"}
            onClick={() => setMonth("all")}
          >
            All
          </button>
          {stats.months.map((m) => (
            <button
              key={m}
              type="button"
              role="option"
              aria-selected={month === m}
              className={month === m ? "month-chip active" : "month-chip"}
              onClick={() => setMonth(m)}
            >
              {labelMonth(m)}
            </button>
          ))}
        </div>
      </section>

      <section className="totals-grid">
        {(
          [
            ["Today", stats.totals.today],
            ["This week", stats.totals.week],
            [filtered ? monthLabel : "This month", stats.totals.month],
            [filtered ? "In month" : "All synced", stats.totals.all],
          ] as const
        ).map(([label, value], i) => (
          <article key={label} className={`total-tile fade-up delay-${i + 1}`}>
            <p className="total-label">{label}</p>
            <p className="total-value">{formatThb(value)}</p>
          </article>
        ))}
      </section>

      <section className="panel pie-panel fade-up delay-2">
        <div className="panel-head">
          <h2>Spend mix</h2>
          <span className="muted">{monthLabel}</span>
        </div>
        <SpendPie breakdown={stats.breakdown} />
      </section>

      <div className="dash-columns">
        <section className="panel fade-up delay-2">
          <h2>By type</h2>
          <ul className="breakdown-list">
            {stats.breakdown.length === 0 && (
              <li className="muted">No transactions yet.</li>
            )}
            {stats.breakdown.map((row) => (
              <li key={row.type}>
                <div className="breakdown-row">
                  <span>{labelType(row.type)}</span>
                  <span>
                    {formatThb(row.amount)} · {row.count}
                  </span>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{ width: `${(row.amount / maxType) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel fade-up delay-3">
          <div className="panel-head">
            <h2>Recent</h2>
            <span className="muted">
              {stats.totals.count} booking{stats.totals.count === 1 ? "" : "s"}
              {filtered ? ` · ${monthLabel}` : ""}
            </span>
          </div>
          <ul className="tx-list">
            {stats.recent.length === 0 && (
              <li className="muted">No bookings in this month.</li>
            )}
            {stats.recent.map((tx) => (
              <li key={tx.id} className="tx-row">
                <div>
                  <p className="tx-title">
                    {labelType(tx.type)}
                    {tx.taxi_type ? (
                      <span className="tx-sub"> · {tx.taxi_type}</span>
                    ) : null}
                  </p>
                  <p className="tx-meta">
                    {formatWhen(tx.date_time)}
                    {tx.pick_up_location
                      ? ` · ${tx.pick_up_location}${tx.drop_off_location ? ` → ${tx.drop_off_location}` : ""}`
                      : ""}
                  </p>
                </div>
                <p className="tx-amount">
                  {formatThb(Number(tx.amount), true)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <p className="disclaimer">
        Unofficial personal tool — not affiliated with Grab. View-only for family.
        Only the owner syncs with a Help Centre session token (never stored).
        {stats.lastSyncAt
          ? ` Last owner sync: ${formatWhen(stats.lastSyncAt)}.`
          : ""}
      </p>
    </div>
  );
}
