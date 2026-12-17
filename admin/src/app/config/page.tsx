"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, Plus, Save, Trash2 } from "lucide-react";
import { AdminShell } from "@/components/AdminShell";
import { adminFetch, AppConfigData } from "@/lib/adminClient";

const PRODUCT_IDS = ["veko_pro_weekly", "veko_pro_monthly", "veko_pro_yearly"] as const;

export default function ConfigPage() {
  const [cfg, setCfg] = useState<AppConfigData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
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
    setSavedMsg(null);
    try {
      const res = await adminFetch<{ config: AppConfigData }>("config", {
        method: "PUT",
        body: JSON.stringify(cfg),
      });
      setCfg(res.config);
      setSavedMsg("Saved live — mobile clients pick this up automatically.");
      setTimeout(() => setSavedMsg(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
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
      title="Live App Config"
      subtitle="Edit voice quotas, paywall copy, and plan badges without shipping an app update."
      action={
        <button
          onClick={handleSave}
          disabled={saving || !cfg}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          style={{ backgroundColor: "var(--accent)" }}
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? "Saving..." : "Save Changes"}
        </button>
      }
    >
      {savedMsg ? (
        <div
          className="card px-4 py-3 mb-5 text-sm font-medium"
          style={{
            backgroundColor: "var(--accent-soft)",
            color: "var(--accent)",
            borderColor: "var(--accent)",
          }}
        >
          {savedMsg}
        </div>
      ) : null}

      {error ? (
        <div className="card p-4 mb-5 text-sm" style={{ color: "var(--danger)" }}>
          {error}
        </div>
      ) : null}

      {loading || !cfg ? (
        <div className="card p-8 text-center text-sm" style={{ color: "var(--ink-secondary)" }}>
          Loading live config...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Editor Column */}
          <div className="lg:col-span-7 space-y-6">
            {/* Quotas */}
            <section className="card p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold">Voice & Deck Quotas</h2>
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
                    className="input-field w-full mt-1 px-3 py-2 text-sm tabular-nums"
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
                    className="input-field w-full mt-1 px-3 py-2 text-sm tabular-nums"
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
                    className="input-field w-full mt-1 px-3 py-2 text-sm tabular-nums"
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
                    className="input-field w-full mt-1 px-3 py-2 text-sm tabular-nums"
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
                    className="input-field w-full mt-1 px-3 py-2 text-sm tabular-nums"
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
                    className="input-field w-full mt-1 px-3 py-2 text-sm tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                    Allowance Period Label
                  </span>
                  <input
                    type="text"
                    value={cfg.voice_limit_period || "week"}
                    onChange={(e) => setCfg({ ...cfg, voice_limit_period: e.target.value })}
                    className="input-field w-full mt-1 px-3 py-2 text-sm"
                  />
                </label>
              </div>
            </section>

            {/* Paywall Copy */}
            <section className="card p-5 space-y-4">
              <h2 className="text-sm font-semibold">Paywall Copy & Benefits</h2>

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
                    className="text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Line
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
                        className="p-2 rounded-lg cursor-pointer"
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
                <h2 className="text-sm font-semibold">Plan Badges</h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--ink-tertiary)" }}>
                  Leave blank to fall back to automatic runtime “Save X%” comparison badges.
                </p>
              </div>
              <div className="space-y-3">
                {PRODUCT_IDS.map((pid) => {
                  const cur = cfg.plan_badges?.[pid];
                  return (
                    <div key={pid} className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <span className="font-mono text-xs w-40 shrink-0" style={{ color: "var(--ink-secondary)" }}>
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
              <h2 className="text-sm font-semibold">Persona Trial Lines & Legal URLs</h2>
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

          {/* Live Mobile Preview Column */}
          <div className="lg:col-span-5 lg:sticky lg:top-8">
            <div className="card p-6">
              <div
                className="text-[11px] font-semibold uppercase tracking-wider mb-4"
                style={{ color: "var(--ink-tertiary)" }}
              >
                Mobile Paywall Preview
              </div>

              <div className="text-center mb-5">
                <div
                  className="w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center text-white font-bold text-lg"
                  style={{ backgroundColor: "var(--accent)" }}
                >
                  V
                </div>
                <h3 className="text-xl font-bold tracking-tight leading-snug">
                  {cfg.paywall_headline || "Veko Pro"}
                </h3>
                {cfg.paywall_subhead ? (
                  <p className="text-xs mt-1.5 leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                    {cfg.paywall_subhead}
                  </p>
                ) : null}
              </div>

              {/* Sample Plan Cards Showing Live Badges */}
              <div className="space-y-2 mb-5">
                {[
                  { id: "veko_pro_weekly", title: "Weekly", price: "$3.99", period: "/ week" },
                  { id: "veko_pro_monthly", title: "Monthly", price: "$9.99", period: "/ month" },
                  { id: "veko_pro_yearly", title: "Yearly", price: "$59.99", period: "/ year" },
                ].map((p) => {
                  const badge = cfg.plan_badges?.[p.id];
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl px-3.5 py-2.5 border flex items-center justify-between"
                      style={{
                        borderColor: p.id === "veko_pro_yearly" ? "var(--accent)" : "var(--border)",
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{p.title}</span>
                        {badge?.label ? (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                            style={{
                              backgroundColor:
                                badge.style === "accent" ? "var(--accent-soft)" : "var(--surface-subtle)",
                              color: badge.style === "accent" ? "var(--accent)" : "var(--ink-secondary)",
                            }}
                          >
                            {badge.label}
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

              {/* Editorial Checklist Preview */}
              <div className="space-y-2 text-xs">
                <div className="flex items-start gap-2 font-semibold">
                  <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
                  <span>
                    Up to {cfg.voice_limit_hours} {cfg.voice_limit_hours === 1 ? "hour" : "hours"} of
                    live voice per {cfg.voice_limit_period || "week"}
                  </span>
                </div>
                {(cfg.paywall_benefits || []).filter(Boolean).map((b, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: "var(--accent)" }} />
                    <span>{b}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
