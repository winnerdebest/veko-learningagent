"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Mail } from "lucide-react";
import { SITE } from "@/lib/site";

export function SupportActions() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const mailtoHref = `mailto:${SITE.supportEmail}?subject=Veko%20Support`;
  const gmailHref = `https://mail.google.com/mail/?view=cm&fs=1&to=${SITE.supportEmail}&su=Veko%20Support`;

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SITE.supportEmail);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = SITE.supportEmail;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }

    setCopied(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <a href={mailtoHref} className="veko-btn-primary px-6 py-3.5 text-sm">
          <Mail className="w-4 h-4" />
          <span>Email Support</span>
        </a>

        <a
          href={gmailHref}
          target="_blank"
          rel="noopener noreferrer"
          className="veko-pressable inline-flex items-center justify-center gap-2 rounded-2xl border border-border-strong bg-surface hover:bg-surface-subtle px-5 py-3.5 text-sm font-semibold text-ink cursor-pointer"
          style={{
            boxShadow: "0 1px 2px rgba(15, 23, 20, 0.04)",
          }}
        >
          <ExternalLink className="w-4 h-4 opacity-70" />
          <span>Open in Gmail</span>
        </a>

        <button
          type="button"
          onClick={handleCopyEmail}
          aria-live="polite"
          className={`veko-pressable inline-flex items-center justify-center gap-2 rounded-2xl border px-4 py-3.5 text-sm font-medium cursor-pointer ${
            copied
              ? "bg-brand-soft text-brand border-brand/25"
              : "bg-surface-subtle hover:bg-surface text-ink-secondary border-border hover:border-border-strong"
          }`}
        >
          {copied ? (
            <>
              <Check className="w-4 h-4" />
              <span>Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 opacity-75" />
              <span>Copy email</span>
            </>
          )}
        </button>
      </div>

      <p
        className="mt-3 text-xs font-medium"
        style={{ color: "var(--color-ink-tertiary)" }}
      >
        Direct email:{" "}
        <span style={{ color: "var(--color-ink-secondary)" }}>
          {SITE.supportEmail}
        </span>
      </p>
    </div>
  );
}
