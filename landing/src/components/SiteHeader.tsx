import React from "react";
import Link from "next/link";
import { SITE } from "@/lib/site";

export function SiteHeader() {
  const hasAppStoreLink = SITE.appStoreUrl.trim().length > 0;

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md"
      style={{
        backgroundColor: "rgba(250, 251, 249, 0.86)",
        borderColor: "var(--color-border)",
      }}
    >
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <img
            src="/images/icon.png"
            alt="Veko icon"
            width={32}
            height={32}
            className="w-8 h-8 rounded-xl"
          />
          <span className="font-display text-[17px] font-bold tracking-tight">
            {SITE.name}
          </span>
        </Link>

        <nav className="flex items-center gap-5 sm:gap-7 text-sm font-medium">
          <Link
            href="/support"
            className="transition-colors hover:opacity-100"
            style={{ color: "var(--color-ink-secondary)" }}
          >
            Support
          </Link>
          <Link
            href="/privacy"
            className="hidden sm:inline transition-colors hover:opacity-100"
            style={{ color: "var(--color-ink-secondary)" }}
          >
            Privacy
          </Link>
          <Link
            href="/terms"
            className="hidden sm:inline transition-colors hover:opacity-100"
            style={{ color: "var(--color-ink-secondary)" }}
          >
            Terms
          </Link>
          {hasAppStoreLink ? (
            <a
              href={SITE.appStoreUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="veko-pressable rounded-xl px-3.5 py-2 text-xs font-semibold text-white"
              style={{ backgroundColor: "var(--color-brand)" }}
            >
              Get Veko
            </a>
          ) : (
            <Link
              href="/#download"
              className="veko-pressable rounded-xl px-3.5 py-2 text-xs font-semibold text-white"
              style={{ backgroundColor: "var(--color-brand)" }}
            >
              Get Veko
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
