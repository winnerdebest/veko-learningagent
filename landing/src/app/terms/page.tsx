import type { Metadata } from "next";
import React from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of Use",
  description: `Terms of Use and subscription billing terms for ${SITE.name}.`,
};

export default function TermsPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />

      <main id="main-content" className="flex-1 mx-auto w-full max-w-3xl px-5 sm:px-8 py-12 sm:py-16">
        <p
          className="text-xs font-semibold uppercase tracking-wider"
          style={{ color: "var(--color-brand)" }}
        >
          Legal
        </p>
        <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight">
          Terms of Use
        </h1>
        <p className="mt-2 text-sm" style={{ color: "var(--color-ink-tertiary)" }}>
          Last updated: {SITE.lastLegalUpdate}
        </p>

        <div
          className="mt-8 space-y-7 text-[15px] leading-relaxed"
          style={{ color: "var(--color-ink-secondary)" }}
        >
          <section className="space-y-2.5">
            <h2 className="text-lg font-bold" style={{ color: "var(--color-ink)" }}>
              1. Acceptance of Terms
            </h2>
            <p>
              By downloading or using Veko, you agree to these Terms of Use and our Privacy
              Policy. You must be at least 13 years old to create an account or use Veko.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-bold" style={{ color: "var(--color-ink)" }}>
              2. Veko Pro Subscriptions &amp; Auto-Renewal
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                Veko offers optional auto-renewing subscriptions (Veko Pro Weekly, Monthly,
                and Yearly) through the Apple App Store.
              </li>
              <li>
                Payment is charged to your Apple ID account at confirmation of purchase.
                Subscriptions renew automatically at the same price unless cancelled at
                least 24 hours before the end of the current billing period.
              </li>
              <li>
                You can manage or cancel your subscription anytime in your iPhone Settings
                under Apple Account &gt; Subscriptions. Deleting your Veko account does not
                automatically cancel an active App Store subscription.
              </li>
              <li>
                Refunds for App Store purchases are handled directly by Apple in accordance
                with Apple&apos;s refund policies.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-bold" style={{ color: "var(--color-ink)" }}>
              3. Fair Use
            </h2>
            <p>
              To keep live AI voice tutoring fast and reliable for all students, both free
              and Veko Pro accounts are subject to fair-use voice limits and rolling
              session windows. Automated abuse, scraping, or sharing accounts to bypass
              usage limits is not permitted.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-bold" style={{ color: "var(--color-ink)" }}>
              4. Your Study Content
            </h2>
            <p>
              You retain ownership of the notes, PDFs, and photos you upload to Veko. You
              grant us permission to store and process those files solely to generate study
              chapters, live tutoring, quizzes, and Coach Reviews for your account.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-bold" style={{ color: "var(--color-ink)" }}>
              5. Educational Use Disclaimer
            </h2>
            <p>
              Veko uses artificial intelligence to explain concepts and quiz you on your
              notes. AI responses may occasionally contain inaccuracies. Always double-check
              critical facts, formulas, or medical/legal information against your official
              course materials and instructors.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-bold" style={{ color: "var(--color-ink)" }}>
              6. Contact
            </h2>
            <p>
              Questions about these Terms? Email{" "}
              <a
                href={`mailto:${SITE.supportEmail}`}
                className="underline underline-offset-4 font-medium"
                style={{ color: "var(--color-brand)" }}
              >
                {SITE.supportEmail}
              </a>
              .
            </p>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
