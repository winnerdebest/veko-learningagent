import React from "react";
import Link from "next/link";
import { SITE } from "@/lib/site";

export function SiteHeader() {
  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md"
      style={{
        backgroundColor: "rgba(250, 251, 249, 0.84)",
        borderColor: "var(--color-border)",
      }}
    >
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5 rounded-xl py-1">
          <img
            src="/images/icon.png"
            alt="Veko app icon"
            width={30}
            height={30}
            className="w-[30px] h-[30px] rounded-[9px]"
          />
          <span
            translate="no"
            className="font-display text-[18px] font-bold tracking-[-0.02em]"
          >
            {SITE.name}
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="flex items-center gap-6 text-sm font-medium"
          style={{ color: "var(--color-ink-secondary)" }}
        >
          <Link
            href="/support"
            className="transition-colors duration-150 hover:text-[var(--color-ink)]"
          >
            Support
          </Link>
          <Link
            href="/privacy"
            className="transition-colors duration-150 hover:text-[var(--color-ink)]"
          >
            Privacy
          </Link>
          <Link
            href="/terms"
            className="transition-colors duration-150 hover:text-[var(--color-ink)]"
          >
            Terms
          </Link>
        </nav>
      </div>
    </header>
  );
}
