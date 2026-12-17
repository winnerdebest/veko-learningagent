"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, Plus, Save, Trash2 } from "lucide-react";
import { useAdmin } from "@/components/AdminProvider";
import { AdminShell, SkeletonTable } from "@/components/AdminShell";
import { adminFetch, AppConfigData } from "@/lib/adminClient";

const PRODUCT_IDS = ["veko_pro_weekly", "veko_pro_monthly", "veko_pro_yearly"] as const;

export default function ConfigPage() {
  const { toast } = useAdmin();
  const [cfg, setCfg] = useState<AppConfigData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch<{ config: AppConfigData }>("config");
      setCfg(res.config);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load config.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    if (!cfg) return;
    setSaving(true);
    setError(null);
    try {
      const res = await adminFetch<{ config: AppConfigData }>("config", {
        method: "PUT",
        body: JSON.stringify(cfg),
      });
      setCfg(res.config);
      toast("Live config saved · Mobile clients pick this up automatically", "accent");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Save failed.";
      setError(msg);
      toast(msg, "danger");
    } finally {
      setSaving(false);
    }
  };

  const updateBadge = (pid: string, label: string, style: "accent" | "subtle") => {
    if (!cfg) return;
    const next = { ...(cfg.plan_badges || {}) };
    if (!label.trim()) {
      delete next[pid];
    } else {
      next[pid] = { label, style };
    }
    setCfg({ ...cfg, plan_badges: next });
  };

  return (
    <AdminShell
      title="Live Config"
      subtitle="Update voice quotas, paywall copy, and plan badges over-the-air with zero app release."
      action={
        <button
          type="button"
          onClick={handleSave}
          disabled={saving || !cfg}
          className="btn-press px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          style={{ backgroundColor: "var(--accent)" }}
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? "Saving..." : "Save Live Changes"}</span>
        </button>
      }
    >
      {error ? (
        <div className="card p-4 mb-5 text-sm" style={{ color: "var(--danger)" }}>
          {error}
        </div>
      ) : null}

      {loading || !cfg ? (
        <SkeletonTable rows={6} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Editor Column */}
          <div className="lg:col-span-7 space-y-5">
            {/* Quotas */}
            <section className="card p-5 space-y-4">
              <div>
                <h2 className="font-display text-base font-bold tracking-tight">
                  Voice & Deck Quotas
                </h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--ink-tertiary)" }}>
                  Enforced server-side on every voice WebSocket and upload.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                    Free Voice Limit (minutes)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={Math.round((cfg.free_daily_voice_seconds || 0) / 60)}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        free_daily_voice_seconds: Math.max(0, parseInt(e.target.value, 10) || 0) * 60,
                      })
                    }
                    className="input-field w-full mt-1 px-3 py-2 text-sm font-mono-code tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                    Free Voice Reset Window (days)
                  </span>
                  <input
                    type="number"
                    min={1}
                    value={cfg.free_voice_window_days ?? 7}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        free_voice_window_days: Math.max(1, parseInt(e.target.value, 10) || 7),
                      })
                    }
                    className="input-field w-full mt-1 px-3 py-2 text-sm font-mono-code tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                    Free Max Decks (blank = unlimited)
                  </span>
                  <input
                    type="number"
                    min={0}
                    placeholder="Unlimited"
                    value={cfg.free_max_decks ?? ""}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        free_max_decks:
                          e.target.value === "" ? null : Math.max(0, parseInt(e.target.value, 10) || 0),
                      })
                    }
                    className="input-field w-full mt-1 px-3 py-2 text-sm font-mono-code tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                    Pro Weekly Voice Pool (hours)
                  </span>
                  <input
                    type="number"
                    min={1}
                    value={Math.round((cfg.pro_weekly_pool_seconds || 0) / 3600)}
                    onChange={(e) => {
                      const hrs = Math.max(1, parseInt(e.target.value, 10) || 1);
                      setCfg({
                        ...cfg,
                        pro_weekly_pool_seconds: hrs * 3600,
                        voice_limit_hours: hrs,
                      });
                    }}
                    className="input-field w-full mt-1 px-3 py-2 text-sm font-mono-code tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                    Pro Window Cap (minutes)
                  </span>
                  <input
                    type="number"
                    min={5}
                    value={Math.round((cfg.pro_window_seconds || 0) / 60)}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        pro_window_seconds: Math.max(5, parseInt(e.target.value, 10) || 5) * 60,
                      })
                    }
                    className="input-field w-full mt-1 px-3 py-2 text-sm font-mono-code tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                    Rolling Window Length (hours)
                  </span>
                  <input
                    type="number"
                    min={1}
                    value={cfg.pro_window_hours || 4}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        pro_window_hours: Math.max(1, parseInt(e.target.value, 10) || 1),
                      })
                    }
                    className="input-field w-full mt-1 px-3 py-2 text-sm font-mono-code tabular-nums"
                  />
                </label>
              </div>
            </section>

            {/* Paywall Copy */}
            <section className="card p-5 space-y-4">
              <h2 className="font-display text-base font-bold tracking-tight">
                Paywall Copy & Benefits
              </h2>

              <label className="block">
                <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                  Headline
                </span>
                <input
                  type="text"
                  value={cfg.paywall_headline}
                  onChange={(e) => setCfg({ ...cfg, paywall_headline: e.target.value })}
                  className="input-field w-full mt-1 px-3 py-2 text-sm"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                  Subheadline
                </span>
                <textarea
                  rows={2}
                  value={cfg.paywall_subhead}
                  onChange={(e) => setCfg({ ...cfg, paywall_subhead: e.target.value })}
                  className="input-field w-full mt-1 px-3 py-2 text-sm"
                />
              </label>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                    Benefits Checklist
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCfg({ ...cfg, paywall_benefits: [...(cfg.paywall_benefits || []), ""] })
                    }
                    className="btn-press text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Line</span>
                  </button>
                </div>
                <div className="space-y-2">
                  {(cfg.paywall_benefits || []).map((line, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={line}
                        onChange={(e) => {
                          const next = [...cfg.paywall_benefits];
                          next[i] = e.target.value;
                          setCfg({ ...cfg, paywall_benefits: next });
                        }}
                        className="input-field flex-1 px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        aria-label="Remove benefit"
                        onClick={() =>
                          setCfg({
                            ...cfg,
                            paywall_benefits: cfg.paywall_benefits.filter((_, idx) => idx !== i),
                          })
                        }
                        className="btn-press p-2 rounded-lg cursor-pointer"
                        style={{ color: "var(--ink-tertiary)" }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Plan Badges */}
            <section className="card p-5 space-y-4">
              <div>
                <h2 className="font-display text-base font-bold tracking-tight">Plan Badges</h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--ink-tertiary)" }}>
                  Leave blank to show automatic runtime “Save X%” comparison badges.
                </p>
              </div>
              <div className="space-y-3">
                {PRODUCT_IDS.map((pid) => {
                  const cur = cfg.plan_badges?.[pid];
                  return (
                    <div key={pid} className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <span
                        className="font-mono-code text-xs w-40 shrink-0"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {pid}
                      </span>
                      <input
                        type="text"
                        placeholder="e.g. Most popular"
                        value={cur?.label || ""}
                        onChange={(e) => updateBadge(pid, e.target.value, cur?.style || "accent")}
                        className="input-field flex-1 px-3 py-1.5 text-sm"
                      />
                      <select
                        value={cur?.style || "accent"}
                        onChange={(e) =>
                          updateBadge(pid, cur?.label || "", e.target.value as "accent" | "subtle")
                        }
                        className="input-field px-2.5 py-1.5 text-xs"
                      >
                        <option value="accent">Accent</option>
                        <option value="subtle">Subtle</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Persona Lines & Legal Links */}
            <section className="card p-5 space-y-4">
              <h2 className="font-display text-base font-bold tracking-tight">
                Persona Trial Lines & Legal URLs
              </h2>
              {(["chill", "savage", "brainrot"] as const).map((vibe) => (
                <label key={vibe} className="block">
                  <span className="text-xs font-medium capitalize" style={{ color: "var(--ink-secondary)" }}>
                    {vibe} trial-end line
                  </span>
                  <input
                    type="text"
                    value={cfg.persona_trial_lines?.[vibe] || ""}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        persona_trial_lines: {
                          ...(cfg.persona_trial_lines || {}),
                          [vibe]: e.target.value,
                        },
                      })
                    }
                    className="input-field w-full mt-1 px-3 py-2 text-sm"
                  />
                </label>
              ))}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <label className="block">
                  <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                    Terms URL
                  </span>
                  <input
                    type="url"
                    value={cfg.terms_url || ""}
                    onChange={(e) => setCfg({ ...cfg, terms_url: e.target.value })}
                    className="input-field w-full mt-1 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                    Privacy URL
                  </span>
                  <input
                    type="url"
                    value={cfg.privacy_url || ""}
                    onChange={(e) => setCfg({ ...cfg, privacy_url: e.target.value })}
                    className="input-field w-full mt-1 px-3 py-2 text-sm"
                  />
                </label>
              </div>
            </section>
          </div>

          {/* Live iPhone Paywall Preview Column */}
          <div className="lg:col-span-5 lg:sticky lg:top-20">
            <div className="card p-6">
              <div className="flex items-center justify-between mb-5">
                <span
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--ink-tertiary)" }}
                >
                  Live Paywall Preview
                </span>
                <span
                  className="font-mono-code text-[10px] px-2 py-0.5 rounded-full"
                  style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                >
                  Syncs OTA
                </span>
              </div>

              <div className="text-center mb-5">
                <img
                  src="/images/veko-mascot.png"
                  alt="Veko"
                  className="w-16 h-16 mx-auto mb-3 object-contain"
                />
                <h3 className="font-display text-xl font-bold tracking-tight leading-snug">
                  {cfg.paywall_headline || "Veko Pro"}
                </h3>
                {cfg.paywall_subhead ? (
                  <p className="text-xs mt-1.5 leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                    {cfg.paywall_subhead}
                  </p>
                ) : null}
              </div>

              {/* Real App Store Pricing Preview */}
              <div className="space-y-2 mb-5">
                {[
                  { id: "veko_pro_weekly", title: "Weekly", price: "$6.99", period: "/ week", auto: null },
                  { id: "veko_pro_monthly", title: "Monthly", price: "$14.99", period: "/ month", auto: "Save 51%" },
                  { id: "veko_pro_yearly", title: "Yearly", price: "$89.99", period: "/ year", auto: "Save 75%" },
                ].map((p) => {
                  const badge = cfg.plan_badges?.[p.id];
                  const badgeText = badge?.label || p.auto;
                  const badgeAccent = badge ? badge.style === "accent" : Boolean(p.auto);
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl px-3.5 py-2.5 border flex items-center justify-between"
                      style={{
                        borderColor: p.id === "veko_pro_yearly" ? "var(--accent)" : "var(--border)",
                        backgroundColor:
                          p.id === "veko_pro_yearly" ? "var(--accent-soft)" : "var(--surface-elevated)",
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{p.title}</span>
                        {badgeText ? (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                            style={{
                              backgroundColor: badgeAccent
                                ? "var(--accent-soft)"
                                : "var(--surface-subtle)",
                              color: badgeAccent ? "var(--accent)" : "var(--ink-secondary)",
                            }}
                          >
                            {badgeText}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-right tabular-nums">
                        <span className="text-sm font-bold">{p.price}</span>{" "}
                        <span className="text-[11px]" style={{ color: "var(--ink-tertiary)" }}>
                          {p.period}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Checklist Preview */}
              <div className="space-y-2 text-xs">
                {(cfg.paywall_benefits || []).filter(Boolean).map((b, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    <Check
                      className="w-3.5 h-3.5 mt-0.5 shrink-0"
                      style={{ color: "var(--accent)" }}
                    />
                    <span>{b}</span>
                  </div>
                ))}
              </div>

              <p
                className="text-[10.5px] leading-relaxed mt-5 pt-4 border-t"
                style={{ borderColor: "var(--border)", color: "var(--ink-tertiary)" }}
              >
                Live voice sessions are subject to fair-use limits. Manage or cancel anytime in iPhone Settings.
              </p>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
