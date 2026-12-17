"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Bug,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Moon,
  Sliders,
  Sun,
  Users,
} from "lucide-react";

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
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("veko_admin_theme") : null;
    const isDark =
      saved === "dark" ||
      (!saved && typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("veko_admin_theme", next ? "dark" : "light");
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside
        className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 border-r px-3 py-5 justify-between"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
        }}
      >
        <div>
          <Link href="/" className="flex items-center gap-2.5 px-3 pb-6">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center text-white font-bold text-sm"
              style={{ backgroundColor: "var(--accent)" }}
            >
              V
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight leading-none">Veko Admin</div>
              <div className="text-[11px] mt-1" style={{ color: "var(--ink-tertiary)" }}>
                Operations Portal
              </div>
            </div>
          </Link>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors"
                  style={{
                    backgroundColor: active ? "var(--accent-soft)" : "transparent",
                    color: active ? "var(--accent)" : "var(--ink-secondary)",
                  }}
                >
                  <Icon className="w-4 h-4 shrink-0" strokeWidth={active ? 2.3 : 1.9} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="space-y-1 pt-4 border-t" style={{ borderColor: "var(--border)" }}>
          <button
            onClick={toggleTheme}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{dark ? "Daylight Mode" : "Midnight Mode"}</span>
          </button>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Nav */}
      <header
        className="md:hidden sticky top-0 z-20 border-b px-4 py-3"
        style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2">
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-bold text-xs"
              style={{ backgroundColor: "var(--accent)" }}
            >
              V
            </div>
            <span className="text-sm font-semibold">Veko Admin</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              aria-label="Toggle color mode"
              className="p-2 rounded-lg"
              style={{ color: "var(--ink-secondary)" }}
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={handleLogout}
              aria-label="Sign out"
              className="p-2 rounded-lg"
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
      <main className="flex-1 md:pl-60">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-7">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
              {subtitle ? (
                <p className="text-sm mt-1" style={{ color: "var(--ink-secondary)" }}>
                  {subtitle}
                </p>
              ) : null}
            </div>
            {action ? <div className="flex items-center gap-2">{action}</div> : null}
          </div>

          {children}
        </div>
      </main>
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
      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize"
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
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="card p-5">
      <div className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
        {label}
      </div>
      <div className="text-2xl font-bold tracking-tight tabular-nums mt-1.5">{value}</div>
      {sub ? (
        <div className="text-xs mt-1.5 tabular-nums" style={{ color: "var(--ink-tertiary)" }}>
          {sub}
        </div>
      ) : null}
    </div>
  );
}

export function EmptyState({ text }: { text: string }) {
  return (
    <div
      className="card p-10 text-center text-sm flex flex-col items-center gap-2"
      style={{ color: "var(--ink-secondary)" }}
    >
      <BarChart3 className="w-5 h-5 opacity-50" />
      <span>{text}</span>
    </div>
  );
}
