"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useAdmin } from "@/components/AdminProvider";
import {
  AdminShell,
  EmptyState,
  KpiCard,
  SkeletonTable,
  StatusPill,
} from "@/components/AdminShell";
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
  const { maskEmail, maskName, openUserInspector, dataVersion } = useAdmin();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [source, setSource] = useState("all");
  const [data, setData] = useState<AdminRevenueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoverStep, setHoverStep] = useState<number | null>(null);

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
  }, [load, dataVersion]);

  const counts = data?.funnel?.counts || {};
  const viewed = counts.paywall_viewed || 0;
  const selected = counts.plan_selected || 0;
  const started = counts.purchase_started || 0;
  const succeeded = counts.purchase_succeeded || 0;
  const convPct = viewed > 0 ? ((succeeded / viewed) * 100).toFixed(1) : "0.0";

  const funnelSteps = [
    { label: "Paywall Viewed", count: viewed, prev: viewed },
    { label: "Plan Selected", count: selected, prev: viewed },
    { label: "Purchase Started", count: started, prev: selected },
    { label: "Purchase Succeeded", count: succeeded, prev: started },
  ];
  const funnelMax = Math.max(1, viewed, selected, started, succeeded);

  return (
    <AdminShell
      title="Revenue & Funnel"
      subtitle="Subscription revenue by plan & store, plus interactive paywall conversion funnel."
      action={
        <>
          <div
            className="inline-flex rounded-xl p-1 border text-xs font-medium"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
          >
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className="btn-press px-2.5 py-1 rounded-lg cursor-pointer tabular-nums"
                style={{
                  backgroundColor: days === d ? "var(--accent-soft)" : "transparent",
                  color: days === d ? "var(--accent)" : "var(--ink-secondary)",
                }}
              >
                {d}d
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={load}
            className="btn-press card px-3 py-2 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </>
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
          loading={loading && !data}
          highlight
          label={`Gross Revenue (${days}d)`}
          value={data ? formatMoney(data.summary.gross_usd) : "-"}
          sub={data ? `${data.summary.events_count} billing events` : undefined}
        />
        <KpiCard
          loading={loading && !data}
          label="Paywall Conversion"
          value={data ? `${convPct}%` : "-"}
          sub={`${succeeded} succeeded / ${viewed} viewed`}
        />
        <KpiCard
          loading={loading && !data}
          label="Cancelled / Failed"
          value={
            data ? `${counts.purchase_cancelled || 0} / ${counts.purchase_failed || 0}` : "-"
          }
          sub="Checkout cancel vs store error"
        />
        <KpiCard
          loading={loading && !data}
          label="Restores"
          value={
            data ? `${counts.restore_succeeded || 0} / ${counts.restore_tapped || 0}` : "-"
          }
          sub="Succeeded / tapped"
        />
      </div>

      {/* Interactive Funnel + Plan Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-7">
        <div className="card p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="font-display text-base font-bold tracking-tight">
                Paywall Conversion Funnel
              </h2>
              <p className="text-xs mt-0.5" style={{ color: "var(--ink-tertiary)" }}>
                Hover any stage to see step retention and drop-off
              </p>
            </div>
            <div className="flex items-center gap-1 flex-wrap">
              {SOURCES.map((s) => {
                const active = source === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSource(s.id)}
                    className="btn-press px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer border"
                    style={{
                      backgroundColor: active ? "var(--accent-soft)" : "var(--surface-subtle)",
                      borderColor: active ? "var(--accent)" : "transparent",
                      color: active ? "var(--accent)" : "var(--ink-secondary)",
                    }}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3.5">
            {funnelSteps.map((step, idx) => {
              const pctOfTop = Math.round((step.count / funnelMax) * 100);
              const stepKeep =
                idx > 0 && step.prev > 0 ? Math.round((step.count / step.prev) * 100) : null;
              const isHover = hoverStep === idx;

              return (
                <div
                  key={step.label}
                  onMouseEnter={() => setHoverStep(idx)}
                  onMouseLeave={() => setHoverStep(null)}
                  className="p-2.5 -mx-2.5 rounded-xl transition-colors"
                  style={{ backgroundColor: isHover ? "var(--surface-hover)" : "transparent" }}
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold flex items-center gap-2">
                      <span
                        className="font-mono-code text-[10px] w-5 h-5 rounded-md flex items-center justify-center"
                        style={{
                          backgroundColor: "var(--surface-subtle)",
                          color: "var(--ink-tertiary)",
                        }}
                      >
                        {idx + 1}
                      </span>
                      <span>{step.label}</span>
                    </span>
                    <div className="flex items-center gap-2 tabular-nums">
                      {stepKeep !== null ? (
                        <span
                          className="text-[11px] px-2 py-0.5 rounded-full font-medium"
                          style={{
                            backgroundColor: "var(--surface-subtle)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          {stepKeep}% of prev
                        </span>
                      ) : null}
                      <span className="font-mono-code font-bold">{step.count.toLocaleString()}</span>
                    </div>
                  </div>
                  <div
                    className="h-2.5 rounded-full overflow-hidden"
                    style={{ backgroundColor: "var(--surface-subtle)" }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(step.count > 0 ? 4 : 0, pctOfTop)}%`,
                        backgroundColor: "var(--accent)",
                        opacity: 1 - idx * 0.14,
                        transition: "width 280ms var(--ease-out)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Revenue by Plan & Store */}
        <div className="card p-5 sm:p-6 lg:col-span-5 flex flex-col justify-between gap-5">
          <div>
            <h2 className="font-display text-base font-bold tracking-tight mb-4">
              Revenue by Plan
            </h2>
            {!data?.summary.by_plan?.length ? (
              <div className="text-xs py-6 text-center" style={{ color: "var(--ink-tertiary)" }}>
                No paid plan renewals recorded in this window yet.
              </div>
            ) : (
              <div className="space-y-3">
                {data.summary.by_plan.map((p) => {
                  const share =
                    data.summary.gross_usd > 0
                      ? Math.round((p.revenue_usd / data.summary.gross_usd) * 100)
                      : 0;
                  return (
                    <div key={p.product_id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono-code font-medium">{p.product_id}</span>
                        <span className="font-semibold tabular-nums">
                          {formatMoney(p.revenue_usd)}{" "}
                          <span style={{ color: "var(--ink-tertiary)" }}>({p.count})</span>
                        </span>
                      </div>
                      <div
                        className="h-1.5 rounded-full overflow-hidden"
                        style={{ backgroundColor: "var(--surface-subtle)" }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.max(4, share)}%`, backgroundColor: "var(--accent)" }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 border-t" style={{ borderColor: "var(--border)" }}>
            <div
              className="text-[11px] font-semibold uppercase tracking-wider mb-2.5"
              style={{ color: "var(--ink-tertiary)" }}
            >
              By Store
            </div>
            {!data || Object.keys(data.summary.by_store).length === 0 ? (
              <div className="text-xs" style={{ color: "var(--ink-tertiary)" }}>
                Waiting for first store checkout.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {Object.entries(data.summary.by_store).map(([st, usd]) => (
                  <div
                    key={st}
                    className="px-3 py-1.5 rounded-xl border text-xs flex items-center gap-2"
                    style={{
                      backgroundColor: "var(--surface-subtle)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <span className="capitalize font-medium">{st}</span>
                    <span className="font-mono-code font-bold tabular-nums">{formatMoney(usd)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Billing Events */}
      <h2 className="font-display text-base font-bold tracking-tight mb-3">
        Billing Event Ledger
      </h2>
      {loading && !data ? (
        <SkeletonTable rows={5} />
      ) : !data?.recent_events?.length ? (
        <EmptyState text="No subscription events logged in this period." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr
                className="border-b text-left text-[11px] uppercase tracking-wider"
                style={{ borderColor: "var(--border)", color: "var(--ink-tertiary)" }}
              >
                <th className="py-3 px-4 font-semibold">Student</th>
                <th className="py-3 px-4 font-semibold">Event</th>
                <th className="py-3 px-4 font-semibold">Product</th>
                <th className="py-3 px-4 font-semibold">Store</th>
                <th className="py-3 px-4 font-semibold text-right">Amount</th>
                <th className="py-3 px-4 font-semibold text-right">Time</th>
              </tr>
            </thead>
            <tbody>
              {data.recent_events.map((ev) => {
                const tone =
                  ev.event_type === "INITIAL_PURCHASE" ||
                  ev.event_type === "RENEWAL" ||
                  ev.event_type === "ADMIN_GRANT"
                    ? "accent"
                    : ev.event_type === "BILLING_ISSUE"
                    ? "warning"
                    : ev.event_type === "EXPIRATION" || ev.event_type === "CANCELLATION"
                    ? "danger"
                    : "neutral";

                return (
                  <tr
                    key={ev.id}
                    onClick={() => openUserInspector(ev.user_id)}
                    className="table-row-hover border-b last:border-b-0 cursor-pointer"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <td className="py-3 px-4 font-medium">
                      {ev.user_email
                        ? maskEmail(ev.user_email)
                        : maskName(ev.user_name, ev.user_id.slice(0, 10))}
                    </td>
                    <td className="py-3 px-4">
                      <StatusPill
                        label={ev.event_type.replaceAll("_", " ").toLowerCase()}
                        tone={tone}
                      />
                    </td>
                    <td
                      className="py-3 px-4 font-mono-code text-xs"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {ev.product_id || "-"}
                    </td>
                    <td
                      className="py-3 px-4 capitalize text-xs"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {ev.store || "-"}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold">
                      {ev.price_usd > 0 ? formatMoney(ev.price_usd) : "-"}
                    </td>
                    <td
                      className="py-3 px-4 text-right text-xs tabular-nums"
                      style={{ color: "var(--ink-tertiary)" }}
                    >
                      {formatDateTime(ev.created_at)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AdminShell>
  );
}
