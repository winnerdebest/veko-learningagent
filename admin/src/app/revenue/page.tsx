"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AdminShell, EmptyState, KpiCard, StatusPill } from "@/components/AdminShell";
import {
  adminFetch,
  AdminRevenueResponse,
  formatDateTime,
  formatMoney,
} from "@/lib/adminClient";

const SOURCES = [
  { id: "all", label: "All Sources" },
  { id: "trial_end", label: "Trial End" },
  { id: "gate", label: "Voice Gate" },
  { id: "upload", label: "Deck Limit" },
  { id: "settings", label: "Profile" },
] as const;

export default function RevenuePage() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [source, setSource] = useState("all");
  const [data, setData] = useState<AdminRevenueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch<AdminRevenueResponse>(
        `revenue?days=${days}&source=${encodeURIComponent(source)}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load revenue data.");
    } finally {
      setLoading(false);
    }
  }, [days, source]);

  useEffect(() => {
    load();
  }, [load]);

  const counts = data?.funnel?.counts || {};
  const viewed = counts.paywall_viewed || 0;
  const selected = counts.plan_selected || 0;
  const started = counts.purchase_started || 0;
  const succeeded = counts.purchase_succeeded || 0;
  const convPct = viewed > 0 ? ((succeeded / viewed) * 100).toFixed(1) : "0.0";

  const funnelSteps = [
    { label: "Paywall Viewed", count: viewed },
    { label: "Plan Selected", count: selected },
    { label: "Purchase Started", count: started },
    { label: "Purchase Succeeded", count: succeeded },
  ];
  const funnelMax = Math.max(1, viewed, selected, started, succeeded);

  return (
    <AdminShell
      title="Revenue & Paywall Funnel"
      subtitle="Subscription revenue by plan & store, plus live conversion funnel."
      action={
        <div
          className="inline-flex rounded-xl p-1 border text-xs font-medium"
          style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
        >
          {([7, 30, 90] as const).map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className="px-2.5 py-1 rounded-lg cursor-pointer"
              style={{
                backgroundColor: days === d ? "var(--accent-soft)" : "transparent",
                color: days === d ? "var(--accent)" : "var(--ink-secondary)",
              }}
            >
              {d}d
            </button>
          ))}
        </div>
      }
    >
      {error ? (
        <div className="card p-4 mb-5 text-sm" style={{ color: "var(--danger)" }}>
          {error}
        </div>
      ) : null}

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label={`Gross Revenue (${days}d)`}
          value={data ? formatMoney(data.summary.gross_usd) : "—"}
          sub={data ? `${data.summary.events_count} billing events` : undefined}
        />
        <KpiCard
          label="Paywall Conversion"
          value={data ? `${convPct}%` : "—"}
          sub={`${succeeded} succeeded / ${viewed} viewed`}
        />
        <KpiCard
          label="Cancelled / Failed"
          value={
            data
              ? `${counts.purchase_cancelled || 0} / ${counts.purchase_failed || 0}`
              : "—"
          }
          sub="Checkout cancel vs store error"
        />
        <KpiCard
          label="Restores"
          value={
            data
              ? `${counts.restore_succeeded || 0} / ${counts.restore_tapped || 0}`
              : "—"
          }
          sub="Succeeded / tapped"
        />
      </div>

      {/* Funnel + Plan Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="card p-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
            <h2 className="text-sm font-semibold">Paywall Funnel</h2>
            <div className="flex flex-wrap gap-1">
              {SOURCES.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSource(s.id)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: source === s.id ? "var(--accent-soft)" : "var(--surface-subtle)",
                    color: source === s.id ? "var(--accent)" : "var(--ink-secondary)",
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3.5">
            {funnelSteps.map((step) => {
              const width = Math.max(step.count > 0 ? 6 : 0, Math.round((step.count / funnelMax) * 100));
              const rate = viewed > 0 ? `${Math.round((step.count / viewed) * 100)}%` : "0%";
              return (
                <div key={step.label}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium">{step.label}</span>
                    <span className="tabular-nums" style={{ color: "var(--ink-secondary)" }}>
                      {step.count.toLocaleString()} ({rate})
                    </span>
                  </div>
                  <div
                    className="h-2.5 rounded-full overflow-hidden"
                    style={{ backgroundColor: "var(--surface-subtle)" }}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${width}%`, backgroundColor: "var(--accent)" }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-semibold mb-4">Revenue by Plan & Store</h2>
          {loading && !data ? (
            <div className="text-sm" style={{ color: "var(--ink-secondary)" }}>
              Loading...
            </div>
          ) : !data?.summary.by_plan.length ? (
            <div className="text-sm" style={{ color: "var(--ink-secondary)" }}>
              No paid subscription events recorded in the last {days} days.
            </div>
          ) : (
            <div className="space-y-3">
              {data.summary.by_plan.map((p) => (
                <div
                  key={p.product_id}
                  className="flex items-center justify-between py-2 border-b last:border-b-0"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div>
                    <div className="text-sm font-mono font-medium">{p.product_id}</div>
                    <div className="text-xs" style={{ color: "var(--ink-tertiary)" }}>
                      {p.count} payment{p.count === 1 ? "" : "s"}
                    </div>
                  </div>
                  <div className="text-sm font-bold tabular-nums">{formatMoney(p.revenue_usd)}</div>
                </div>
              ))}

              <div className="pt-3 flex flex-wrap gap-2">
                {Object.entries(data.summary.by_store).map(([st, amt]) => (
                  <div
                    key={st}
                    className="px-3 py-1.5 rounded-xl text-xs font-medium tabular-nums"
                    style={{ backgroundColor: "var(--surface-subtle)" }}
                  >
                    <span className="capitalize">{st}:</span> {formatMoney(amt)}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Event Log */}
      <h2 className="text-sm font-semibold mb-3">Subscription Event Log</h2>
      {!data?.recent_events?.length ? (
        <EmptyState text="No subscription webhook events yet." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr
                className="border-b text-left text-xs"
                style={{ borderColor: "var(--border)", color: "var(--ink-tertiary)" }}
              >
                <th className="py-3 px-4 font-medium">User</th>
                <th className="py-3 px-4 font-medium">Event</th>
                <th className="py-3 px-4 font-medium">Product</th>
                <th className="py-3 px-4 font-medium">Store</th>
                <th className="py-3 px-4 font-medium text-right">Amount</th>
                <th className="py-3 px-4 font-medium text-right">Time</th>
              </tr>
            </thead>
            <tbody>
              {data.recent_events.map((ev) => (
                <tr
                  key={ev.id}
                  className="border-b last:border-b-0"
                  style={{ borderColor: "var(--border)" }}
                >
                  <td className="py-3 px-4">
                    <Link href={`/users/${ev.user_id}`} className="font-medium hover:underline">
                      {ev.user_email || ev.user_name || ev.user_id.slice(0, 10)}
                    </Link>
                  </td>
                  <td className="py-3 px-4">
                    <StatusPill
                      label={ev.event_type.replaceAll("_", " ").toLowerCase()}
                      tone={
                        ev.event_type === "INITIAL_PURCHASE" || ev.event_type === "RENEWAL"
                          ? "accent"
                          : ev.event_type === "BILLING_ISSUE"
                          ? "warning"
                          : ev.event_type === "EXPIRATION" || ev.event_type === "CANCELLATION"
                          ? "danger"
                          : "neutral"
                      }
                    />
                  </td>
                  <td className="py-3 px-4 font-mono text-xs" style={{ color: "var(--ink-secondary)" }}>
                    {ev.product_id || "—"}
                  </td>
                  <td className="py-3 px-4 capitalize text-xs" style={{ color: "var(--ink-secondary)" }}>
                    {ev.store}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums font-medium">
                    {ev.price_usd > 0 ? formatMoney(ev.price_usd) : "—"}
                  </td>
                  <td
                    className="py-3 px-4 text-right text-xs tabular-nums"
                    style={{ color: "var(--ink-tertiary)" }}
                  >
                    {formatDateTime(ev.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminShell>
  );
}
