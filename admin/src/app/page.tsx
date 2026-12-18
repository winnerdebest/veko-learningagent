"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bug, ChevronRight, RefreshCw, Sparkles } from "lucide-react";
import { useAdmin } from "@/components/AdminProvider";
import {
  AdminShell,
  EmptyState,
  KpiCard,
  SkeletonTable,
  StatusPill,
} from "@/components/AdminShell";
import { InteractiveTrendChart } from "@/components/InteractiveChart";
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
  const { maskEmail, maskName, openUserInspector, dataVersion } = useAdmin();
  const [days, setDays] = useState<7 | 14 | 30>(14);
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
  }, [load, dataVersion]);

  const kpis = data?.kpis;
  const estVoiceCost30d = kpis
    ? kpis.total_ai_cost_30d_usd ??
      estimateTokenCostUsd(kpis.prompt_tokens_30d, kpis.response_tokens_30d, kpis.thoughts_tokens_30d)
    : 0;
  const estMargin30d = kpis ? kpis.revenue_30d_usd - estVoiceCost30d : 0;
  const proRatePct =
    kpis && kpis.total_users > 0
      ? ((kpis.active_pro_users / kpis.total_users) * 100).toFixed(1)
      : "0.0";

  const series = data?.daily_series || [];
  const chartPoints = useMemo(
    () =>
      series.map((d) => ({
        date: d.date,
        value:
          metric === "voice_minutes"
            ? d.voice_minutes
            : metric === "signups"
            ? d.signups
            : d.revenue_usd,
      })),
    [series, metric]
  );

  const signupsSpark = useMemo(() => series.map((d) => d.signups), [series]);
  const voiceSpark = useMemo(() => series.map((d) => d.voice_minutes), [series]);
  const revSpark = useMemo(() => series.map((d) => d.revenue_usd), [series]);

  const formatMetric = (v: number) => {
    if (metric === "revenue_usd") return formatMoney(v);
    if (metric === "voice_minutes") return `${Number(v.toFixed(1))} min`;
    return `${Math.round(v)} signup${Math.round(v) === 1 ? "" : "s"}`;
  };

  const unitLabel =
    metric === "voice_minutes"
      ? `Last ${days} days voice`
      : metric === "signups"
      ? `Last ${days} days signups`
      : `Last ${days} days revenue`;

  const openCrashes = kpis?.unresolved_crashes ?? 0;

  return (
    <AdminShell
      title="Overview"
      subtitle="Live students, Veko Pro subscriptions, voice telemetry, and AI margin."
      action={
        <>
          <div
            className="inline-flex rounded-xl p-1 border text-xs font-medium"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
          >
            {([7, 14, 30] as const).map((d) => (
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
          loading={loading && !kpis}
          highlight
          label="Est. MRR"
          value={kpis ? formatMoney(kpis.estimated_mrr_usd) : "-"}
          badge={kpis ? `${proRatePct}% Pro` : undefined}
          sparkline={revSpark}
          sub={
            kpis
              ? `30d ${formatMoney(kpis.revenue_30d_usd)} · All-time ${formatMoney(kpis.revenue_all_time_usd)}`
              : undefined
          }
        />
        <KpiCard
          loading={loading && !kpis}
          label="Total Students"
          value={kpis ? kpis.total_users.toLocaleString() : "-"}
          badge={kpis && kpis.new_users_7d > 0 ? `+${kpis.new_users_7d} / 7d` : undefined}
          sparkline={signupsSpark}
          sub={kpis ? `${kpis.total_decks} decks · ${kpis.new_users_30d} new in 30d` : undefined}
        />
        <KpiCard
          loading={loading && !kpis}
          label="Active Pro"
          value={kpis ? kpis.active_pro_users.toLocaleString() : "-"}
          badge={
            kpis && kpis.billing_issue_users > 0
              ? `${kpis.billing_issue_users} billing`
              : kpis
              ? `${kpis.free_users} free`
              : undefined
          }
          badgeTone={kpis && kpis.billing_issue_users > 0 ? "warning" : "neutral"}
          sub={
            kpis
              ? `${kpis.trialing_users} trialing · ${kpis.billing_issue_users} billing issues`
              : undefined
          }
        />
        <KpiCard
          loading={loading && !kpis}
          label="Live Voice (30d)"
          value={kpis ? formatMinutesShort(kpis.voice_seconds_30d) : "-"}
          sparkline={voiceSpark}
          sub={
            kpis
              ? `Est. AI ${formatMoney(estVoiceCost30d)} · Net ${formatMoney(estMargin30d)}`
              : undefined
          }
        />
      </div>

      {/* Main Interactive Trend Chart + Operations Pulse */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-7">
        <div className="card p-5 sm:p-6 lg:col-span-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-bold tracking-tight">
                Activity Pulse
              </h2>
              <p className="text-xs mt-0.5" style={{ color: "var(--ink-tertiary)" }}>
                Scrub across the chart to inspect daily metrics
              </p>
            </div>
            <div
              className="inline-flex rounded-xl p-1 text-xs font-medium border"
              style={{ backgroundColor: "var(--surface-subtle)", borderColor: "var(--border)" }}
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
                  type="button"
                  onClick={() => setMetric(t.id)}
                  className="btn-press px-3 py-1 rounded-lg cursor-pointer"
                  style={{
                    backgroundColor: metric === t.id ? "var(--surface-elevated)" : "transparent",
                    color: metric === t.id ? "var(--ink)" : "var(--ink-secondary)",
                    boxShadow: metric === t.id ? "0 1px 3px rgba(0,0,0,0.12)" : "none",
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <InteractiveTrendChart
            points={chartPoints}
            formatValue={formatMetric}
            unitLabel={unitLabel}
            loading={loading && series.length === 0}
          />
        </div>

        {/* Side Health & Quick Actions Column */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          {/* AI Economics Card */}
          <div className="card p-5 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                  30d Unit Economics
                </span>
                <Link
                  href="/usage"
                  className="text-[11px] font-medium flex items-center gap-0.5"
                  style={{ color: "var(--accent)" }}
                >
                  <span>Details</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span style={{ color: "var(--ink-secondary)" }}>Gross Revenue</span>
                  <span className="font-mono-code font-semibold tabular-nums">
                    {kpis ? formatMoney(kpis.revenue_30d_usd) : "-"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span style={{ color: "var(--ink-secondary)" }}>Est. Gemini Live Cost</span>
                  <span className="font-mono-code font-semibold tabular-nums">
                    {kpis ? formatMoney(estVoiceCost30d) : "-"}
                  </span>
                </div>
                <div
                  className="pt-2.5 border-t flex items-center justify-between"
                  style={{ borderColor: "var(--border)" }}
                >
                  <span className="font-semibold">Net Est. Margin</span>
                  <span
                    className="font-mono-code font-bold tabular-nums"
                    style={{ color: estMargin30d >= 0 ? "var(--accent)" : "var(--warning)" }}
                  >
                    {kpis ? formatMoney(estMargin30d) : "-"}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t flex items-center justify-between text-[11px]" style={{ borderColor: "var(--border)", color: "var(--ink-tertiary)" }}>
              <span>7d Voice Sessions</span>
              <span className="font-mono-code font-semibold tabular-nums" style={{ color: "var(--ink-secondary)" }}>
                {kpis ? `${kpis.voice_sessions_7d} calls · ${formatMinutesShort(kpis.voice_seconds_7d)}` : "-"}
              </span>
            </div>
          </div>

          {/* Crash Health Tile */}
          <Link
            href="/crashes"
            className="card-interactive p-5 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: openCrashes > 0 ? "var(--danger-soft)" : "var(--accent-soft)",
                  color: openCrashes > 0 ? "var(--danger)" : "var(--accent)",
                }}
              >
                <Bug className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                  Mobile Crash Health
                </div>
                <div className="font-display text-lg font-bold tracking-tight tabular-nums">
                  {openCrashes === 0 ? "All clear" : `${openCrashes} open`}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 shrink-0" style={{ color: "var(--ink-tertiary)" }} />
          </Link>
        </div>
      </div>

      {/* Recent Subscription Events */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="font-display text-base font-bold tracking-tight">
              Recent Subscription Events
            </h2>
            <p className="text-xs" style={{ color: "var(--ink-tertiary)" }}>
              Click any row to inspect the student in the slide-over drawer
            </p>
          </div>
          <Link
            href="/revenue"
            className="text-xs font-semibold flex items-center gap-1"
            style={{ color: "var(--accent)" }}
          >
            <span>Revenue & Funnel</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading && !data ? (
          <SkeletonTable rows={4} />
        ) : !data?.recent_events?.length ? (
          <EmptyState text="No subscription events logged yet. App Store and TestFlight webhooks appear here automatically." />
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
                      <td className="py-3 px-4">
                        <div className="font-medium">
                          {ev.user_email
                            ? maskEmail(ev.user_email)
                            : maskName(ev.user_name, ev.user_id.slice(0, 10))}
                        </div>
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
      </div>
    </AdminShell>
  );
}
