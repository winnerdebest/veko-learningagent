import React from "react";
import Link from "next/link";
import { SITE } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer
      className="border-t"
      style={{
        backgroundColor: "var(--color-canvas)",
        borderColor: "var(--color-border)",
      }}
    >
      <div className="mx-auto flex max-w-5xl flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-5 sm:px-8 py-9 text-sm">
        <div className="flex items-center gap-2.5">
          <img
            src="/images/icon.png"
            alt=""
            width={22}
            height={22}
            loading="lazy"
            className="w-[22px] h-[22px] rounded-md"
          />
          <span translate="no" className="font-display font-bold">
            {SITE.name}
          </span>
          <span style={{ color: "var(--color-ink-tertiary)" }}>
            · AI Study App &amp; Exam Prep
          </span>
        </div>

        <div
          className="flex flex-wrap items-center gap-5 text-xs font-medium"
          style={{ color: "var(--color-ink-secondary)" }}
        >
          <Link href="/privacy" className="transition-colors duration-150 hover:text-[var(--color-ink)]">
            Privacy Policy
          </Link>
          <Link href="/terms" className="transition-colors duration-150 hover:text-[var(--color-ink)]">
            Terms of Use
          </Link>
          <Link href="/support" className="transition-colors duration-150 hover:text-[var(--color-ink)]">
            Support
          </Link>
          <a
            href={`mailto:${SITE.supportEmail}?subject=Veko%20Support`}
            className="transition-colors duration-150 hover:text-[var(--color-ink)]"
          >
            {SITE.supportEmail}
          </a>
        </div>
      </div>
    </footer>
  );
}
