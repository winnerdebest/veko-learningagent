import type { Metadata } from "next";
import React from "react";
import { Mail } from "lucide-react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Support",
  description: `Get help with ${SITE.name}, subscriptions, or your account.`,
};

const FAQS = [
  {
    q: "How do I restore my Veko Pro purchase?",
    a: "Open Veko, go to Profile, tap See Plans, and tap Restore Purchases at the bottom of the screen while signed into the same Apple ID.",
  },
  {
    q: "How do I cancel or change my subscription?",
    a: "Open your iPhone Settings, tap your name at the top, select Subscriptions, tap Veko, and choose Cancel Subscription or a different plan.",
  },
  {
    q: "How do I permanently delete my account?",
    a: "Open Veko, go to the Profile tab, scroll to the bottom, and tap Delete Account. This permanently deletes your profile, decks, and history.",
  },
  {
    q: "Veko cannot hear me during a voice session. What should I check?",
    a: "Make sure Microphone access is turned on for Veko in iPhone Settings > Privacy & Security > Microphone, and check that your phone is not muted.",
  },
] as const;

export default function SupportPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />

      <main className="flex-1 mx-auto w-full max-w-3xl px-5 sm:px-8 py-12 sm:py-16">
        <p
          className="text-xs font-semibold uppercase tracking-wider"
          style={{ color: "var(--color-brand)" }}
        >
          Help Center
        </p>
        <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight">
          Veko Support
        </h1>
        <p
          className="mt-3 text-base leading-relaxed"
          style={{ color: "var(--color-ink-secondary)" }}
        >
          Running into an issue or have feedback? Send us an email and we will get back
          to you as soon as possible.
        </p>

        <div className="mt-6">
          <a
            href={`mailto:${SITE.supportEmail}?subject=Veko%20Support`}
            className="veko-btn-primary px-6 py-3.5 text-sm"
          >
            <Mail className="w-4 h-4" />
            <span>Email {SITE.supportEmail}</span>
          </a>
        </div>

        <div className="mt-12 space-y-4">
          <h2 className="text-lg font-bold tracking-tight">Quick answers</h2>
          {FAQS.map((item) => (
            <div
              key={item.q}
              className="rounded-2xl border p-5"
              style={{
                backgroundColor: "var(--color-surface)",
                borderColor: "var(--color-border)",
              }}
            >
              <h3 className="text-sm font-bold">{item.q}</h3>
              <p
                className="mt-1.5 text-sm leading-relaxed"
                style={{ color: "var(--color-ink-secondary)" }}
              >
                {item.a}
              </p>
            </div>
          ))}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
