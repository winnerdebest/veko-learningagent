import React from "react";
import Link from "next/link";
import { SITE } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer
      className="border-t mt-20"
      style={{ borderColor: "var(--color-border)" }}
    >
      <div className="mx-auto flex max-w-5xl flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-5 sm:px-8 py-9 text-sm">
        <div className="flex items-center gap-2.5">
          <img
            src="/images/icon.png"
            alt="Veko"
            width={24}
            height={24}
            className="w-6 h-6 rounded-lg"
          />
          <span className="font-semibold">{SITE.name}</span>
          <span style={{ color: "var(--color-ink-tertiary)" }}>
            · AI Voice Study &amp; Exam Prep
          </span>
        </div>

        <div
          className="flex flex-wrap items-center gap-5 text-xs font-medium"
          style={{ color: "var(--color-ink-secondary)" }}
        >
          <Link href="/privacy" className="hover:underline underline-offset-4">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:underline underline-offset-4">
            Terms of Use
          </Link>
          <Link href="/support" className="hover:underline underline-offset-4">
            Support
          </Link>
          <a
            href={`mailto:${SITE.supportEmail}?subject=Veko%20Support`}
            className="hover:underline underline-offset-4"
          >
            {SITE.supportEmail}
          </a>
        </div>
      </div>
    </footer>
  );
}
