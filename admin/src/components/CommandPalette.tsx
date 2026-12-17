"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  Bug,
  CreditCard,
  Eye,
  EyeOff,
  LayoutDashboard,
  LogOut,
  Moon,
  Search,
  Sliders,
  Sun,
  User,
  Users,
} from "lucide-react";
import { useAdmin } from "@/components/AdminProvider";
import { adminFetch, AdminUserSummary } from "@/lib/adminClient";

interface PaletteItem {
  id: string;
  group: "Pages" | "Students" | "Quick Actions";
  label: string;
  hint?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

export function CommandPalette() {
  const router = useRouter();
  const {
    commandOpen,
    setCommandOpen,
    dark,
    toggleTheme,
    privacyMode,
    togglePrivacyMode,
    maskEmail,
    maskName,
    openUserInspector,
  } = useAdmin();

  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [matchedUsers, setMatchedUsers] = useState<AdminUserSummary[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (commandOpen) {
      setQuery("");
      setSelectedIdx(0);
      setMatchedUsers([]);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [commandOpen]);

  useEffect(() => {
    if (!commandOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setMatchedUsers([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(() => {
      adminFetch<{ users: AdminUserSummary[] }>(
        `users?q=${encodeURIComponent(trimmed)}&limit=6`
      )
        .then((res) => {
          if (!cancelled) setMatchedUsers(res.users || []);
        })
        .catch(() => {
          if (!cancelled) setMatchedUsers([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [commandOpen, query]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const go = (href: string) => () => {
      setCommandOpen(false);
      router.push(href);
    };

    const navItems: PaletteItem[] = [
      { id: "nav-overview", group: "Pages", label: "Overview", hint: "KPIs & trends", icon: <LayoutDashboard className="w-4 h-4" />, onSelect: go("/") },
      { id: "nav-users", group: "Pages", label: "Users & Plans", hint: "Manage student accounts", icon: <Users className="w-4 h-4" />, onSelect: go("/users") },
      { id: "nav-revenue", group: "Pages", label: "Revenue & Funnel", hint: "Paywall conversion", icon: <CreditCard className="w-4 h-4" />, onSelect: go("/revenue") },
      { id: "nav-usage", group: "Pages", label: "Voice & Cost", hint: "Gemini telemetry", icon: <Activity className="w-4 h-4" />, onSelect: go("/usage") },
      { id: "nav-crashes", group: "Pages", label: "Crash Logs", hint: "Mobile error reports", icon: <Bug className="w-4 h-4" />, onSelect: go("/crashes") },
      { id: "nav-config", group: "Pages", label: "Live Config", hint: "Quotas & paywall copy", icon: <Sliders className="w-4 h-4" />, onSelect: go("/config") },
    ];

    const actionItems: PaletteItem[] = [
      {
        id: "act-privacy",
        group: "Quick Actions",
        label: privacyMode ? "Turn Off Privacy Mode" : "Turn On Privacy Mode (Blur PII)",
        hint: "Shortcut: P",
        icon: privacyMode ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />,
        onSelect: () => {
          setCommandOpen(false);
          togglePrivacyMode();
        },
      },
      {
        id: "act-theme",
        group: "Quick Actions",
        label: dark ? "Switch to Daylight Mode" : "Switch to Midnight Mode",
        hint: "Theme",
        icon: dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        onSelect: () => {
          setCommandOpen(false);
          toggleTheme();
        },
      },
      {
        id: "act-landing",
        group: "Quick Actions",
        label: "Open Live Landing Page",
        hint: "veko.buildwithwinner.name.ng",
        icon: <ArrowUpRight className="w-4 h-4" />,
        onSelect: () => {
          setCommandOpen(false);
          window.open("https://veko.buildwithwinner.name.ng", "_blank", "noopener");
        },
      },
      {
        id: "act-logout",
        group: "Quick Actions",
        label: "Sign Out",
        hint: "End admin session",
        icon: <LogOut className="w-4 h-4" />,
        onSelect: async () => {
          setCommandOpen(false);
          await fetch("/api/auth/logout", { method: "POST" });
          router.replace("/login");
        },
      },
    ];

    const userItems: PaletteItem[] = matchedUsers.map((u) => ({
      id: `user-${u.id}`,
      group: "Students",
      label: maskName(u.name),
      hint: `${maskEmail(u.email)} · ${u.tier.toUpperCase()}`,
      icon: <User className="w-4 h-4" />,
      onSelect: () => {
        setCommandOpen(false);
        openUserInspector(u.id);
      },
    }));

    const filterList = (list: PaletteItem[]) =>
      !q
        ? list
        : list.filter(
            (i) =>
              i.label.toLowerCase().includes(q) ||
              (i.hint || "").toLowerCase().includes(q)
          );

    return [...userItems, ...filterList(navItems), ...filterList(actionItems)];
  }, [
    dark,
    maskEmail,
    maskName,
    matchedUsers,
    openUserInspector,
    privacyMode,
    query,
    router,
    setCommandOpen,
    togglePrivacyMode,
    toggleTheme,
  ]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [items.length, query]);

  if (!commandOpen) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === "Enter" && items[selectedIdx]) {
      e.preventDefault();
      items[selectedIdx].onSelect();
    }
  };

  // Group items preserving order
  const groups: ("Students" | "Pages" | "Quick Actions")[] = ["Students", "Pages", "Quick Actions"];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[13vh] px-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.56)", backdropFilter: "blur(4px)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setCommandOpen(false);
      }}
    >
      {/* Zero animation on keyboard command palette (Raycast principle) */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        className="w-full max-w-lg rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: "var(--surface-elevated)",
          borderColor: "var(--border-strong)",
          boxShadow: "var(--shadow-popover)",
        }}
        onKeyDown={handleKeyDown}
      >
        <div
          className="flex items-center gap-3 px-4 py-3.5 border-b"
          style={{ borderColor: "var(--border)" }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: "var(--ink-tertiary)" }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page, search students, or run an action..."
            className="flex-1 bg-transparent text-sm outline-none"
            style={{ color: "var(--ink)" }}
          />
          <kbd
            className="text-[10px] font-mono-code px-1.5 py-0.5 rounded border"
            style={{
              borderColor: "var(--border-strong)",
              color: "var(--ink-tertiary)",
              backgroundColor: "var(--surface-subtle)",
            }}
          >
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {searching ? (
            <div className="px-3 py-2 text-xs" style={{ color: "var(--ink-tertiary)" }}>
              Searching students...
            </div>
          ) : null}

          {items.length === 0 ? (
            <div className="py-10 text-center text-xs" style={{ color: "var(--ink-tertiary)" }}>
              No matching pages, actions, or students.
            </div>
          ) : (
            groups.map((grp) => {
              const grpItems = items.filter((i) => i.group === grp);
              if (grpItems.length === 0) return null;
              return (
                <div key={grp} className="mb-2 last:mb-0">
                  <div
                    className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider"
                    style={{ color: "var(--ink-tertiary)" }}
                  >
                    {grp}
                  </div>
                  {grpItems.map((item) => {
                    const flatIdx = items.indexOf(item);
                    const active = flatIdx === selectedIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setSelectedIdx(flatIdx)}
                        onClick={item.onSelect}
                        className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl text-left text-sm cursor-pointer"
                        style={{
                          backgroundColor: active ? "var(--accent-soft)" : "transparent",
                          color: active ? "var(--accent)" : "var(--ink)",
                        }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="shrink-0 opacity-85">{item.icon}</span>
                          <span className="font-medium truncate">{item.label}</span>
                        </div>
                        {item.hint ? (
                          <span
                            className="text-xs truncate shrink-0 max-w-[46%]"
                            style={{ color: active ? "var(--accent)" : "var(--ink-tertiary)" }}
                          >
                            {item.hint}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div
          className="px-4 py-2 border-t flex items-center justify-between text-[11px]"
          style={{
            borderColor: "var(--border)",
            color: "var(--ink-tertiary)",
            backgroundColor: "var(--surface)",
          }}
        >
          <span>Use ↑ ↓ to navigate · Enter to select</span>
          <span>Press P anytime to toggle Privacy Mode</span>
        </div>
      </div>
    </div>
  );
}
