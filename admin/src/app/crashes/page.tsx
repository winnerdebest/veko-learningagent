"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronDown, ChevronRight, RefreshCw, RotateCcw } from "lucide-react";
import { AdminShell, EmptyState, KpiCard, StatusPill } from "@/components/AdminShell";
import {
  AdminCrashesResponse,
  adminFetch,
  CrashReportItem,
  formatDateTime,
} from "@/lib/adminClient";

type FilterStatus = "open" | "resolved" | "all";

export default function CrashesPage() {
  const [filter, setFilter] = useState<FilterStatus>("open");
  const [data, setData] = useState<AdminCrashesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch<AdminCrashesResponse>(`crashes?status=${filter}&limit=80`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load crash reports.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleResolve = async (item: CrashReportItem) => {
    setUpdatingId(item.id);
    try {
      await adminFetch(`crashes/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ resolved: !item.resolved }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update crash status.");
    } finally {
      setUpdatingId(null);
    }
  };

  const items = data?.items || [];

  return (
    <AdminShell
      title="Crash Logs"
      subtitle="Unhandled mobile app errors captured automatically from iOS and Android."
      action={
        <>
          <div
            className="inline-flex rounded-xl p-1 border text-xs font-medium"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
          >
            {(["open", "resolved", "all"] as const).map((st) => (
              <button
                key={st}
                onClick={() => setFilter(st)}
                className="px-2.5 py-1 rounded-lg cursor-pointer capitalize transition-colors"
                style={{
                  backgroundColor: filter === st ? "var(--accent-soft)" : "transparent",
                  color: filter === st ? "var(--accent)" : "var(--ink-secondary)",
                }}
              >
                {st}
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
        <KpiCard
          label="Open Crashes"
          value={data ? data.open_count.toLocaleString() : "-"}
          sub="Needs investigation"
        />
        <KpiCard
          label="Total Logged"
          value={data ? data.total_count.toLocaleString() : "-"}
          sub="All-time captured mobile errors"
        />
      </div>

      {loading && !data ? (
        <div className="card p-8 text-center text-sm" style={{ color: "var(--ink-secondary)" }}>
          Loading crash reports...
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          text={
            filter === "open"
              ? "Zero open crashes right now. Nice work."
              : "No crash reports match this filter."
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const expanded = expandedId === item.id;
            return (
              <div key={item.id} className="card p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill
                        label={item.is_fatal ? "Fatal" : "Non-fatal"}
                        tone={item.is_fatal ? "danger" : "warning"}
                      />
                      <StatusPill
                        label={`${item.platform} ${item.os_version}`.trim()}
                        tone="neutral"
                      />
                      {item.app_version ? (
                        <span
                          className="text-xs font-mono"
                          style={{ color: "var(--ink-tertiary)" }}
                        >
                          v{item.app_version}
                        </span>
                      ) : null}
                      {item.screen ? (
                        <span
                          className="text-xs font-mono px-2 py-0.5 rounded-md"
                          style={{
                            backgroundColor: "var(--surface-subtle)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          {item.screen}
                        </span>
                      ) : null}
                      <span
                        className="text-xs tabular-nums"
                        style={{ color: "var(--ink-tertiary)" }}
                      >
                        {formatDateTime(item.created_at)}
                      </span>
                    </div>

                    <div className="mt-2.5 text-sm font-semibold break-words">
                      <span style={{ color: "var(--danger)" }}>{item.error_name}: </span>
                      <span>{item.message}</span>
                    </div>

                    <div
                      className="mt-2 flex flex-wrap items-center gap-3 text-xs"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {item.user_id ? (
                        <Link
                          href={`/users/${item.user_id}`}
                          className="font-medium underline underline-offset-4"
                          style={{ color: "var(--accent)" }}
                        >
                          {item.user_name || item.user_email || item.user_id}
                        </Link>
                      ) : (
                        <span>Unauthenticated / Pre-login</span>
                      )}
                      {item.user_id ? (
                        <StatusPill
                          label={item.user_tier}
                          tone={item.user_tier === "pro" ? "accent" : "neutral"}
                        />
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.stack ? (
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : item.id)}
                        className="card px-3 py-1.5 text-xs font-medium flex items-center gap-1 cursor-pointer"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {expanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        Stack
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={updatingId === item.id}
                      onClick={() => toggleResolve(item)}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      style={{
                        backgroundColor: item.resolved
                          ? "var(--surface-subtle)"
                          : "var(--accent-soft)",
                        color: item.resolved ? "var(--ink-secondary)" : "var(--accent)",
                      }}
                    >
                      {item.resolved ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reopen
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Resolve
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {expanded && item.stack ? (
                  <pre
                    className="mt-3 p-3.5 rounded-xl text-[11px] leading-relaxed overflow-x-auto font-mono"
                    style={{
                      backgroundColor: "var(--surface-subtle)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {item.stack}
                  </pre>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
