"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Bug,
  Check,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogOut,
  Moon,
  Search,
  Sliders,
  Sun,
  Users,
} from "lucide-react";
import { useAdmin } from "@/components/AdminProvider";
import { CommandPalette } from "@/components/CommandPalette";
import { Sparkline } from "@/components/InteractiveChart";
import { UserInspectorDrawer } from "@/components/UserInspectorDrawer";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/users", label: "Users & Plans", icon: Users },
  { href: "/revenue", label: "Revenue & Funnel", icon: CreditCard },
  { href: "/usage", label: "Voice & Cost", icon: Activity },
  { href: "/crashes", label: "Crash Logs", icon: Bug },
  { href: "/config", label: "Live Config", icon: Sliders },
] as const;

export function AdminShell({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    dark,
    toggleTheme,
    privacyMode,
    togglePrivacyMode,
    setCommandOpen,
    openCrashCount,
  } = useAdmin();

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside
        className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r px-3.5 py-5 justify-between z-20"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
        }}
      >
        <div>
          {/* Brand Header */}
          <Link href="/" className="flex items-center gap-3 px-2.5 pb-5 mb-2">
            <img
              src="/images/icon.png"
              alt="Veko"
              className="w-9 h-9 rounded-xl object-cover shadow-sm border"
              style={{ borderColor: "var(--border-strong)" }}
            />
            <div className="min-w-0">
              <div className="font-display text-[15px] font-bold tracking-tight leading-none flex items-center gap-2">
                <span>Veko</span>
                <span
                  className="text-[10px] font-mono-code font-semibold px-1.5 py-0.5 rounded-md"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent)",
                  }}
                >
                  OPS
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] mt-1.5" style={{ color: "var(--ink-tertiary)" }}>
                <span
                  className="w-1.5 h-1.5 rounded-full live-indicator"
                  style={{ backgroundColor: "var(--accent)" }}
                />
                <span>Production · Neon</span>
              </div>
            </div>
          </Link>

          {/* Quick Command Trigger */}
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="btn-press w-full mb-5 px-3 py-2 rounded-xl border flex items-center justify-between text-xs cursor-pointer"
            style={{
              backgroundColor: "var(--surface-subtle)",
              borderColor: "var(--border)",
              color: "var(--ink-secondary)",
            }}
          >
            <span className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5" style={{ color: "var(--ink-tertiary)" }} />
              <span>Quick jump...</span>
            </span>
            <kbd
              className="font-mono-code text-[10px] px-1.5 py-0.5 rounded border"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border-strong)",
                color: "var(--ink-tertiary)",
              }}
            >
              ⌘K
            </kbd>
          </button>

          {/* Navigation */}
          <div
            className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--ink-tertiary)" }}
          >
            Workspace
          </div>
          <nav className="space-y-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              const showCrashBadge =
                item.href === "/crashes" && typeof openCrashCount === "number" && openCrashCount > 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="btn-press relative flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-[13.5px] font-medium"
                  style={{
                    backgroundColor: active ? "var(--accent-soft)" : "transparent",
                    color: active ? "var(--accent)" : "var(--ink-secondary)",
                  }}
                >
                  {active ? (
                    <span
                      className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  ) : null}
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" strokeWidth={active ? 2.3 : 1.85} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {showCrashBadge ? (
                    <span
                      className="font-mono-code text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums"
                      style={{
                        backgroundColor: "var(--danger-soft)",
                        color: "var(--danger)",
                      }}
                    >
                      {openCrashCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Footer Controls */}
        <div className="space-y-1 pt-4 border-t" style={{ borderColor: "var(--border)" }}>
          <a
            href="https://veko.buildwithwinner.name.ng"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-press w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            <span>Public Landing Site</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
          </a>
          <button
            type="button"
            onClick={handleLogout}
            className="btn-press w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Nav */}
      <header
        className="md:hidden sticky top-0 z-20 border-b px-4 py-3 backdrop-blur-md"
        style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center justify-between mb-2.5">
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/images/icon.png"
              alt="Veko"
              className="w-7 h-7 rounded-lg object-cover border"
              style={{ borderColor: "var(--border-strong)" }}
            />
            <span className="font-display text-sm font-bold tracking-tight">Veko Ops</span>
          </Link>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePrivacyMode}
              aria-label="Toggle privacy mode"
              className="btn-press p-2 rounded-lg border"
              style={{
                borderColor: privacyMode ? "var(--accent)" : "var(--border)",
                backgroundColor: privacyMode ? "var(--accent-soft)" : "transparent",
                color: privacyMode ? "var(--accent)" : "var(--ink-secondary)",
              }}
            >
              {privacyMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="btn-press p-2 rounded-lg border"
              style={{ borderColor: "var(--border)", color: "var(--ink-secondary)" }}
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="btn-press p-2 rounded-lg"
              style={{ color: "var(--ink-secondary)" }}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap"
                style={{
                  backgroundColor: active ? "var(--accent-soft)" : "var(--surface-subtle)",
                  color: active ? "var(--accent)" : "var(--ink-secondary)",
                }}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 md:pl-64 min-w-0">
        {/* Desktop Top Utility Bar */}
        <div
          className="hidden md:flex sticky top-0 z-10 h-14 px-8 border-b items-center justify-between backdrop-blur-md"
          style={{
            backgroundColor: dark ? "rgba(8, 10, 11, 0.78)" : "rgba(244, 246, 245, 0.82)",
            borderColor: "var(--border)",
          }}
        >
          <div className="flex items-center gap-2 text-xs" style={{ color: "var(--ink-tertiary)" }}>
            <span>Veko Studio</span>
            <span>/</span>
            <span className="font-medium" style={{ color: "var(--ink)" }}>
              {title}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Share / Privacy Blur Toggle */}
            <button
              type="button"
              onClick={togglePrivacyMode}
              title="Mask student names & emails for screenshots (Shortcut: P)"
              className="btn-press px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: privacyMode ? "var(--accent-soft)" : "var(--surface)",
                borderColor: privacyMode ? "var(--accent)" : "var(--border)",
                color: privacyMode ? "var(--accent)" : "var(--ink-secondary)",
              }}
            >
              {privacyMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{privacyMode ? "Privacy On" : "Share Mode"}</span>
              <kbd
                className="font-mono-code text-[10px] px-1 rounded opacity-70"
                style={{ backgroundColor: "var(--surface-subtle)" }}
              >
                P
              </kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color mode"
              className="btn-press p-2 rounded-xl border cursor-pointer"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
                color: "var(--ink-secondary)",
              }}
            >
              {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-7">
            <div>
              <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight leading-tight">
                {title}
              </h1>
              {subtitle ? (
                <p className="text-sm mt-1" style={{ color: "var(--ink-secondary)" }}>
                  {subtitle}
                </p>
              ) : null}
            </div>
            {action ? <div className="flex items-center gap-2 flex-wrap">{action}</div> : null}
          </div>

          {children}
        </div>
      </main>

      <CommandPalette />
      <UserInspectorDrawer />
    </div>
  );
}

export function StatusPill({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "accent" | "warning" | "danger" | "neutral";
}) {
  const styles =
    tone === "accent"
      ? { backgroundColor: "var(--accent-soft)", color: "var(--accent)" }
      : tone === "warning"
      ? { backgroundColor: "var(--warning-soft)", color: "var(--warning)" }
      : tone === "danger"
      ? { backgroundColor: "var(--danger-soft)", color: "var(--danger)" }
      : { backgroundColor: "var(--surface-subtle)", color: "var(--ink-secondary)" };

  return (
    <span
      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize whitespace-nowrap"
      style={styles}
    >
      {label}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  badge,
  badgeTone = "accent",
  sparkline,
  highlight = false,
  loading = false,
}: {
  label: string;
  value: string;
  sub?: string;
  badge?: string;
  badgeTone?: "accent" | "warning" | "danger" | "neutral";
  sparkline?: number[];
  highlight?: boolean;
  loading?: boolean;
}) {
  if (loading) {
    return (
      <div className="card p-5 space-y-2.5">
        <div className="skeleton h-3.5 w-24" />
        <div className="skeleton h-8 w-28" />
        <div className="skeleton h-3 w-36" />
      </div>
    );
  }

  return (
    <div
      className="card-interactive p-5 relative overflow-hidden"
      style={
        highlight
          ? {
              borderColor: "var(--accent-ring)",
              backgroundImage:
                "linear-gradient(135deg, var(--accent-soft) 0%, transparent 55%)",
            }
          : undefined
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
          {label}
        </span>
        {badge ? <StatusPill label={badge} tone={badgeTone} /> : null}
      </div>

      <div className="flex items-end justify-between gap-3 mt-2.5">
        <div className="font-display text-[28px] font-bold tracking-tight tabular-nums leading-none">
          {value}
        </div>
        {sparkline && sparkline.length > 1 ? <Sparkline values={sparkline} /> : null}
      </div>

      {sub ? (
        <div
          className="text-xs mt-2.5 tabular-nums truncate"
          style={{ color: "var(--ink-tertiary)" }}
        >
          {sub}
        </div>
      ) : null}
    </div>
  );
}

export function CopyChip({
  value,
  display,
}: {
  value: string;
  display?: string;
}) {
  const { toast } = useAdmin();
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast("Copied to clipboard", "accent");
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast("Could not copy", "danger");
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="btn-press inline-flex items-center gap-1.5 px-2 py-1 rounded-lg font-mono-code text-[11px] border cursor-pointer"
      style={{
        backgroundColor: "var(--surface-subtle)",
        borderColor: "var(--border)",
        color: copied ? "var(--accent)" : "var(--ink-secondary)",
      }}
    >
      <span className="truncate max-w-[120px]">{display || value}</span>
      {copied ? <Check className="w-3 h-3 shrink-0" /> : <Copy className="w-3 h-3 shrink-0 opacity-70" />}
    </button>
  );
}

export function SkeletonTable({ rows = 5 }: { rows?: number }) {
  return (
    <div className="card p-4 space-y-3">
      <div className="skeleton h-4 w-full opacity-60" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton h-10 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function EmptyState({ text }: { text: string }) {
  return (
    <div
      className="card p-10 text-center text-sm flex flex-col items-center gap-2.5"
      style={{ color: "var(--ink-secondary)" }}
    >
      <div
        className="w-10 h-10 rounded-xl flex items-center justify-center"
        style={{ backgroundColor: "var(--surface-subtle)" }}
      >
        <BarChart3 className="w-5 h-5 opacity-60" />
      </div>
      <span>{text}</span>
    </div>
  );
}
