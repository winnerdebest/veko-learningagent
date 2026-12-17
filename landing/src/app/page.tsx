import React from "react";
import { Check, FileText, Mic, Sparkles } from "lucide-react";
import { DownloadButtons } from "@/components/DownloadButtons";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { VoicePreview } from "@/components/VoicePreview";

const STEPS = [
  {
    num: "01",
    icon: FileText,
    title: "Upload your notes",
    body: "Drop a lecture PDF or snap photos of your pages. Veko breaks them into clear study chapters.",
  },
  {
    num: "02",
    icon: Mic,
    title: "Talk it out live",
    body: "Listen, interrupt anytime, and ask why until every concept actually clicks.",
  },
  {
    num: "03",
    icon: Sparkles,
    title: "Lock it in with quizzes",
    body: "Answer quick pop quizzes out loud or by tap, then get a short Coach Review after each chapter.",
  },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />

      <main className="flex-1">
        {/* Hero */}
        <section
          id="download"
          className="mx-auto max-w-5xl px-5 sm:px-8 pt-14 pb-16 sm:pt-20 sm:pb-24"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            <div className="lg:col-span-7">
              <div
                className="veko-enter inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold"
                style={{
                  backgroundColor: "var(--color-surface)",
                  borderColor: "var(--color-border)",
                  color: "var(--color-brand)",
                }}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: "var(--color-brand-bright)" }}
                />
                <span>Live Voice Tutor for Your Notes</span>
              </div>

              <h1 className="veko-enter veko-delay-1 mt-5 text-4xl sm:text-6xl font-extrabold tracking-[-0.035em] leading-[1.05]">
                Study out loud with Veko.
              </h1>

              <p
                className="veko-enter veko-delay-2 mt-5 text-base sm:text-lg leading-relaxed max-w-lg"
                style={{ color: "var(--color-ink-secondary)" }}
              >
                Drop your lecture PDFs or note photos. Talk them through live, get
                quizzed on what matters, and actually remember it for exam day.
              </p>

              <div className="veko-enter veko-delay-3 mt-8">
                <DownloadButtons />
              </div>
            </div>

            {/* Minimalist Live Session Preview Card */}
            <div className="lg:col-span-5 veko-enter veko-delay-2">
              <div
                className="rounded-[28px] border p-5 sm:p-6"
                style={{
                  backgroundColor: "var(--color-surface)",
                  borderColor: "var(--color-border)",
                  boxShadow:
                    "0 20px 50px -24px rgba(15, 23, 20, 0.16), 0 1px 2px rgba(15, 23, 20, 0.05)",
                }}
              >
                {/* Top Chapter Pill */}
                <div className="flex items-center justify-between gap-2 pb-4 border-b" style={{ borderColor: "var(--color-border)" }}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: "var(--color-brand-soft)", color: "var(--color-brand)" }}
                    >
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">
                        Cell Signaling &amp; ATP.pdf
                      </div>
                      <div className="text-[11px]" style={{ color: "var(--color-ink-tertiary)" }}>
                        Chapter 2 of 5 · Live voice
                      </div>
                    </div>
                  </div>
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                    style={{
                      backgroundColor: "var(--color-brand-soft)",
                      color: "var(--color-brand)",
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: "var(--color-brand-bright)" }}
                    />
                    Live
                  </span>
                </div>

                {/* Veko Speaking Bubble */}
                <div className="mt-5 flex items-start gap-3">
                  <div
                    className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: "var(--color-brand-soft)" }}
                  >
                    <img
                      src="/images/veko-mascot.png"
                      alt="Veko speaking"
                      width={36}
                      height={36}
                      className="w-9 h-9 object-contain"
                    />
                  </div>
                  <div
                    className="rounded-2xl rounded-tl-md px-4 py-3 text-[13.5px] leading-relaxed"
                    style={{ backgroundColor: "var(--color-surface-subtle)" }}
                  >
                    Before we move on, quick check from page 4. What actually drives
                    ATP synthase to spin?
                  </div>
                </div>

                {/* Quick Quiz Card */}
                <div className="mt-4 space-y-2">
                  <div
                    className="flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold"
                    style={{
                      backgroundColor: "var(--color-brand-soft)",
                      borderColor: "var(--color-brand)",
                      color: "var(--color-brand)",
                    }}
                  >
                    <span>A. Proton gradient across the inner membrane</span>
                    <span
                      className="w-5 h-5 rounded-full flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: "var(--color-brand)" }}
                    >
                      <Check className="w-3 h-3" strokeWidth={3} />
                    </span>
                  </div>
                  <div
                    className="rounded-xl border px-3.5 py-2.5 text-xs"
                    style={{
                      borderColor: "var(--color-border)",
                      color: "var(--color-ink-secondary)",
                    }}
                  >
                    B. Direct glucose breakdown in the cytosol
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section className="mx-auto max-w-5xl px-5 sm:px-8 py-10 sm:py-14">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.num}
                  className="rounded-3xl border p-6"
                  style={{
                    backgroundColor: "var(--color-surface)",
                    borderColor: "var(--color-border)",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center"
                      style={{
                        backgroundColor: "var(--color-brand-soft)",
                        color: "var(--color-brand)",
                      }}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <span
                      className="text-xs font-bold tabular-nums"
                      style={{ color: "var(--color-ink-tertiary)" }}
                    >
                      {step.num}
                    </span>
                  </div>

                  <h2 className="mt-5 text-lg font-bold tracking-tight">
                    {step.title}
                  </h2>
                  <p
                    className="mt-2 text-sm leading-relaxed"
                    style={{ color: "var(--color-ink-secondary)" }}
                  >
                    {step.body}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Hear Veko (Interactive Voice Switcher) */}
        <section className="mx-auto max-w-5xl px-5 sm:px-8 py-10 sm:py-16">
          <div className="max-w-xl mb-6">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.025em]">
              Pick the vibe that keeps you awake.
            </h2>
            <p
              className="mt-2 text-sm sm:text-base"
              style={{ color: "var(--color-ink-secondary)" }}
            >
              Switch anytime between Chill, Savage, and Brainrot. Tap below to hear
              each voice.
            </p>
          </div>
          <VoicePreview />
        </section>

        {/* Simple Closing CTA */}
        <section className="mx-auto max-w-5xl px-5 sm:px-8 pt-6 pb-8">
          <div
            className="rounded-3xl border px-6 py-10 sm:px-12 sm:py-14 text-center"
            style={{
              backgroundColor: "var(--color-surface)",
              borderColor: "var(--color-border)",
            }}
          >
            <img
              src="/images/veko-mascot.png"
              alt="Veko mascot"
              width={64}
              height={64}
              className="w-16 h-16 mx-auto object-contain"
            />
            <h2 className="mt-4 text-2xl sm:text-3xl font-extrabold tracking-[-0.025em]">
              Stop re-reading the same page.
            </h2>
            <p
              className="mt-2 text-sm sm:text-base max-w-md mx-auto"
              style={{ color: "var(--color-ink-secondary)" }}
            >
              Start free on iPhone with your own notes.
            </p>
            <div className="mt-7">
              <DownloadButtons centered />
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
