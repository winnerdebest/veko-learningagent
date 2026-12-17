import React from "react";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <main className="flex-1 mx-auto max-w-xl px-5 py-24 text-center">
        <p
          className="text-xs font-semibold uppercase tracking-wider"
          style={{ color: "var(--color-brand)" }}
        >
          404
        </p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight">
          Page not found
        </h1>
        <p className="mt-3 text-sm" style={{ color: "var(--color-ink-secondary)" }}>
          This link does not exist. Head back to Veko home.
        </p>
        <div className="mt-7">
          <Link href="/" className="veko-btn-primary px-6 py-3 text-sm">
            Back to Veko
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
