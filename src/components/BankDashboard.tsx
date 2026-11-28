"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { labelBankCategory } from "@/lib/bank-categories";
import { formatThb, formatWhen } from "@/lib/format";

type BankTxn = {
  id: string;
  date_time: string;
  vendor: string;
  description: string | null;
  currency: string;
  amount: string | number;
  direction: string;
  category: string;
};

type VendorGroup = {
  vendor: string;
  category: string;
  amount: number;
  count: number;
  transactions: BankTxn[];
};

type CategoryGroup = {
  category: string;
  amount: number;
  count: number;
  vendors: string[];
  transactions: BankTxn[];
};

type BankPayload = {
  currency: string;
  mode: "pdf" | "empty";
  seedAvailable: boolean;
  totals: {
    spent: number;
    received: number;
    count: number;
    vendors: number;
    categories: number;
  };
  vendors: VendorGroup[];
  categories: CategoryGroup[];
};

type GroupMode = "category" | "vendor";

export function BankDashboard() {
  const [data, setData] = useState<BankPayload | null>(null);
  const [groupMode, setGroupMode] = useState<GroupMode>("category");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/bank/stats");
      if (!res.ok) {
        setError("Could not load bank transactions.");
        setLoading(false);
        return;
      }
      const payload = (await res.json()) as BankPayload;
      setData(payload);
    } catch {
      setError("Could not reach the bank API.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!data) return;
    const initial: Record<string, boolean> = {};
    if (groupMode === "category") {
      for (const g of data.categories.slice(0, 3)) initial[g.category] = true;
    } else {
      for (const g of data.vendors.slice(0, 3)) initial[g.vendor] = true;
    }
    setOpen(initial);
  }, [data, groupMode]);

  const maxCategorySpend = useMemo(() => {
    if (!data) return 1;
    return Math.max(
      ...data.categories
        .filter((c) => c.amount > 0)
        .map((c) => c.amount),
      1,
    );
  }, [data]);

  if (loading && !data) {
    return (
      <div className="dash-shell">
        <p className="muted pulse">Loading bank transactions…</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="dash-shell">
        <p className="error-text">{error ?? "Nothing to show."}</p>
      </div>
    );
  }

  const empty = data.mode === "empty" || data.vendors.length === 0;

  return (
    <div className="dash-shell">
      <section className="dash-hero">
        <div>
          <p className="eyebrow fade-up">Bank statement · Thailand</p>
          <h1 className="dash-title fade-up delay-1">Bank transactions</h1>
          <p className="lede fade-up delay-2">
            Classified from UOB eStatements by category and vendor. Fees & tax
            covers bank withholding tax and explicit fee / GST / FX ledger lines.{" "}
            {empty ? (
              <span className="sample-pill">Waiting for bank PDF seed</span>
            ) : (
              <span className="live-pill">PDF import</span>
            )}
          </p>
        </div>
        <div className="dash-actions fade-up delay-2">
          {!empty && (
            <div className="month-chips" role="tablist" aria-label="Group by">
              <button
                type="button"
                role="tab"
                aria-selected={groupMode === "category"}
                className={
                  groupMode === "category" ? "month-chip active" : "month-chip"
                }
                onClick={() => setGroupMode("category")}
              >
                By category
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={groupMode === "vendor"}
                className={
                  groupMode === "vendor" ? "month-chip active" : "month-chip"
                }
                onClick={() => setGroupMode("vendor")}
              >
                By vendor
              </button>
            </div>
          )}
          <button type="button" className="btn-ghost" onClick={() => void load()}>
            Refresh
          </button>
        </div>
      </section>

      {!empty && (
        <section className="totals-grid bank-totals">
          <article className="total-tile fade-up delay-1">
            <p className="total-label">Spent</p>
            <p className="total-value">{formatThb(data.totals.spent)}</p>
          </article>
          <article className="total-tile fade-up delay-2">
            <p className="total-label">Received</p>
            <p className="total-value">{formatThb(data.totals.received)}</p>
          </article>
          <article className="total-tile fade-up delay-3">
            <p className="total-label">Categories</p>
            <p className="total-value">{data.totals.categories}</p>
          </article>
          <article className="total-tile fade-up delay-4">
            <p className="total-label">Transactions</p>
            <p className="total-value">{data.totals.count}</p>
          </article>
        </section>
      )}

      {!empty && groupMode === "category" && (
        <section className="panel fade-up delay-1">
          <h2>Spend by category</h2>
          <ul className="breakdown-list">
            {data.categories
              .filter((c) => c.amount > 0)
              .map((row) => (
                <li key={row.category}>
                  <div className="breakdown-row">
                    <span>{labelBankCategory(row.category)}</span>
                    <span>
                      {formatThb(row.amount)} · {row.count}
                    </span>
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{
                        width: `${(row.amount / maxCategorySpend) * 100}%`,
                      }}
                    />
                  </div>
                </li>
              ))}
          </ul>
        </section>
      )}

      {empty ? (
        <section className="panel fade-up delay-1">
          <h2>No bank statement yet</h2>
          <p className="muted">
            Upload your bank PDF in chat (or place it under{" "}
            <code>data/</code>). We’ll parse it into{" "}
            <code>data/bank-statement.json</code> and classify spend by
            category here.
          </p>
        </section>
      ) : groupMode === "category" ? (
        <div className="vendor-stack">
          {data.categories.map((group, i) => {
            const key = group.category;
            const isOpen = open[key] ?? false;
            return (
              <section
                key={key}
                className={`panel vendor-panel fade-up delay-${Math.min(i + 1, 4)}`}
              >
                <button
                  type="button"
                  className="vendor-head"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpen((prev) => ({ ...prev, [key]: !isOpen }))
                  }
                >
                  <span>
                    <span className="vendor-name">
                      {labelBankCategory(group.category)}
                    </span>
                    <span className="muted">
                      {" "}
                      · {group.count} txn{group.count === 1 ? "" : "s"} ·{" "}
                      {group.vendors.length} vendor
                      {group.vendors.length === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="vendor-sum">{formatThb(group.amount)}</span>
                </button>
                {isOpen && (
                  <ul className="tx-list">
                    {group.transactions.map((tx) => (
                      <li key={tx.id} className="tx-row">
                        <div>
                          <p className="tx-title">
                            {tx.vendor}
                            {tx.description ? (
                              <span className="tx-sub">
                                {" "}
                                · {tx.description}
                              </span>
                            ) : null}
                          </p>
                          <p className="tx-meta">{formatWhen(tx.date_time)}</p>
                        </div>
                        <p
                          className={
                            tx.direction === "credit"
                              ? "tx-amount credit"
                              : "tx-amount"
                          }
                        >
                          {tx.direction === "credit" ? "+" : "−"}
                          {formatThb(Math.abs(Number(tx.amount)), true)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="vendor-stack">
          {data.vendors.map((group, i) => {
            const isOpen = open[group.vendor] ?? false;
            return (
              <section
                key={group.vendor}
                className={`panel vendor-panel fade-up delay-${Math.min(i + 1, 4)}`}
              >
                <button
                  type="button"
                  className="vendor-head"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpen((prev) => ({
                      ...prev,
                      [group.vendor]: !isOpen,
                    }))
                  }
                >
                  <span>
                    <span className="vendor-name">{group.vendor}</span>
                    <span className="muted">
                      {" "}
                      · {labelBankCategory(group.category)} · {group.count} txn
                      {group.count === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="vendor-sum">{formatThb(group.amount)}</span>
                </button>
                {isOpen && (
                  <ul className="tx-list">
                    {group.transactions.map((tx) => (
                      <li key={tx.id} className="tx-row">
                        <div>
                          <p className="tx-title">
                            {tx.description?.trim() || group.vendor}
                          </p>
                          <p className="tx-meta">{formatWhen(tx.date_time)}</p>
                        </div>
                        <p
                          className={
                            tx.direction === "credit"
                              ? "tx-amount credit"
                              : "tx-amount"
                          }
                        >
                          {tx.direction === "credit" ? "+" : "−"}
                          {formatThb(Math.abs(Number(tx.amount)), true)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
