"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AdminShell, EmptyState, KpiCard, StatusPill } from "@/components/AdminShell";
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
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [inputRate, setInputRate] = useState("3.00");
  const [outputRate, setOutputRate] = useState("12.00");
  const [data, setData] = useState<AdminUsageResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await adminFetch<AdminUsageResponse>(`usage?days=${days}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load voice usage.");
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  const inPer1M = Math.max(0, parseFloat(inputRate) || 0);
  const outPer1M = Math.max(0, parseFloat(outputRate) || 0);
  const s = data?.summary;
  const totalCost = s
    ? estimateTokenCostUsd(s.prompt_tokens, s.response_tokens, s.thoughts_tokens, inPer1M, outPer1M)
    : 0;
  const costPerMin = s && s.total_minutes > 0 ? totalCost / s.total_minutes : 0;

  return (
    <AdminShell
      title="Voice Usage & Cost"
      subtitle="Live Gemini session durations, token burn, and real cost per voice minute."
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

      {/* Editable Gemini Rate Bar */}
      <div className="card p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold">Gemini Live Cost Calculator</div>
          <div className="text-xs" style={{ color: "var(--ink-tertiary)" }}>
            Adjust per-1M token rates to recalculate exact cost per voice minute below.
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
              className="input-field w-20 px-2.5 py-1.5 text-xs tabular-nums"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs">
            <span style={{ color: "var(--ink-secondary)" }}>Output $/1M</span>
            <input
              type="number"
              step="0.5"
              value={outputRate}
              onChange={(e) => setOutputRate(e.target.value)}
              className="input-field w-20 px-2.5 py-1.5 text-xs tabular-nums"
            />
          </label>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label={`Total Voice (${days}d)`}
          value={s ? formatMinutesShort(s.total_seconds) : "—"}
          sub={s ? `${s.total_sessions} sessions · avg ${formatDuration(s.avg_session_seconds)}` : undefined}
        />
        <KpiCard
          label="Est. Cost / Voice Min"
          value={s ? formatMoney(costPerMin) : "—"}
          sub={s ? `Total est. ${formatMoney(totalCost)}` : undefined}
        />
        <KpiCard
          label="Prompt Tokens / Min"
          value={s ? s.prompt_tokens_per_min.toLocaleString() : "—"}
          sub={s ? `${(s.prompt_tokens / 1000).toFixed(1)}k total prompt` : undefined}
        />
        <KpiCard
          label="Output + Thoughts"
          value={s ? `${((s.response_tokens + s.thoughts_tokens) / 1000).toFixed(1)}k` : "—"}
          sub={s ? `${s.thoughts_tokens.toLocaleString()} thoughts tokens` : undefined}
        />
      </div>

      {/* End Reasons + Top Users */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="card p-5">
          <h2 className="text-sm font-semibold mb-4">Session End Reasons</h2>
          {!s || Object.keys(s.end_reasons).length === 0 ? (
            <div className="text-sm" style={{ color: "var(--ink-secondary)" }}>
              No sessions logged in this window.
            </div>
          ) : (
            <div className="space-y-2.5">
              {Object.entries(s.end_reasons)
                .sort((a, b) => b[1] - a[1])
                .map(([reason, count]) => (
                  <div key={reason} className="flex items-center justify-between text-sm">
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
                    <span className="font-semibold tabular-nums">{count}</span>
                  </div>
                ))}
            </div>
          )}
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-semibold mb-4">Top Users by Voice Time</h2>
          {!data?.top_users?.length ? (
            <div className="text-sm" style={{ color: "var(--ink-secondary)" }}>
              No voice usage yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.top_users.slice(0, 8).map((u) => (
                <div
                  key={u.user_id}
                  className="flex items-center justify-between text-sm py-1 border-b last:border-b-0"
                  style={{ borderColor: "var(--border)" }}
                >
                  <Link href={`/users/${u.user_id}`} className="min-w-0 hover:underline">
                    <div className="font-medium truncate">{u.email || u.name}</div>
                    <div className="text-xs" style={{ color: "var(--ink-tertiary)" }}>
                      {u.sessions} session{u.sessions === 1 ? "" : "s"}
                    </div>
                  </Link>
                  <span className="font-semibold tabular-nums shrink-0">
                    {formatDuration(u.seconds)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Sessions */}
      <h2 className="text-sm font-semibold mb-3">Recent Voice Sessions</h2>
      {!data?.recent_sessions?.length ? (
        <EmptyState text="No voice sessions recorded yet." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr
                className="border-b text-left text-xs"
                style={{ borderColor: "var(--border)", color: "var(--ink-tertiary)" }}
              >
                <th className="py-3 px-4 font-medium">User</th>
                <th className="py-3 px-4 font-medium">Deck</th>
                <th className="py-3 px-4 font-medium text-right">Duration</th>
                <th className="py-3 px-4 font-medium text-right">Est. Cost</th>
                <th className="py-3 px-4 font-medium text-right">End Reason</th>
                <th className="py-3 px-4 font-medium text-right">Started</th>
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
                    className="border-b last:border-b-0"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <td className="py-3 px-4">
                      <Link href={`/users/${sess.user_id}`} className="font-medium hover:underline">
                        {sess.user_email || sess.user_name}
                      </Link>
                    </td>
                    <td
                      className="py-3 px-4 max-w-[200px] truncate text-xs"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {sess.deck_title || sess.deck_id || "—"}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium">
                      {formatDuration(sess.seconds_used)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-xs">
                      {sessCost > 0 ? formatMoney(sessCost) : "—"}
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
