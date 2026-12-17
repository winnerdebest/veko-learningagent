"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { useAdmin } from "@/components/AdminProvider";
import {
  AdminShell,
  EmptyState,
  KpiCard,
  SkeletonTable,
  StatusPill,
} from "@/components/AdminShell";
import {
  AdminCrashesResponse,
  adminFetch,
  CrashReportItem,
  formatDateTime,
} from "@/lib/adminClient";

type FilterStatus = "open" | "resolved" | "all";

export default function CrashesPage() {
  const { maskEmail, maskName, openUserInspector, toast, refreshCrashBadge } = useAdmin();
  const [filter, setFilter] = useState<FilterStatus>("open");
  const [data, setData] = useState<AdminCrashesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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
      const nextResolved = !item.resolved;
      await adminFetch(`crashes/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ resolved: nextResolved }),
      });
      await load();
      refreshCrashBadge();
      toast(nextResolved ? "Crash marked as resolved" : "Crash reopened", "accent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update crash status.");
      toast("Failed to update crash status", "danger");
    } finally {
      setUpdatingId(null);
    }
  };

  const copyStack = async (item: CrashReportItem) => {
    const dump = `${item.error_name}: ${item.message}\nPlatform: ${item.platform} ${item.os_version} · v${item.app_version}\nScreen: ${item.screen}\n\n${item.stack || "(no stack trace)"}`;
    try {
      await navigator.clipboard.writeText(dump);
      setCopiedId(item.id);
      toast("Copied crash report & stack trace", "accent");
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      toast("Could not copy stack trace", "danger");
    }
  };

  const items = data?.items || [];

  return (
    <AdminShell
      title="Crash Logs"
      subtitle="Unhandled iOS & Android app errors captured automatically in production."
      action={
        <>
          <div
            className="inline-flex rounded-xl p-1 border text-xs font-medium"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
          >
            {(["open", "resolved", "all"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className="btn-press px-2.5 py-1 rounded-lg cursor-pointer capitalize"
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
        <KpiCard
          loading={loading && !data}
          highlight={Boolean(data && data.open_count === 0)}
          label="Open Crashes"
          value={data ? data.open_count.toLocaleString() : "-"}
          badge={data && data.open_count === 0 ? "Healthy" : data ? "Action needed" : undefined}
          badgeTone={data && data.open_count === 0 ? "accent" : "danger"}
          sub="Needs investigation"
        />
        <KpiCard
          loading={loading && !data}
          label="Total Logged"
          value={data ? data.total_count.toLocaleString() : "-"}
          sub="All-time captured mobile errors"
        />
      </div>

      {loading && !data ? (
        <SkeletonTable rows={4} />
      ) : items.length === 0 ? (
        <EmptyState
          text={
            filter === "open"
              ? "No open crashes right now. Your mobile app is running cleanly."
              : "No crash reports match this filter."
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const open = expandedId === item.id;
            return (
              <div key={item.id} className="card-interactive overflow-hidden">
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(open ? null : item.id)}
                    className="flex items-start gap-3 text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <span className="mt-0.5 shrink-0" style={{ color: "var(--ink-tertiary)" }}>
                      {open ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono-code font-semibold text-sm">
                          {item.error_name}
                        </span>
                        <StatusPill
                          label={item.is_fatal ? "Fatal" : "Non-fatal"}
                          tone={item.is_fatal ? "danger" : "warning"}
                        />
                        <StatusPill
                          label={`${item.platform} ${item.os_version}`.trim() || "unknown"}
                          tone="neutral"
                        />
                        {item.app_version ? (
                          <span
                            className="font-mono-code text-[11px]"
                            style={{ color: "var(--ink-tertiary)" }}
                          >
                            v{item.app_version}
                          </span>
                        ) : null}
                        {item.resolved ? <StatusPill label="Resolved" tone="accent" /> : null}
                      </div>
                      <div
                        className="text-sm mt-1 break-words"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {item.message}
                      </div>
                      <div
                        className="text-xs mt-1.5 flex items-center gap-2 flex-wrap"
                        style={{ color: "var(--ink-tertiary)" }}
                      >
                        {item.screen ? (
                          <span className="font-mono-code">{item.screen}</span>
                        ) : null}
                        <span>·</span>
                        <span>{formatDateTime(item.created_at)}</span>
                        {item.user_id ? (
                          <>
                            <span>·</span>
                            <span
                              role="link"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (item.user_id) openUserInspector(item.user_id);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && item.user_id) {
                                  e.stopPropagation();
                                  openUserInspector(item.user_id);
                                }
                              }}
                              className="underline cursor-pointer"
                              style={{ color: "var(--accent)" }}
                            >
                              {item.user_email
                                ? maskEmail(item.user_email)
                                : maskName(item.user_name, item.user_id.slice(0, 8))}
                            </span>
                          </>
                        ) : (
                          <>
                            <span>·</span>
                            <span>Anonymous</span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => copyStack(item)}
                      className="btn-press px-2.5 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1.5 cursor-pointer"
                      style={{
                        borderColor: "var(--border-strong)",
                        color: copiedId === item.id ? "var(--accent)" : "var(--ink-secondary)",
                      }}
                    >
                      {copiedId === item.id ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === item.id ? "Copied" : "Copy"}</span>
                    </button>

                    <button
                      type="button"
                      disabled={updatingId === item.id}
                      onClick={() => toggleResolve(item)}
                      className="btn-press px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      style={{
                        borderColor: item.resolved ? "var(--border-strong)" : "var(--accent)",
                        backgroundColor: item.resolved ? "transparent" : "var(--accent-soft)",
                        color: item.resolved ? "var(--ink-secondary)" : "var(--accent)",
                      }}
                    >
                      {item.resolved ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reopen</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Resolve</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {open ? (
                  <div
                    className="border-t px-4 py-3.5"
                    style={{
                      borderColor: "var(--border)",
                      backgroundColor: "var(--surface-subtle)",
                    }}
                  >
                    <div
                      className="text-[11px] font-semibold uppercase tracking-wider mb-1.5"
                      style={{ color: "var(--ink-tertiary)" }}
                    >
                      Stack Trace
                    </div>
                    <pre
                      className="text-xs font-mono-code whitespace-pre-wrap break-all overflow-x-auto leading-relaxed max-h-80"
                      style={{ color: "var(--ink)" }}
                    >
                      {item.stack || "(No stack trace attached)"}
                    </pre>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
