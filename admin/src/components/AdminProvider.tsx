"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Check, Info, AlertTriangle } from "lucide-react";
import { adminFetch, AdminOverview } from "@/lib/adminClient";

type ToastTone = "accent" | "neutral" | "danger";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface AdminContextValue {
  dark: boolean;
  toggleTheme: () => void;
  privacyMode: boolean;
  togglePrivacyMode: () => void;
  maskEmail: (email: string | null | undefined, fallback?: string) => string;
  maskName: (name: string | null | undefined, fallback?: string) => string;
  maskId: (id: string | null | undefined) => string;
  toast: (message: string, tone?: ToastTone) => void;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  inspectedUserId: string | null;
  openUserInspector: (userId: string) => void;
  closeUserInspector: () => void;
  openCrashCount: number | null;
  refreshCrashBadge: () => void;
  dataVersion: number;
  bumpDataVersion: () => void;
}

const AdminContext = createContext<AdminContextValue | null>(null);

function obfuscateEmail(email: string): string {
  const parts = email.split("@");
  if (parts.length !== 2) return "student@••••.com";
  const [local, domain] = parts;
  const domParts = domain.split(".");
  const tld = domParts.length > 1 ? domParts[domParts.length - 1] : "com";
  const lead = local.slice(0, Math.min(2, local.length));
  return `${lead}••••@${domParts[0].slice(0, 1)}•••.${tld}`;
}

function obfuscateName(name: string): string {
  const clean = name.trim();
  if (!clean) return "Student";
  const parts = clean.split(/\s+/);
  return parts
    .map((p, idx) => (idx === 0 ? `${p[0]}••••` : `${p[0]}.`))
    .join(" ");
}

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const [dark, setDark] = useState(true);
  const [privacyMode, setPrivacyMode] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [inspectedUserId, setInspectedUserId] = useState<string | null>(null);
  const [openCrashCount, setOpenCrashCount] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [dataVersion, setDataVersion] = useState(0);
  const nextToastId = useRef(1);

  const toast = useCallback((message: string, tone: ToastTone = "accent") => {
    const id = nextToastId.current++;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem("veko_admin_theme");
      const isDark = savedTheme ? savedTheme === "dark" : true;
      setDark(isDark);
      document.documentElement.classList.toggle("dark", isDark);

      const savedPrivacy = localStorage.getItem("veko_admin_privacy");
      if (savedPrivacy === "1") setPrivacyMode(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem("veko_admin_theme", next ? "dark" : "light");
      } catch {
        // ignore
      }
      toast(next ? "Switched to Midnight Mode" : "Switched to Daylight Mode", "neutral");
      return next;
    });
  }, [toast]);

  const togglePrivacyMode = useCallback(() => {
    setPrivacyMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("veko_admin_privacy", next ? "1" : "0");
      } catch {
        // ignore
      }
      toast(
        next ? "Privacy Mode on · Student emails hidden for sharing" : "Privacy Mode off",
        next ? "accent" : "neutral"
      );
      return next;
    });
  }, [toast]);

  // Global keyboard shortcuts: Cmd/Ctrl+K (command palette), P (privacy mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((o) => !o);
        return;
      }

      if (e.key === "Escape") {
        if (commandOpen) {
          setCommandOpen(false);
        } else if (inspectedUserId) {
          setInspectedUserId(null);
        }
        return;
      }

      if (!inField && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        togglePrivacyMode();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commandOpen, inspectedUserId, togglePrivacyMode]);

  const refreshCrashBadge = useCallback(() => {
    if (typeof window !== "undefined" && window.location.pathname.startsWith("/login")) return;
    adminFetch<AdminOverview>("overview?days=7")
      .then((res) => {
        if (typeof res?.kpis?.unresolved_crashes === "number") {
          setOpenCrashCount(res.kpis.unresolved_crashes);
        }
      })
      .catch(() => {
        // ignore silently if logged out
      });
  }, []);

  useEffect(() => {
    refreshCrashBadge();
  }, [refreshCrashBadge]);

  const maskEmail = useCallback(
    (email: string | null | undefined, fallback = "Guest account") => {
      if (!email) return fallback;
      return privacyMode ? obfuscateEmail(email) : email;
    },
    [privacyMode]
  );

  const maskName = useCallback(
    (name: string | null | undefined, fallback = "Student") => {
      if (!name || !name.trim()) return fallback;
      return privacyMode ? obfuscateName(name) : name;
    },
    [privacyMode]
  );

  const maskId = useCallback(
    (id: string | null | undefined) => {
      if (!id) return "-";
      return privacyMode ? `${id.slice(0, 4)}••••` : id;
    },
    [privacyMode]
  );

  const openUserInspector = useCallback((userId: string) => {
    setInspectedUserId(userId);
  }, []);

  const closeUserInspector = useCallback(() => {
    setInspectedUserId(null);
  }, []);

  const bumpDataVersion = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  return (
    <AdminContext.Provider
      value={{
        dark,
        toggleTheme,
        privacyMode,
        togglePrivacyMode,
        maskEmail,
        maskName,
        maskId,
        toast,
        commandOpen,
        setCommandOpen,
        inspectedUserId,
        openUserInspector,
        closeUserInspector,
        openCrashCount,
        refreshCrashBadge,
        dataVersion,
        bumpDataVersion,
      }}
    >
      {children}

      {/* Sonner-style stacked bottom-right toasts */}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2 pointer-events-none max-w-sm"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="toast-enter pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium border"
            style={{
              backgroundColor: "var(--surface-elevated)",
              borderColor:
                t.tone === "accent"
                  ? "var(--accent-ring)"
                  : t.tone === "danger"
                  ? "var(--danger)"
                  : "var(--border-strong)",
              boxShadow: "var(--shadow-popover)",
              color: "var(--ink)",
            }}
          >
            <span
              className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
              style={{
                backgroundColor:
                  t.tone === "accent"
                    ? "var(--accent-soft)"
                    : t.tone === "danger"
                    ? "var(--danger-soft)"
                    : "var(--surface-subtle)",
                color:
                  t.tone === "accent"
                    ? "var(--accent)"
                    : t.tone === "danger"
                    ? "var(--danger)"
                    : "var(--ink-secondary)",
              }}
            >
              {t.tone === "accent" ? (
                <Check className="w-3 h-3" strokeWidth={2.7} />
              ) : t.tone === "danger" ? (
                <AlertTriangle className="w-3 h-3" strokeWidth={2.4} />
              ) : (
                <Info className="w-3 h-3" strokeWidth={2.4} />
              )}
            </span>
            <span className="leading-snug">{t.message}</span>
          </div>
        ))}
      </div>
    </AdminContext.Provider>
  );
}

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error("useAdmin must be used inside AdminProvider");
  }
  return ctx;
}
