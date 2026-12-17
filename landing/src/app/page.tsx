import React from "react";
import { AppScreenExplorer } from "@/components/AppScreenExplorer";
import { DownloadButtons } from "@/components/DownloadButtons";
import { HeroShowcase } from "@/components/HeroShowcase";
import { ScrollReveal } from "@/components/ScrollReveal";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { VoicePreview } from "@/components/VoicePreview";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />

      <main id="main-content" className="flex-1">
        {/* Rich Sunlit-Paper Hero Stage + Tall Interactive 3-iPhone Fan Showcase */}
        <section
          id="download"
          className="veko-hero-stage overflow-hidden border-b"
          style={{ borderColor: "var(--color-border)" }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 veko-dot-grid"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 veko-paper-grain"
          />

          <div className="relative z-10 mx-auto max-w-5xl px-5 sm:px-8 pt-14 pb-20 sm:pt-20 sm:pb-28 text-center">
            <h1 className="veko-enter mx-auto max-w-2xl text-[44px] sm:text-[66px] font-extrabold tracking-[-0.04em] leading-[1.01]">
              Study out loud.
              <br />
              Actually remember.
            </h1>

            <p
              className="veko-enter veko-delay-1 mx-auto mt-5 max-w-lg text-base sm:text-[19px] leading-relaxed"
              style={{ color: "var(--color-ink-secondary)" }}
            >
              The AI study app for exam prep. Drop your lecture PDFs or note
              photos, talk them through live with{" "}
              <span translate="no">Veko</span>, and get quizzed as you go.
            </p>

            <div className="veko-enter veko-delay-2 mt-8">
              <DownloadButtons centered />
            </div>

            <div className="veko-enter veko-delay-3 mt-12 sm:mt-16">
              <HeroShowcase />
            </div>
          </div>
        </section>

        {/* Interactive Real-App Screen Explorer */}
        <section
          className="py-20 sm:py-28"
          style={{ backgroundColor: "var(--color-canvas)" }}
        >
          <ScrollReveal className="mx-auto max-w-5xl px-5 sm:px-8">
            <AppScreenExplorer />
          </ScrollReveal>
        </section>

        {/* Deep Midnight-Emerald Studio Band (Real Voice Clips + Dark Mode App) */}
        <section className="veko-midnight-stage overflow-hidden py-20 sm:py-28">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 veko-midnight-dots"
          />
          <ScrollReveal className="relative z-10 mx-auto max-w-5xl px-5 sm:px-8">
            <VoicePreview />
          </ScrollReveal>
        </section>

        {/* Grounded Warm Mint-Washed Closing Stage */}
        <section className="veko-closing-stage relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 veko-paper-grain"
          />
          <ScrollReveal className="relative z-10 mx-auto max-w-3xl px-5 sm:px-8 pt-20 pb-16 sm:pt-28 sm:pb-24 text-center">
            <img
              src="/images/veko-mascot.png"
              alt="Veko mascot"
              width={74}
              height={74}
              loading="lazy"
              className="veko-speaking w-[74px] h-[74px] mx-auto object-contain"
            />
            <h2 className="mt-5 text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.06]">
              Your next exam is easier out loud.
            </h2>
            <p
              className="mt-3 text-base sm:text-lg"
              style={{ color: "var(--color-ink-secondary)" }}
            >
              Start free on iPhone with your own notes.
            </p>
            <div className="mt-8">
              <DownloadButtons centered />
            </div>
          </ScrollReveal>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
