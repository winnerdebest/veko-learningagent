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
  AdminUsageResponse,
  estimateTokenCostUsd,
  formatDateTime,
  formatDuration,
  formatMinutesShort,
  formatMoney,
} from "@/lib/adminClient";

export default function UsagePage() {
  const { maskEmail, maskName, openUserInspector, dataVersion } = useAdmin();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [inputRate, setInputRate] = useState("3.00");
  const [outputRate, setOutputRate] = useState("12.00");
  const [data, setData] = useState<AdminUsageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch<AdminUsageResponse>(`usage?days=${days}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load voice usage.");
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const inPer1M = Math.max(0, parseFloat(inputRate) || 0);
  const outPer1M = Math.max(0, parseFloat(outputRate) || 0);
  const s = data?.summary;
  const totalCost = s
    ? estimateTokenCostUsd(s.prompt_tokens, s.response_tokens, s.thoughts_tokens, inPer1M, outPer1M)
    : 0;
  const costPerMin = s && s.total_minutes > 0 ? totalCost / s.total_minutes : 0;

  return (
    <AdminShell
      title="Voice & Cost"
      subtitle="Live Gemini session durations, token burn, and real cost per voice minute."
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

      {/* Editable Gemini Rate Bar */}
      <div className="card p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold">Gemini Live Cost Calculator</div>
          <div className="text-xs" style={{ color: "var(--ink-tertiary)" }}>
            Adjust per-1M token rates to recalculate live voice cost per minute instantly.
          </div>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs">
            <span style={{ color: "var(--ink-secondary)" }}>Input $/1M</span>
            <input
              type="number"
              step="0.1"
              value={inputRate}
              onChange={(e) => setInputRate(e.target.value)}
              className="input-field w-20 px-2.5 py-1.5 text-xs font-mono-code tabular-nums"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs">
            <span style={{ color: "var(--ink-secondary)" }}>Output $/1M</span>
            <input
              type="number"
              step="0.5"
              value={outputRate}
              onChange={(e) => setOutputRate(e.target.value)}
              className="input-field w-20 px-2.5 py-1.5 text-xs font-mono-code tabular-nums"
            />
          </label>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          loading={loading && !s}
          highlight
          label={`Total Voice (${days}d)`}
          value={s ? formatMinutesShort(s.total_seconds) : "-"}
          sub={s ? `${s.total_sessions} sessions · avg ${formatDuration(s.avg_session_seconds)}` : undefined}
        />
        <KpiCard
          loading={loading && !s}
          label="Est. Cost / Voice Min"
          value={s ? formatMoney(costPerMin) : "-"}
          sub={s ? `Total est. ${formatMoney(totalCost)}` : undefined}
        />
        <KpiCard
          loading={loading && !s}
          label="Prompt Tokens / Min"
          value={s ? s.prompt_tokens_per_min.toLocaleString() : "-"}
          sub={s ? `${(s.prompt_tokens / 1000).toFixed(1)}k total prompt` : undefined}
        />
        <KpiCard
          loading={loading && !s}
          label="Output + Thoughts"
          value={s ? `${((s.response_tokens + s.thoughts_tokens) / 1000).toFixed(1)}k` : "-"}
          sub={s ? `${s.thoughts_tokens.toLocaleString()} thoughts tokens` : undefined}
        />
      </div>

      {/* End Reasons + Top Users */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-6">
        <div className="card p-5">
          <h2 className="font-display text-base font-bold tracking-tight mb-4">
            Session End Reasons
          </h2>
          {!s || Object.keys(s.end_reasons).length === 0 ? (
            <div className="text-xs py-4" style={{ color: "var(--ink-tertiary)" }}>
              No sessions logged in this window.
            </div>
          ) : (
            <div className="space-y-3">
              {Object.entries(s.end_reasons)
                .sort((a, b) => b[1] - a[1])
                .map(([reason, count]) => {
                  const pct =
                    s.total_sessions > 0 ? Math.round((count / s.total_sessions) * 100) : 0;
                  return (
                    <div key={reason} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <StatusPill
                          label={reason.replaceAll("_", " ")}
                          tone={
                            reason === "trial_exhausted"
                              ? "warning"
                              : reason === "window_cooldown" || reason === "pool_exhausted"
                              ? "danger"
                              : "neutral"
                          }
                        />
                        <span className="font-mono-code font-semibold tabular-nums">
                          {count}{" "}
                          <span style={{ color: "var(--ink-tertiary)" }}>({pct}%)</span>
                        </span>
                      </div>
                      <div
                        className="h-1.5 rounded-full overflow-hidden"
                        style={{ backgroundColor: "var(--surface-subtle)" }}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.max(4, pct)}%`, backgroundColor: "var(--accent)" }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        <div className="card p-5">
          <h2 className="font-display text-base font-bold tracking-tight mb-4">
            Top Students by Voice Time
          </h2>
          {!data?.top_users?.length ? (
            <div className="text-xs py-4" style={{ color: "var(--ink-tertiary)" }}>
              No voice usage yet.
            </div>
          ) : (
            <div className="space-y-1">
              {data.top_users.slice(0, 7).map((u) => (
                <button
                  key={u.user_id}
                  type="button"
                  onClick={() => openUserInspector(u.user_id)}
                  className="table-row-hover w-full flex items-center justify-between text-left text-sm px-2.5 py-2 -mx-2.5 rounded-xl cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">
                      {u.email ? maskEmail(u.email) : maskName(u.name)}
                    </div>
                    <div className="text-[11px]" style={{ color: "var(--ink-tertiary)" }}>
                      {u.sessions} session{u.sessions === 1 ? "" : "s"}
                    </div>
                  </div>
                  <span className="font-mono-code text-xs font-semibold tabular-nums shrink-0">
                    {formatDuration(u.seconds)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Sessions */}
      <h2 className="font-display text-base font-bold tracking-tight mb-3">
        Recent Voice Sessions
      </h2>
      {loading && !data ? (
        <SkeletonTable rows={5} />
      ) : !data?.recent_sessions?.length ? (
        <EmptyState text="No voice sessions recorded yet." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr
                className="border-b text-left text-[11px] uppercase tracking-wider"
                style={{ borderColor: "var(--border)", color: "var(--ink-tertiary)" }}
              >
                <th className="py-3 px-4 font-semibold">Student</th>
                <th className="py-3 px-4 font-semibold">Deck</th>
                <th className="py-3 px-4 font-semibold text-right">Duration</th>
                <th className="py-3 px-4 font-semibold text-right">Est. Cost</th>
                <th className="py-3 px-4 font-semibold text-right">End Reason</th>
                <th className="py-3 px-4 font-semibold text-right">Started</th>
              </tr>
            </thead>
            <tbody>
              {data.recent_sessions.map((sess) => {
                const sessCost = estimateTokenCostUsd(
                  sess.prompt_tokens,
                  sess.response_tokens,
                  sess.thoughts_tokens,
                  inPer1M,
                  outPer1M
                );
                return (
                  <tr
                    key={sess.id}
                    onClick={() => openUserInspector(sess.user_id)}
                    className="table-row-hover border-b last:border-b-0 cursor-pointer"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <td className="py-3 px-4 font-medium">
                      {sess.user_email ? maskEmail(sess.user_email) : maskName(sess.user_name)}
                    </td>
                    <td
                      className="py-3 px-4 max-w-[220px] truncate text-xs"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {sess.deck_title || sess.deck_id || "-"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-code text-xs tabular-nums font-semibold">
                      {formatDuration(sess.seconds_used)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-code tabular-nums text-xs">
                      {sessCost > 0 ? formatMoney(sessCost) : "-"}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <StatusPill label={sess.end_reason.replaceAll("_", " ")} />
                    </td>
                    <td
                      className="py-3 px-4 text-right text-xs tabular-nums"
                      style={{ color: "var(--ink-tertiary)" }}
                    >
                      {formatDateTime(sess.started_at)}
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
