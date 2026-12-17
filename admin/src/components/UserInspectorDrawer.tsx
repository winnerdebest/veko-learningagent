"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  ExternalLink,
  Mic,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Trash2,
  X,
} from "lucide-react";
import { useAdmin } from "@/components/AdminProvider";
import { CopyChip, StatusPill } from "@/components/AdminShell";
import {
  adminFetch,
  AdminUserDetail,
  formatDateTime,
  formatDuration,
  formatShortDate,
} from "@/lib/adminClient";

export function UserInspectorDrawer() {
  const {
    inspectedUserId,
    closeUserInspector,
    maskEmail,
    maskName,
    maskId,
    toast,
    bumpDataVersion,
  } = useAdmin();

  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [grantDays, setGrantDays] = useState("30");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async (uid: string) => {
    setLoading(true);
    try {
      const res = await adminFetch<AdminUserDetail>(`users/${uid}`);
      setDetail(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not load student.", "danger");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    setConfirmDelete(false);
    if (!inspectedUserId) {
      setDetail(null);
      return;
    }
    load(inspectedUserId);
  }, [inspectedUserId, load]);

  if (!inspectedUserId) return null;

  const user = detail?.user;
  const ent = detail?.entitlement;

  const runAction = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    try {
      const msg = await fn();
      await load(inspectedUserId);
      bumpDataVersion();
      toast(msg, "accent");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Action failed.", "danger");
    } finally {
      setBusy(null);
    }
  };

  const remainingMins = Math.ceil((ent?.remaining_seconds || 0) / 60);
  const quotaCapMins = ent?.entitled ? 180 : 5;
  const quotaPct = Math.min(100, Math.round((remainingMins / Math.max(1, quotaCapMins)) * 100));

  const initials = (user?.name || "S")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.48)", backdropFilter: "blur(3px)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeUserInspector();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Student Inspector"
        className="drawer-panel w-full max-w-md h-full border-l flex flex-col overflow-hidden"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border-strong)",
          boxShadow: "var(--shadow-popover)",
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0"
              style={{
                backgroundColor: ent?.entitled ? "var(--accent-soft)" : "var(--surface-subtle)",
                color: ent?.entitled ? "var(--accent)" : "var(--ink-secondary)",
              }}
            >
              {initials || "S"}
            </div>
            <div className="min-w-0">
              <div className="font-display text-base font-bold truncate">
                {loading && !user ? "Loading student..." : maskName(user?.name)}
              </div>
              <div className="text-xs truncate" style={{ color: "var(--ink-secondary)" }}>
                {user ? maskEmail(user.email) : ""}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              href={`/users/${inspectedUserId}`}
              onClick={closeUserInspector}
              className="btn-press px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1"
              style={{ borderColor: "var(--border-strong)", color: "var(--ink-secondary)" }}
            >
              <span>Full Page</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
            <button
              type="button"
              onClick={closeUserInspector}
              aria-label="Close inspector"
              className="btn-press p-1.5 rounded-lg cursor-pointer"
              style={{ color: "var(--ink-tertiary)" }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading && !detail ? (
            <div className="space-y-4">
              <div className="skeleton h-20 w-full rounded-xl" />
              <div className="skeleton h-28 w-full rounded-xl" />
              <div className="skeleton h-36 w-full rounded-xl" />
            </div>
          ) : detail && user && ent ? (
            <>
              {/* Identity + Plan Summary */}
              <div
                className="p-4 rounded-xl border space-y-3"
                style={{ backgroundColor: "var(--surface-elevated)", borderColor: "var(--border)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StatusPill
                      label={ent.entitled ? "Veko Pro" : "Free"}
                      tone={ent.entitled ? "accent" : "neutral"}
                    />
                    {ent.billing_issue ? (
                      <StatusPill label="Billing issue" tone="warning" />
                    ) : null}
                  </div>
                  <CopyChip value={user.id} display={maskId(user.id)} />
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                  <div>
                    <div style={{ color: "var(--ink-tertiary)" }}>Tutor Style</div>
                    <div className="font-semibold capitalize mt-0.5">{user.default_vibe || "chill"}</div>
                  </div>
                  <div>
                    <div style={{ color: "var(--ink-tertiary)" }}>Subject</div>
                    <div className="font-semibold truncate mt-0.5">{user.department || "General"}</div>
                  </div>
                  <div>
                    <div style={{ color: "var(--ink-tertiary)" }}>Joined</div>
                    <div className="font-medium tabular-nums mt-0.5">{formatShortDate(user.created_at)}</div>
                  </div>
                  <div>
                    <div style={{ color: "var(--ink-tertiary)" }}>Renews / Ends</div>
                    <div className="font-medium tabular-nums mt-0.5">
                      {formatShortDate(ent.current_period_end)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Voice Quota Progress */}
              <div
                className="p-4 rounded-xl border"
                style={{ backgroundColor: "var(--surface-elevated)", borderColor: "var(--border)" }}
              >
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                    Voice Allowance Remaining
                  </span>
                  <span className="font-mono-code font-semibold tabular-nums">
                    {remainingMins} min
                  </span>
                </div>
                <div
                  className="h-2 rounded-full overflow-hidden"
                  style={{ backgroundColor: "var(--surface-subtle)" }}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(4, quotaPct)}%`,
                      backgroundColor: ent.can_start_voice ? "var(--accent)" : "var(--warning)",
                      transition: "width 240ms var(--ease-out)",
                    }}
                  />
                </div>
                <div className="flex justify-between text-[11px] mt-1.5" style={{ color: "var(--ink-tertiary)" }}>
                  <span>{ent.can_start_voice ? "Ready to talk" : ent.block_reason || "Paused"}</span>
                  <span>{detail.voice_sessions.length} recent sessions</span>
                </div>
              </div>

              {/* Instant Actions */}
              <div className="space-y-2.5">
                <div
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--ink-tertiary)" }}
                >
                  Quick Controls
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={grantDays}
                    onChange={(e) => setGrantDays(e.target.value)}
                    className="input-field px-2.5 py-2 text-xs font-medium"
                    aria-label="Grant Pro duration"
                  >
                    <option value="7">7 days</option>
                    <option value="30">30 days</option>
                    <option value="365">1 year</option>
                    <option value="0">Lifetime</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      runAction("grant", async () => {
                        const days = Math.max(0, parseInt(grantDays, 10) || 0);
                        await adminFetch(`users/${inspectedUserId}/subscription`, {
                          method: "POST",
                          body: JSON.stringify({
                            action: "grant_pro",
                            days,
                            product_id: days === 0 ? "veko_pro_lifetime" : "veko_pro_admin",
                            note: "Granted via Inspector Drawer",
                          }),
                        });
                        return days === 0 ? "Granted Lifetime Veko Pro" : `Granted ${days}d Veko Pro`;
                      })
                    }
                    className="btn-press flex-1 px-3 py-2 rounded-xl text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {busy === "grant" ? "Granting..." : "Grant Pro"}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      runAction("revoke", async () => {
                        await adminFetch(`users/${inspectedUserId}/subscription`, {
                          method: "POST",
                          body: JSON.stringify({ action: "revoke_free", note: "Revoked via Drawer" }),
                        });
                        return "Reset user to Free tier";
                      })
                    }
                    className="btn-press px-2.5 py-2 rounded-xl text-xs font-medium border flex items-center justify-center gap-1 cursor-pointer disabled:opacity-55"
                    style={{ borderColor: "var(--border-strong)", color: "var(--danger)" }}
                  >
                    <ShieldOff className="w-3.5 h-3.5" />
                    Revoke
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      runAction("reset", async () => {
                        const r = await adminFetch<{ deleted_sessions: number }>(
                          `users/${inspectedUserId}/reset-usage`,
                          { method: "POST", body: JSON.stringify({ scope: "all_7d" }) }
                        );
                        return `Cleared ${r.deleted_sessions} usage session(s)`;
                      })
                    }
                    className="btn-press px-2.5 py-2 rounded-xl text-xs font-medium border flex items-center justify-center gap-1 cursor-pointer disabled:opacity-55"
                    style={{ borderColor: "var(--border-strong)", color: "var(--ink)" }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset 7d
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      runAction("sync", async () => {
                        await adminFetch(`users/${inspectedUserId}/sync`, { method: "POST" });
                        return "Synced entitlement from RevenueCat";
                      })
                    }
                    className="btn-press px-2.5 py-2 rounded-xl text-xs font-medium border flex items-center justify-center gap-1 cursor-pointer disabled:opacity-55"
                    style={{ borderColor: "var(--border-strong)", color: "var(--ink)" }}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busy === "sync" ? "animate-spin" : ""}`} />
                    Sync RC
                  </button>
                </div>
              </div>

              {/* Decks List */}
              <div>
                <div
                  className="text-[11px] font-semibold uppercase tracking-wider mb-2 flex items-center gap-1.5"
                  style={{ color: "var(--ink-tertiary)" }}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Study Decks ({detail.decks.length})
                </div>
                {detail.decks.length === 0 ? (
                  <div
                    className="text-xs px-3.5 py-4 rounded-xl border text-center"
                    style={{ borderColor: "var(--border)", color: "var(--ink-tertiary)" }}
                  >
                    No decks uploaded yet.
                  </div>
                ) : (
                  <div
                    className="rounded-xl border divide-y overflow-hidden"
                    style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-elevated)" }}
                  >
                    {detail.decks.slice(0, 6).map((d) => (
                      <div key={d.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{d.title}</div>
                          <div className="text-[11px]" style={{ color: "var(--ink-tertiary)" }}>
                            {d.source_pages}p · {d.extraction_mode}
                          </div>
                        </div>
                        <span className="text-[11px] tabular-nums shrink-0" style={{ color: "var(--ink-tertiary)" }}>
                          {formatShortDate(d.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Voice Sessions */}
              {detail.voice_sessions.length > 0 ? (
                <div>
                  <div
                    className="text-[11px] font-semibold uppercase tracking-wider mb-2"
                    style={{ color: "var(--ink-tertiary)" }}
                  >
                    Recent Voice Sessions
                  </div>
                  <div
                    className="rounded-xl border divide-y overflow-hidden"
                    style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-elevated)" }}
                  >
                    {detail.voice_sessions.slice(0, 5).map((s) => (
                      <div key={s.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <span className="tabular-nums" style={{ color: "var(--ink-secondary)" }}>
                          {formatDateTime(s.started_at)}
                        </span>
                        <div className="flex items-center gap-2">
                          <StatusPill label={s.end_reason || "active"} />
                          <span className="font-mono-code font-semibold tabular-nums">
                            {formatDuration(s.seconds_used)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Danger Zone: Permanent User Deletion */}
              <div
                className="p-4 rounded-xl border space-y-3"
                style={{
                  borderColor: confirmDelete ? "var(--danger)" : "var(--border)",
                  backgroundColor: confirmDelete ? "var(--danger-soft)" : "var(--surface-elevated)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: "var(--danger)" }}>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Account &amp; Data</span>
                    </div>
                    <div className="text-[11px] mt-0.5" style={{ color: "var(--ink-secondary)" }}>
                      Permanently wipes profile, decks, R2 files, sessions, and logs.
                    </div>
                  </div>
                </div>

                {user.email?.toLowerCase() === "review@veko.app" ? (
                  <div
                    className="text-[11px] font-medium flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg"
                    style={{ backgroundColor: "var(--warning-soft)", color: "var(--warning)" }}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Apple App Review demo account — keep until review finishes.</span>
                  </div>
                ) : null}

                {!confirmDelete ? (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => setConfirmDelete(true)}
                    className="btn-press w-full py-2 px-3 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50"
                    style={{
                      borderColor: "var(--danger)",
                      color: "var(--danger)",
                    }}
                  >
                    Delete User Permanently...
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => setConfirmDelete(false)}
                      className="btn-press flex-1 py-2 px-3 rounded-xl text-xs font-medium border cursor-pointer"
                      style={{
                        borderColor: "var(--border-strong)",
                        backgroundColor: "var(--surface)",
                        color: "var(--ink)",
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={async () => {
                        setBusy("delete");
                        try {
                          await adminFetch(`users/${inspectedUserId}`, { method: "DELETE" });
                          bumpDataVersion();
                          closeUserInspector();
                          toast("Student account and all data permanently deleted", "accent");
                        } catch (err) {
                          toast(err instanceof Error ? err.message : "Delete failed", "danger");
                        } finally {
                          setBusy(null);
                        }
                      }}
                      className="btn-press flex-1 py-2 px-3 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-55"
                      style={{ backgroundColor: "var(--danger)" }}
                    >
                      {busy === "delete" ? "Deleting..." : "Confirm Delete"}
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
