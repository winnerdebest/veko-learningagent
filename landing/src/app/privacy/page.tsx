import type { Metadata } from "next";
import React from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: `How ${SITE.name} collects, uses, and protects your data.`,
};

export default function PrivacyPage() {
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
          Privacy Policy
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
              1. Overview
            </h2>
            <p>
              Veko (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;) provides an
              AI voice study and exam preparation mobile application. This Privacy Policy
              explains what information we collect, how we use it, and how you can delete
              your account and data at any time.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-bold" style={{ color: "var(--color-ink)" }}>
              2. Information We Collect
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong style={{ color: "var(--color-ink)" }}>Account details:</strong>{" "}
                Your name, email address, and authentication identifier when you sign in
                with Apple, Google, or email.
              </li>
              <li>
                <strong style={{ color: "var(--color-ink)" }}>Study profile:</strong>{" "}
                Your chosen subject, study goal, tutor vibe, and optional exam date or
                country that you provide to personalize tutoring.
              </li>
              <li>
                <strong style={{ color: "var(--color-ink)" }}>Uploaded study materials:</strong>{" "}
                PDFs and photos of lecture slides or notes you upload to build study decks,
                along with your quiz scores, chapter progress, and Coach Reviews.
              </li>
              <li>
                <strong style={{ color: "var(--color-ink)" }}>Live voice audio:</strong>{" "}
                Microphone audio during active study sessions is streamed in real time to
                generate tutor voice responses and session summaries. We do not sell your
                voice recordings or use them for advertising.
              </li>
              <li>
                <strong style={{ color: "var(--color-ink)" }}>Subscription &amp; diagnostics:</strong>{" "}
                Subscription status via Apple App Store and RevenueCat, push notification
                tokens if enabled, and basic crash diagnostics (app version, device OS,
                and error stack trace) to keep the app reliable.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-bold" style={{ color: "var(--color-ink)" }}>
              3. Third-Party Service Providers
            </h2>
            <p>
              To run Veko, we rely on trusted infrastructure providers strictly to deliver
              the app:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong style={{ color: "var(--color-ink)" }}>Google Gemini API:</strong>{" "}
                Processes uploaded study content and live voice sessions to generate
                explanations, quizzes, and Coach Reviews.
              </li>
              <li>
                <strong style={{ color: "var(--color-ink)" }}>RevenueCat &amp; Apple:</strong>{" "}
                Manages in-app subscription purchases, renewals, and entitlement syncing.
                We never see or store your payment card details.
              </li>
              <li>
                <strong style={{ color: "var(--color-ink)" }}>Cloudflare R2 &amp; Neon:</strong>{" "}
                Securely store your uploaded study files, account data, and progress.
              </li>
            </ul>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-bold" style={{ color: "var(--color-ink)" }}>
              4. Children&apos;s Privacy
            </h2>
            <p>
              Veko is not directed to children under 13 years of age. During onboarding, we
              ask for your age on-device; if a user indicates they are under 13, sign-up is
              blocked and no personal information is collected or stored on our servers.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-bold" style={{ color: "var(--color-ink)" }}>
              5. Deleting Your Account &amp; Data
            </h2>
            <p>
              You can permanently delete your account at any time inside the Veko app by
              going to <strong style={{ color: "var(--color-ink)" }}>Profile &gt; Delete Account</strong>.
              Deleting your account permanently removes your profile, uploaded study decks
              and files, session history, progress, and push tokens from our servers. You
              can also email{" "}
              <a
                href={`mailto:${SITE.supportEmail}`}
                className="underline underline-offset-4 font-medium"
                style={{ color: "var(--color-brand)" }}
              >
                {SITE.supportEmail}
              </a>{" "}
              for assistance.
            </p>
          </section>

          <section className="space-y-2.5">
            <h2 className="text-lg font-bold" style={{ color: "var(--color-ink)" }}>
              6. Contact Us
            </h2>
            <p>
              Questions about this Privacy Policy? Email us at{" "}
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
