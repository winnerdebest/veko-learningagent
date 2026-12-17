import React from "react";
import { Check } from "lucide-react";
import { DownloadButtons } from "@/components/DownloadButtons";
import { HeroPhone } from "@/components/HeroPhone";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { VoicePreview } from "@/components/VoicePreview";

const CHAPTER_PREVIEW = [
  { title: "1. Membrane transport basics", meta: "Mastered · 4/4 quiz", done: true },
  { title: "2. Electron transport & ATP", meta: "In progress · Live voice", done: false },
  { title: "3. Fermentation & edge cases", meta: "Up next · 6 min", done: false },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />

      <main id="main-content" className="flex-1">
        {/* Centered Editorial Hero + Interactive iPhone */}
        <section
          id="download"
          className="mx-auto max-w-4xl px-5 sm:px-8 pt-14 pb-16 sm:pt-20 sm:pb-24 text-center"
        >
          <h1 className="veko-enter mx-auto max-w-2xl text-[42px] sm:text-[64px] font-extrabold tracking-[-0.04em] leading-[1.02]">
            Study out loud.
            <br />
            Actually remember.
          </h1>

          <p
            className="veko-enter veko-delay-1 mx-auto mt-5 max-w-lg text-base sm:text-[19px] leading-relaxed"
            style={{ color: "var(--color-ink-secondary)" }}
          >
            Drop your lecture PDFs or note photos. Talk them through live with{" "}
            <span translate="no">Veko</span>, get quizzed as you go, and walk into
            your exam ready.
          </p>

          <div className="veko-enter veko-delay-2 mt-8">
            <DownloadButtons centered />
          </div>

          <div className="veko-enter veko-delay-3 mt-14 sm:mt-16">
            <HeroPhone />
          </div>
        </section>

        {/* Moment 1: Open-canvas asymmetric narrative (Notes -> Conversation) */}
        <section
          className="border-t"
          style={{ borderColor: "var(--color-border)" }}
        >
          <div className="mx-auto max-w-5xl px-5 sm:px-8 py-20 sm:py-28">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
              <div className="lg:col-span-6">
                <h2 className="text-3xl sm:text-4xl font-extrabold tracking-[-0.03em] leading-[1.08]">
                  Your notes, turned into a conversation.
                </h2>
                <p
                  className="mt-4 text-base sm:text-[17px] leading-relaxed"
                  style={{ color: "var(--color-ink-secondary)" }}
                >
                  Upload a slide deck or snap photos of handwritten pages.{" "}
                  <span translate="no">Veko</span> breaks them into short chapters,
                  explains them out loud, lets you cut in and ask “wait, why?”
                  anytime, and wraps each chapter with a clear Coach Review.
                </p>
              </div>

              {/* Clean desk-paper -> chapter breakdown visual (no cliché icon boxes) */}
              <div className="lg:col-span-6">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between px-1 pb-1 text-xs font-semibold">
                    <span>Biochemistry_Week4.pdf</span>
                    <span style={{ color: "var(--color-ink-tertiary)" }}>
                      18 pages · 3 chapters
                    </span>
                  </div>

                  {CHAPTER_PREVIEW.map((ch) => (
                    <div
                      key={ch.title}
                      className="flex items-center justify-between gap-4 rounded-2xl border px-4 py-3.5"
                      style={{
                        backgroundColor: "var(--color-surface)",
                        borderColor: ch.done
                          ? "rgba(5, 122, 85, 0.25)"
                          : "var(--color-border)",
                      }}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold tracking-tight truncate">
                          {ch.title}
                        </div>
                        <div
                          className="text-xs mt-0.5"
                          style={{
                            color: ch.done
                              ? "var(--color-brand)"
                              : "var(--color-ink-tertiary)",
                          }}
                        >
                          {ch.meta}
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: ch.done
                            ? "var(--color-brand)"
                            : "var(--color-surface-subtle)",
                          color: ch.done ? "#FFFFFF" : "transparent",
                        }}
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={3} />
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Moment 2: Full-bleed soft tinted band for real voice clips */}
        <section
          className="border-y"
          style={{
            backgroundColor: "var(--color-band)",
            borderColor: "var(--color-border)",
          }}
        >
          <div className="mx-auto max-w-5xl px-5 sm:px-8 py-20 sm:py-28">
            <VoicePreview />
          </div>
        </section>

        {/* Open-Canvas Closing CTA (zero wrapper box) */}
        <section className="mx-auto max-w-3xl px-5 sm:px-8 pt-20 pb-8 sm:pt-28 text-center">
          <img
            src="/images/veko-mascot.png"
            alt="Veko mascot"
            width={68}
            height={68}
            loading="lazy"
            className="w-[68px] h-[68px] mx-auto object-contain"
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
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
