"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, RefreshCw, RotateCcw, ShieldCheck, ShieldOff, Trash2 } from "lucide-react";
import { useAdmin } from "@/components/AdminProvider";
import {
  AdminShell,
  CopyChip,
  KpiCard,
  SkeletonTable,
  StatusPill,
} from "@/components/AdminShell";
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
  const router = useRouter();
  const userId = params?.id || "";
  const { maskEmail, maskName, maskId, toast, bumpDataVersion } = useAdmin();

  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [grantDays, setGrantDays] = useState("30");
  const [confirmDelete, setConfirmDelete] = useState(false);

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
      toast(days === 0 ? "Granted lifetime Veko Pro" : `Granted ${days} days of Veko Pro`, "accent");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Grant failed.";
      setError(msg);
      toast(msg, "danger");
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
      toast("User reset back to Free tier", "accent");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Revoke failed.";
      setError(msg);
      toast(msg, "danger");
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
      toast(`Cleared ${res.deleted_sessions} usage session(s) (${scope})`, "accent");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Reset failed.";
      setError(msg);
      toast(msg, "danger");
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
      toast("Synced fresh entitlement from RevenueCat", "accent");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "RevenueCat sync failed.";
      setError(msg);
      toast(msg, "danger");
    } finally {
      setBusy(null);
    }
  };

  const user = detail?.user;
  const ent = detail?.entitlement;

  return (
    <AdminShell
      title={user ? maskName(user.name) : "Student Profile"}
      subtitle={user ? maskEmail(user.email) : "Loading account..."}
      action={
        <div className="flex items-center gap-2">
          {user ? <CopyChip value={user.id} display={maskId(user.id)} /> : null}
          <Link
            href="/users"
            className="btn-press card px-3 py-2 text-xs font-medium flex items-center gap-1.5"
            style={{ color: "var(--ink-secondary)" }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Users</span>
          </Link>
        </div>
      }
    >
      {error ? (
        <div className="card p-4 mb-5 text-sm" style={{ color: "var(--danger)" }}>
          {error}
        </div>
      ) : null}

      {loading && !detail ? (
        <SkeletonTable rows={6} />
      ) : detail && user && ent ? (
        <div className="space-y-6">
          {/* Status KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              highlight={ent.entitled}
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
              sub={`Vibe: ${user.default_vibe} · ${user.department || "General"}`}
            />
            <KpiCard
              label="Renewal / Period End"
              value={formatShortDate(ent.current_period_end)}
              sub={`Joined ${formatShortDate(user.created_at)}`}
            />
          </div>

          {/* Support & Override Actions */}
          <div className="card p-5">
            <h2 className="font-display text-base font-bold tracking-tight mb-1">
              Subscription & Support Controls
            </h2>
            <p className="text-xs mb-4" style={{ color: "var(--ink-tertiary)" }}>
              Manual overrides take effect immediately on the student&apos;s next API or voice call.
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
                  type="button"
                  onClick={handleGrantPro}
                  disabled={busy !== null}
                  className="btn-press px-3.5 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: "var(--accent)" }}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{busy === "grant" ? "Granting..." : "Grant Pro"}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleRevoke}
                disabled={busy !== null}
                className="btn-press px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer border disabled:opacity-60"
                style={{
                  borderColor: "var(--border-strong)",
                  color: "var(--danger)",
                }}
              >
                <ShieldOff className="w-3.5 h-3.5" />
                <span>Revoke to Free</span>
              </button>

              <button
                type="button"
                onClick={() => handleResetUsage("today")}
                disabled={busy !== null}
                className="btn-press px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer border disabled:opacity-60"
                style={{ borderColor: "var(--border-strong)", color: "var(--ink)" }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Today&apos;s Mins</span>
              </button>

              <button
                type="button"
                onClick={() => handleResetUsage("window")}
                disabled={busy !== null}
                className="btn-press px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer border disabled:opacity-60"
                style={{ borderColor: "var(--border-strong)", color: "var(--ink)" }}
              >
                <span>Reset Cooldown</span>
              </button>

              <button
                type="button"
                onClick={handleSyncRC}
                disabled={busy !== null}
                className="btn-press px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 cursor-pointer border disabled:opacity-60"
                style={{ borderColor: "var(--border-strong)", color: "var(--ink)" }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy === "sync" ? "animate-spin" : ""}`} />
                <span>Sync RevenueCat</span>
              </button>

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy !== null}
                  className="btn-press px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer border disabled:opacity-60 ml-auto"
                  style={{ borderColor: "var(--danger)", color: "var(--danger)" }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete User</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => setConfirmDelete(false)}
                    className="btn-press px-3 py-2 rounded-xl text-xs font-medium border cursor-pointer"
                    style={{ borderColor: "var(--border-strong)", color: "var(--ink-secondary)" }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={async () => {
                      setBusy("delete");
                      setError(null);
                      try {
                        await adminFetch(`users/${userId}`, { method: "DELETE" });
                        bumpDataVersion();
                        toast("Student account and all data permanently deleted", "accent");
                        router.replace("/users");
                      } catch (err) {
                        const msg = err instanceof Error ? err.message : "Delete failed.";
                        setError(msg);
                        toast(msg, "danger");
                      } finally {
                        setBusy(null);
                      }
                    }}
                    className="btn-press px-3.5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                    style={{ backgroundColor: "var(--danger)" }}
                  >
                    {busy === "delete" ? "Deleting..." : "Confirm Permanent Delete"}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Voice Sessions */}
          <div className="card overflow-x-auto">
            <div className="px-5 py-4 border-b" style={{ borderColor: "var(--border)" }}>
              <h2 className="font-display text-base font-bold tracking-tight">
                Recent Voice Sessions
              </h2>
            </div>
            {detail.voice_sessions.length === 0 ? (
              <div className="p-6 text-sm" style={{ color: "var(--ink-secondary)" }}>
                No voice sessions recorded yet.
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr
                    className="border-b text-left text-[11px] uppercase tracking-wider"
                    style={{ borderColor: "var(--border)", color: "var(--ink-tertiary)" }}
                  >
                    <th className="py-2.5 px-4 font-semibold">Started</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Duration</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Prompt Tok</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Output Tok</th>
                    <th className="py-2.5 px-4 font-semibold text-right">End Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.voice_sessions.map((s) => (
                    <tr
                      key={s.id}
                      className="table-row-hover border-b last:border-b-0"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <td className="py-2.5 px-4 text-xs tabular-nums">
                        {formatDateTime(s.started_at)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-code text-xs tabular-nums font-semibold">
                        {formatDuration(s.seconds_used)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-code tabular-nums text-xs">
                        {s.prompt_tokens.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-code tabular-nums text-xs">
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
                <h2 className="font-display text-base font-bold tracking-tight">
                  Saved Decks ({detail.decks.length})
                </h2>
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
                <h2 className="font-display text-base font-bold tracking-tight">
                  Subscription History
                </h2>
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
                        <div
                          className="font-mono-code text-xs"
                          style={{ color: "var(--ink-tertiary)" }}
                        >
                          {e.product_id || "-"} · {e.store}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-semibold tabular-nums">
                          {e.price_usd > 0 ? formatMoney(e.price_usd) : "-"}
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
