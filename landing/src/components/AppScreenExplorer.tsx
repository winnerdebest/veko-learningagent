"use client";

import React, { useState } from "react";
import { PhoneFrame } from "@/components/PhoneFrame";

interface ScreenStep {
  id: string;
  label: string;
  headline: string;
  body: string;
  image: string;
  alt: string;
  accent: string;
}

const APP_SCREENS: ScreenStep[] = [
  {
    id: "upload",
    label: "Drop your notes",
    headline: "PDFs and note photos, chapterized in seconds.",
    body: "Snap photos of handwritten pages or drop a lecture PDF. Veko turns them into focused chapters ready to talk through.",
    image: "/screens/upload-ready.png",
    alt: "Veko upload sheet showing CS 201 Algorithms & Trees ready with 4 chapters prepared",
    accent: "#057A55",
  },
  {
    id: "vibe",
    label: "Pick your vibe",
    headline: "A tutor that matches how you actually study.",
    body: "Choose Chill for patient explanations, Savage for sharp exam focus, or Brainrot for fast analogies that stick.",
    image: "/screens/tutor-light.png",
    alt: "Veko tutor picker showing Chill Study Buddy, Savage Tutor, and Brainrot ELI5",
    accent: "#C81E1E",
  },
  {
    id: "quiz",
    label: "Pop quizzes",
    headline: "Active recall built straight into the flow.",
    body: "Veko checks whether it actually clicked with quick multiple-choice and voice questions, then explains any miss right away.",
    image: "/screens/quiz-light.png",
    alt: "Veko quiz screen asking time complexity of binary search with immediate feedback",
    accent: "#057A55",
  },
  {
    id: "recap",
    label: "Coach recap",
    headline: "Walk away knowing what to tighten up next.",
    body: "Every chapter wraps with your score, what went right, and the exact gap to review before exam day.",
    image: "/screens/recap-light.png",
    alt: "Veko Coach Recap showing 80% quiz score, 7m study time, Next Focus, and Takeaways",
    accent: "#057A55",
  },
];

export function AppScreenExplorer() {
  const [activeId, setActiveId] = useState<string>(APP_SCREENS[0].id);
  const current = APP_SCREENS.find((s) => s.id === activeId) || APP_SCREENS[0];

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      setActiveId(APP_SCREENS[(idx + 1) % APP_SCREENS.length].id);
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveId(APP_SCREENS[(idx - 1 + APP_SCREENS.length) % APP_SCREENS.length].id);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
      {/* Left: Interactive screen selector list */}
      <div className="lg:col-span-6">
        <p
          className="text-xs font-bold uppercase tracking-[0.14em]"
          style={{ color: "var(--color-brand)" }}
        >
          Inside <span translate="no">Veko</span>
        </p>
        <h2 className="mt-2.5 text-3xl sm:text-4xl font-extrabold tracking-[-0.03em] leading-[1.08]">
          Built to feel calm, fast, and impossible to zone out on.
        </h2>

        <div
          className="mt-8 space-y-2"
          role="tablist"
          aria-label="Veko app screens"
        >
          {APP_SCREENS.map((step, idx) => {
            const isActive = step.id === activeId;
            return (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveId(step.id)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                className="veko-pressable w-full text-left rounded-2xl px-5 py-4 cursor-pointer"
                style={{
                  backgroundColor: isActive ? "var(--color-surface)" : "transparent",
                  border: isActive
                    ? "1px solid var(--color-border-strong)"
                    : "1px solid transparent",
                  boxShadow: isActive
                    ? "0 8px 24px -14px rgba(13, 22, 18, 0.14)"
                    : "none",
                }}
              >
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0 transition-colors duration-200"
                    style={{
                      backgroundColor: isActive
                        ? step.accent
                        : "var(--color-border-strong)",
                    }}
                  />
                  <span className="font-display text-base font-bold tracking-tight">
                    {step.label}
                  </span>
                </div>
                {isActive ? (
                  <p
                    className="mt-2 pl-5 text-sm leading-relaxed"
                    style={{ color: "var(--color-ink-secondary)" }}
                  >
                    {step.body}
                  </p>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Tinted studio pedestal holding the live real iPhone screenshot */}
      <div className="lg:col-span-6">
        <div
          className="relative overflow-hidden rounded-[32px] border px-6 py-10 sm:px-10 sm:py-12 flex flex-col items-center"
          style={{
            backgroundColor: "#EBF3EE",
            borderColor: "var(--color-border)",
            backgroundImage:
              "radial-gradient(circle at 50% 45%, rgba(18, 184, 129, 0.16), transparent 68%)",
          }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 veko-dot-grid opacity-70"
          />

          <div
            key={current.id}
            className="screen-swap relative z-10 w-full max-w-[280px] sm:max-w-[298px]"
          >
            <PhoneFrame
              src={current.image}
              alt={current.alt}
              className="iphone-shell"
            />
          </div>

          <p
            aria-live="polite"
            className="relative z-10 mt-6 text-center text-xs font-semibold max-w-xs"
            style={{ color: "var(--color-ink-secondary)" }}
          >
            {current.headline}
          </p>
        </div>
      </div>
    </div>
  );
}
