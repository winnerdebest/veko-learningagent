"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, RefreshCw, RotateCcw, ShieldCheck, ShieldOff } from "lucide-react";
import { AdminShell, KpiCard, StatusPill } from "@/components/AdminShell";
import {
  adminFetch,
  AdminUserDetail,
  formatDateTime,
  formatDuration,
  formatMoney,
  formatShortDate,
} from "@/lib/adminClient";

export default function UserDetailPage() {
  const params = useParams<{ id: string }>();
  const userId = params?.id || "";

  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [grantDays, setGrantDays] = useState("30");

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch<AdminUserDetail>(`users/${userId}`);
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load user.");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleGrantPro = async () => {
    setBusy("grant");
    setError(null);
    try {
      const days = Math.max(0, parseInt(grantDays, 10) || 0);
      await adminFetch(`users/${userId}/subscription`, {
        method: "POST",
        body: JSON.stringify({
          action: "grant_pro",
          days,
          product_id: days === 0 ? "veko_pro_lifetime" : "veko_pro_admin",
          note: "Granted via Veko Admin",
        }),
      });
      await load();
      showToast(days === 0 ? "Granted lifetime Veko Pro." : `Granted ${days} days of Veko Pro.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Grant failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleRevoke = async () => {
    setBusy("revoke");
    setError(null);
    try {
      await adminFetch(`users/${userId}/subscription`, {
        method: "POST",
        body: JSON.stringify({ action: "revoke_free", note: "Revoked via Veko Admin" }),
      });
      await load();
      showToast("User reset back to Free tier.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Revoke failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleResetUsage = async (scope: "today" | "window" | "all_7d") => {
    setBusy(`reset_${scope}`);
    setError(null);
    try {
      const res = await adminFetch<{ deleted_sessions: number }>(`users/${userId}/reset-usage`, {
        method: "POST",
        body: JSON.stringify({ scope }),
      });
      await load();
      showToast(`Cleared ${res.deleted_sessions} usage session(s) (${scope}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleSyncRC = async () => {
    setBusy("sync");
    setError(null);
    try {
      await adminFetch(`users/${userId}/sync`, { method: "POST" });
      await load();
      showToast("Synced fresh entitlement from RevenueCat.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "RevenueCat sync failed.");
    } finally {
      setBusy(null);
    }
  };

  const user = detail?.user;
  const ent = detail?.entitlement;

  return (
    <AdminShell
      title={user?.name || "Student Profile"}
      subtitle={user ? `${user.email || "Guest account"} · ${user.id}` : "Loading account..."}
      action={
        <Link
          href="/users"
          className="card px-3 py-2 text-xs font-medium flex items-center gap-1.5"
          style={{ color: "var(--ink-secondary)" }}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Users
        </Link>
      }
    >
      {toast ? (
        <div
          className="card px-4 py-3 mb-5 text-sm font-medium"
          style={{
            backgroundColor: "var(--accent-soft)",
            color: "var(--accent)",
            borderColor: "var(--accent)",
          }}
        >
          {toast}
        </div>
      ) : null}

      {error ? (
        <div className="card p-4 mb-5 text-sm" style={{ color: "var(--danger)" }}>
          {error}
        </div>
      ) : null}

      {loading && !detail ? (
        <div className="card p-8 text-center text-sm" style={{ color: "var(--ink-secondary)" }}>
          Loading user details...
        </div>
      ) : detail && user && ent ? (
        <div className="space-y-6">
          {/* Status KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Entitlement"
              value={ent.entitled ? "Veko Pro" : "Free"}
              sub={`${ent.status} · ${detail.subscription?.provider || "none"}`}
            />
            <KpiCard
              label="Live Voice Status"
              value={ent.can_start_voice ? "Ready" : ent.block_reason || "Paused"}
              sub={`${Math.ceil((ent.remaining_seconds || 0) / 60)} min remaining`}
            />
            <KpiCard
              label="Saved Decks"
              value={String(detail.decks.length)}
              sub={`Vibe: ${user.default_vibe} · ${user.education_level || "No level"}`}
            />
            <KpiCard
              label="Renewal / Period End"
              value={formatShortDate(ent.current_period_end)}
              sub={`Joined ${formatShortDate(user.created_at)}`}
            />
          </div>

          {/* Support & Override Actions */}
          <div className="card p-5">
            <h2 className="text-sm font-semibold mb-1">Subscription & Support Controls</h2>
            <p className="text-xs mb-4" style={{ color: "var(--ink-tertiary)" }}>
              Manual overrides take effect immediately on the student’s next API or voice call.
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <select
                  value={grantDays}
                  onChange={(e) => setGrantDays(e.target.value)}
                  className="input-field px-3 py-2 text-xs font-medium"
                  aria-label="Grant duration"
                >
                  <option value="7">7 days</option>
                  <option value="30">30 days</option>
                  <option value="365">1 year</option>
                  <option value="0">Lifetime</option>
                </select>
                <button
                  onClick={handleGrantPro}
                  disabled={busy !== null}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: "var(--accent)" }}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {busy === "grant" ? "Granting..." : "Grant Pro"}
                </button>
              </div>

              <button
                onClick={handleRevoke}
                disabled={busy !== null}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer border disabled:opacity-60"
                style={{
                  borderColor: "var(--border-strong)",
                  color: "var(--danger)",
                }}
              >
                <ShieldOff className="w-3.5 h-3.5" />
                Revoke to Free
              </button>

              <button
                onClick={() => handleResetUsage("today")}
                disabled={busy !== null}
                className="px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer border disabled:opacity-60"
                style={{ borderColor: "var(--border-strong)", color: "var(--ink)" }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Today’s Mins
              </button>

              <button
                onClick={() => handleResetUsage("window")}
                disabled={busy !== null}
                className="px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer border disabled:opacity-60"
                style={{ borderColor: "var(--border-strong)", color: "var(--ink)" }}
              >
                Reset Cooldown
              </button>

              <button
                onClick={handleSyncRC}
                disabled={busy !== null}
                className="px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer border disabled:opacity-60"
                style={{ borderColor: "var(--border-strong)", color: "var(--ink)" }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy === "sync" ? "animate-spin" : ""}`} />
                Sync RevenueCat
              </button>
            </div>
          </div>

          {/* Voice Sessions */}
          <div className="card overflow-x-auto">
            <div className="px-5 py-4 border-b" style={{ borderColor: "var(--border)" }}>
              <h2 className="text-sm font-semibold">Recent Voice Sessions</h2>
            </div>
            {detail.voice_sessions.length === 0 ? (
              <div className="p-6 text-sm" style={{ color: "var(--ink-secondary)" }}>
                No voice sessions recorded yet.
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr
                    className="border-b text-left text-xs"
                    style={{ borderColor: "var(--border)", color: "var(--ink-tertiary)" }}
                  >
                    <th className="py-2.5 px-4 font-medium">Started</th>
                    <th className="py-2.5 px-4 font-medium text-right">Duration</th>
                    <th className="py-2.5 px-4 font-medium text-right">Prompt Tok</th>
                    <th className="py-2.5 px-4 font-medium text-right">Output Tok</th>
                    <th className="py-2.5 px-4 font-medium text-right">End Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.voice_sessions.map((s) => (
                    <tr
                      key={s.id}
                      className="border-b last:border-b-0"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <td className="py-2.5 px-4 text-xs tabular-nums">
                        {formatDateTime(s.started_at)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-medium">
                        {formatDuration(s.seconds_used)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-xs">
                        {s.prompt_tokens.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-xs">
                        {(s.response_tokens + s.thoughts_tokens).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <StatusPill label={s.end_reason || "active"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* 2-Column: Decks & Billing History */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card overflow-hidden">
              <div className="px-5 py-4 border-b" style={{ borderColor: "var(--border)" }}>
                <h2 className="text-sm font-semibold">Saved Decks ({detail.decks.length})</h2>
              </div>
              {detail.decks.length === 0 ? (
                <div className="p-6 text-sm" style={{ color: "var(--ink-secondary)" }}>
                  No uploaded decks yet.
                </div>
              ) : (
                <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                  {detail.decks.map((d) => (
                    <div key={d.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{d.title}</div>
                        <div className="text-xs" style={{ color: "var(--ink-tertiary)" }}>
                          {d.source_pages} pages · {d.extraction_mode}
                        </div>
                      </div>
                      <span
                        className="text-xs tabular-nums shrink-0"
                        style={{ color: "var(--ink-tertiary)" }}
                      >
                        {formatShortDate(d.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card overflow-hidden">
              <div className="px-5 py-4 border-b" style={{ borderColor: "var(--border)" }}>
                <h2 className="text-sm font-semibold">Subscription History</h2>
              </div>
              {detail.subscription_events.length === 0 ? (
                <div className="p-6 text-sm" style={{ color: "var(--ink-secondary)" }}>
                  No billing events yet.
                </div>
              ) : (
                <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                  {detail.subscription_events.map((e) => (
                    <div key={e.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold">
                          {e.event_type.replaceAll("_", " ")}
                        </div>
                        <div className="text-xs" style={{ color: "var(--ink-tertiary)" }}>
                          {e.product_id || "—"} · {e.store}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-semibold tabular-nums">
                          {e.price_usd > 0 ? formatMoney(e.price_usd) : "—"}
                        </div>
                        <div className="text-[11px] tabular-nums" style={{ color: "var(--ink-tertiary)" }}>
                          {formatDateTime(e.created_at)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
