"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { AdminShell, EmptyState, KpiCard, StatusPill } from "@/components/AdminShell";
import {
  adminFetch,
  AdminOverview,
  estimateTokenCostUsd,
  formatDateTime,
  formatMinutesShort,
  formatMoney,
} from "@/lib/adminClient";

type MetricTab = "voice_minutes" | "signups" | "revenue_usd";

export default function OverviewPage() {
  const [days, setDays] = useState<14 | 30>(14);
  const [metric, setMetric] = useState<MetricTab>("voice_minutes");
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch<AdminOverview>(`overview?days=${days}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overview.");
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  const kpis = data?.kpis;
  const estVoiceCost30d = kpis
    ? estimateTokenCostUsd(kpis.prompt_tokens_30d, kpis.response_tokens_30d, kpis.thoughts_tokens_30d)
    : 0;
  const estMargin30d = kpis ? kpis.revenue_30d_usd - estVoiceCost30d : 0;

  const series = data?.daily_series || [];
  const maxVal = Math.max(
    1,
    ...series.map((d) =>
      metric === "voice_minutes"
        ? d.voice_minutes
        : metric === "signups"
        ? d.signups
        : d.revenue_usd
    )
  );

  return (
    <AdminShell
      title="Overview"
      subtitle="Live users, subscriptions, voice minutes, and estimated Gemini margin."
      action={
        <>
          <div
            className="inline-flex rounded-xl p-1 border text-xs font-medium"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
          >
            {([14, 30] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className="px-2.5 py-1 rounded-lg cursor-pointer transition-colors"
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
            onClick={load}
            className="card px-3 py-2 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </>
      }
    >
      {error ? (
        <div
          className="card p-4 mb-6 text-sm"
          style={{ color: "var(--danger)", borderColor: "var(--danger)" }}
        >
          {error}
        </div>
      ) : null}

      {/* Top KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label="Total Users"
          value={kpis ? kpis.total_users.toLocaleString() : "—"}
          sub={kpis ? `+${kpis.new_users_7d} in 7d · ${kpis.total_decks} decks` : undefined}
        />
        <KpiCard
          label="Active Pro Subscribers"
          value={kpis ? kpis.active_pro_users.toLocaleString() : "—"}
          sub={
            kpis
              ? `${kpis.trialing_users} trialing · ${kpis.billing_issue_users} billing issue`
              : undefined
          }
        />
        <KpiCard
          label="Revenue (30d)"
          value={kpis ? formatMoney(kpis.revenue_30d_usd) : "—"}
          sub={
            kpis
              ? `Est. MRR ${formatMoney(kpis.estimated_mrr_usd)} · All-time ${formatMoney(kpis.revenue_all_time_usd)}`
              : undefined
          }
        />
        <KpiCard
          label="Live Voice (30d)"
          value={kpis ? formatMinutesShort(kpis.voice_seconds_30d) : "—"}
          sub={
            kpis
              ? `Est. AI cost ${formatMoney(estVoiceCost30d)} · Net ${formatMoney(estMargin30d)}`
              : undefined
          }
        />
      </div>

      {/* Daily Trend Chart */}
      <div className="card p-5 mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
          <div>
            <h2 className="text-sm font-semibold">Daily Activity ({days} days)</h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--ink-tertiary)" }}>
              Hover bars to inspect daily totals
            </p>
          </div>
          <div
            className="inline-flex rounded-xl p-1 text-xs font-medium"
            style={{ backgroundColor: "var(--surface-subtle)" }}
          >
            {(
              [
                { id: "voice_minutes", label: "Voice Mins" },
                { id: "signups", label: "Signups" },
                { id: "revenue_usd", label: "Revenue" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setMetric(t.id)}
                className="px-3 py-1 rounded-lg cursor-pointer transition-colors"
                style={{
                  backgroundColor: metric === t.id ? "var(--surface)" : "transparent",
                  color: metric === t.id ? "var(--ink)" : "var(--ink-secondary)",
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-44 flex items-end gap-1.5 pt-2">
          {series.map((pt) => {
            const val =
              metric === "voice_minutes"
                ? pt.voice_minutes
                : metric === "signups"
                ? pt.signups
                : pt.revenue_usd;
            const pct = Math.max(val > 0 ? 6 : 2, Math.round((val / maxVal) * 100));
            const tooltip =
              metric === "revenue_usd"
                ? `${pt.date}: ${formatMoney(val)}`
                : metric === "voice_minutes"
                ? `${pt.date}: ${val} min`
                : `${pt.date}: ${val} signups`;

            return (
              <div
                key={pt.date}
                title={tooltip}
                className="flex-1 flex flex-col items-center justify-end h-full group"
              >
                <div
                  className="w-full rounded-t-md transition-all"
                  style={{
                    height: `${pct}%`,
                    backgroundColor: val > 0 ? "var(--accent)" : "var(--surface-subtle)",
                    opacity: val > 0 ? 0.88 : 1,
                  }}
                />
              </div>
            );
          })}
        </div>
        {series.length > 0 ? (
          <div
            className="flex justify-between text-[11px] mt-2 tabular-nums"
            style={{ color: "var(--ink-tertiary)" }}
          >
            <span>{series[0]?.date}</span>
            <span>{series[Math.floor(series.length / 2)]?.date}</span>
            <span>{series[series.length - 1]?.date}</span>
          </div>
        ) : null}
      </div>

      {/* Recent Subscription Events */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold">Recent Subscription Events</h2>
          <Link
            href="/revenue"
            className="text-xs font-medium"
            style={{ color: "var(--accent)" }}
          >
            View all revenue & funnel →
          </Link>
        </div>

        {!data?.recent_events?.length ? (
          <EmptyState text="No subscription events logged yet. Test Store or App Store webhooks will appear here automatically." />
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
                      className="border-b last:border-b-0"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <td className="py-3 px-4">
                        <Link
                          href={`/users/${ev.user_id}`}
                          className="font-medium hover:underline"
                        >
                          {ev.user_email || ev.user_name || ev.user_id.slice(0, 10)}
                        </Link>
                      </td>
                      <td className="py-3 px-4">
                        <StatusPill label={ev.event_type.replaceAll("_", " ").toLowerCase()} tone={tone} />
                      </td>
                      <td className="py-3 px-4 font-mono text-xs" style={{ color: "var(--ink-secondary)" }}>
                        {ev.product_id || "—"}
                      </td>
                      <td className="py-3 px-4 capitalize text-xs" style={{ color: "var(--ink-secondary)" }}>
                        {ev.store || "—"}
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
