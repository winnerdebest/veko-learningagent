"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ChevronRight, RefreshCw, Search } from "lucide-react";
import { useAdmin } from "@/components/AdminProvider";
import { AdminShell, EmptyState, SkeletonTable, StatusPill } from "@/components/AdminShell";
import {
  adminFetch,
  AdminUserSummary,
  formatMinutesShort,
  formatShortDate,
} from "@/lib/adminClient";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "pro", label: "Pro" },
  { id: "free", label: "Free" },
  { id: "trialing", label: "Trialing" },
  { id: "billing_issue", label: "Billing Issue" },
] as const;

export default function UsersPage() {
  const { maskEmail, maskName, openUserInspector, dataVersion } = useAdmin();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ filter, limit: "100" });
      if (q.trim()) params.set("q", q.trim());
      const res = await adminFetch<{ total: number; users: AdminUserSummary[] }>(
        `users?${params.toString()}`
      );
      setUsers(res.users);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, [filter, q]);

  useEffect(() => {
    const t = setTimeout(load, 160);
    return () => clearTimeout(t);
  }, [load, dataVersion]);

  return (
    <AdminShell
      title="Users & Plans"
      subtitle={`${total.toLocaleString()} matching accounts · Click any row to inspect or override`}
      action={
        <button
          type="button"
          onClick={load}
          className="btn-press card px-3 py-2 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          style={{ color: "var(--ink-secondary)" }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      }
    >
      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
            style={{ color: "var(--ink-tertiary)" }}
          />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, email, or user ID..."
            className="input-field w-full pl-10 pr-4 py-2 text-sm"
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className="btn-press px-3 py-2 rounded-xl text-xs font-medium cursor-pointer border"
                style={{
                  backgroundColor: active ? "var(--accent-soft)" : "var(--surface)",
                  borderColor: active ? "var(--accent)" : "var(--border)",
                  color: active ? "var(--accent)" : "var(--ink-secondary)",
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {error ? (
        <div className="card p-4 mb-5 text-sm" style={{ color: "var(--danger)" }}>
          {error}
        </div>
      ) : null}

      {loading && users.length === 0 ? (
        <SkeletonTable rows={6} />
      ) : users.length === 0 ? (
        <EmptyState text="No students match this filter." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr
                className="border-b text-left text-[11px] uppercase tracking-wider"
                style={{ borderColor: "var(--border)", color: "var(--ink-tertiary)" }}
              >
                <th className="py-3 px-4 font-semibold">Student</th>
                <th className="py-3 px-4 font-semibold">Plan</th>
                <th className="py-3 px-4 font-semibold">Product</th>
                <th className="py-3 px-4 font-semibold text-right">Decks</th>
                <th className="py-3 px-4 font-semibold text-right">Voice (7d)</th>
                <th className="py-3 px-4 font-semibold text-right">Joined</th>
                <th className="py-3 px-4 w-8" />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const initials = (u.name || "S")
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase() || "")
                  .join("");

                return (
                  <tr
                    key={u.id}
                    onClick={() => openUserInspector(u.id)}
                    className="table-row-hover border-b last:border-b-0 cursor-pointer group"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0"
                          style={{
                            backgroundColor:
                              u.tier === "pro" ? "var(--accent-soft)" : "var(--surface-subtle)",
                            color: u.tier === "pro" ? "var(--accent)" : "var(--ink-secondary)",
                          }}
                        >
                          {initials || "S"}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{maskName(u.name)}</div>
                          <div className="text-xs truncate" style={{ color: "var(--ink-tertiary)" }}>
                            {maskEmail(u.email, u.is_guest ? "Guest account" : "No email")}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <StatusPill
                          label={u.tier === "pro" ? "Pro" : "Free"}
                          tone={u.tier === "pro" ? "accent" : "neutral"}
                        />
                        {u.billing_issue ? <StatusPill label="Billing" tone="warning" /> : null}
                      </div>
                    </td>
                    <td
                      className="py-3 px-4 font-mono-code text-xs"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {u.product_id || "-"}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium">
                      {u.deck_count}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-xs font-medium">
                      {u.voice_seconds_7d > 0 ? formatMinutesShort(u.voice_seconds_7d) : "-"}
                    </td>
                    <td
                      className="py-3 px-4 text-right text-xs tabular-nums"
                      style={{ color: "var(--ink-tertiary)" }}
                    >
                      {formatShortDate(u.created_at)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <ChevronRight
                        className="w-4 h-4 inline-block opacity-45 group-hover:opacity-100 transition-opacity"
                        style={{ color: "var(--ink-secondary)" }}
                      />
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
