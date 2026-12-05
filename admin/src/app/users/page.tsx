"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import { AdminShell, EmptyState, StatusPill } from "@/components/AdminShell";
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
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <AdminShell
      title="Users & Plans"
      subtitle={`${total.toLocaleString()} matching accounts`}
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
                onClick={() => setFilter(f.id)}
                className="px-3 py-2 rounded-xl text-xs font-medium cursor-pointer border transition-colors"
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
        <div className="card p-8 text-center text-sm" style={{ color: "var(--ink-secondary)" }}>
          Loading users...
        </div>
      ) : users.length === 0 ? (
        <EmptyState text="No users match this filter." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr
                className="border-b text-left text-xs"
                style={{ borderColor: "var(--border)", color: "var(--ink-tertiary)" }}
              >
                <th className="py-3 px-4 font-medium">Student</th>
                <th className="py-3 px-4 font-medium">Plan</th>
                <th className="py-3 px-4 font-medium">Product</th>
                <th className="py-3 px-4 font-medium text-right">Decks</th>
                <th className="py-3 px-4 font-medium text-right">Voice (7d)</th>
                <th className="py-3 px-4 font-medium text-right">Joined</th>
                <th className="py-3 px-4 w-8" />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const tone = u.billing_issue
                  ? "warning"
                  : u.tier === "pro"
                  ? "accent"
                  : "neutral";
                return (
                  <tr
                    key={u.id}
                    className="border-b last:border-b-0 transition-colors"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <td className="py-3 px-4">
                      <Link href={`/users/${u.id}`} className="block group">
                        <div className="font-medium group-hover:underline">{u.name}</div>
                        <div className="text-xs" style={{ color: "var(--ink-tertiary)" }}>
                          {u.email || (u.is_guest ? `Guest · ${u.id.slice(0, 8)}` : u.id)}
                        </div>
                      </Link>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <StatusPill
                          label={u.billing_issue ? "Billing Issue" : u.tier === "pro" ? u.status.replace("_", " ") : "Free"}
                          tone={tone}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs" style={{ color: "var(--ink-secondary)" }}>
                      {u.product_id || "—"}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">{u.deck_count}</td>
                    <td className="py-3 px-4 text-right tabular-nums">
                      {formatMinutesShort(u.voice_seconds_7d)}
                    </td>
                    <td
                      className="py-3 px-4 text-right text-xs tabular-nums"
                      style={{ color: "var(--ink-tertiary)" }}
                    >
                      {formatShortDate(u.created_at)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <Link
                        href={`/users/${u.id}`}
                        aria-label={`Inspect ${u.name}`}
                        className="inline-flex p-1.5 rounded-lg"
                        style={{ color: "var(--ink-tertiary)" }}
                      >
                        <ChevronRight className="w-4 h-4" />
                      </Link>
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
