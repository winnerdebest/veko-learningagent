"use client";

import React, { useEffect, useState } from "react";
import { Check, Mic, MicOff, PhoneOff, RotateCcw } from "lucide-react";

type Choice = null | "a" | "b";

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function HeroPhone() {
  const [choice, setChoice] = useState<Choice>(null);
  const [elapsed, setElapsed] = useState(134); // starts at 02:14

  useEffect(() => {
    const id = setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const vekoLine =
    choice === "a"
      ? "Spot on. Like water turning a turbine. Ready for Chapter 3?"
      : choice === "b"
      ? "Close. Think about what builds up across the inner membrane, then try again."
      : "Quick check from page 4. What actually makes ATP synthase spin?";

  const isCorrect = choice === "a";
  const isWrong = choice === "b";

  return (
    <div className="mx-auto w-full max-w-[310px] sm:max-w-[322px]">
      {/* Authentic iPhone 16 Pro tall proportions matching the flanking screens */}
      <div className="iphone-shell rounded-[48px] bg-[#121614] p-[11px]">
        <div
          className="relative flex flex-col justify-between overflow-hidden rounded-[38px] aspect-[390/820]"
          style={{ backgroundColor: "#F2F2F7", color: "#0D1612" }}
        >
          {/* Top section: Status bar + Live Call Header */}
          <div>
            {/* iOS Status Bar + Dynamic Island */}
            <div className="flex items-center justify-between px-6 pt-3 pb-1.5 text-[11px] font-semibold tracking-tight tabular-nums">
              <span>9:41</span>
              <div
                className="h-[22px] w-[82px] rounded-full bg-[#0C0F0E]"
                aria-hidden="true"
              />
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <svg width="13" height="9" viewBox="0 0 14 10" fill="currentColor">
                  <rect x="0" y="6" width="2.4" height="4" rx="0.8" />
                  <rect x="3.8" y="4" width="2.4" height="6" rx="0.8" />
                  <rect x="7.6" y="2" width="2.4" height="8" rx="0.8" />
                  <rect x="11.4" y="0" width="2.4" height="10" rx="0.8" />
                </svg>
                <svg width="19" height="9" viewBox="0 0 22 11" fill="none">
                  <rect
                    x="0.75"
                    y="1"
                    width="18"
                    height="9"
                    rx="2.4"
                    stroke="currentColor"
                    strokeWidth="1.3"
                  />
                  <rect x="2.6" y="2.8" width="14.3" height="5.4" rx="1.2" fill="currentColor" />
                  <path d="M20.3 3.7C21 4 21 7 20.3 7.3V3.7Z" fill="currentColor" />
                </svg>
              </div>
            </div>

            {/* Active Study Call Top Bar */}
            <div className="px-5 pt-2.5 pb-1 flex items-center justify-between gap-2">
              <div className="min-w-0 text-left">
                <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#687770]">
                  Bio 101 · Ch. 2 of 5
                </p>
                <p className="text-[14.5px] font-bold tracking-tight truncate">
                  Cell Respiration &amp; ATP
                </p>
              </div>
              <div
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums shrink-0"
                style={{
                  backgroundColor: "rgba(5, 122, 85, 0.11)",
                  color: "#057A55",
                }}
              >
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-[#0FA974]"
                />
                <span>{formatClock(elapsed)}</span>
              </div>
            </div>

            {/* Chapter Progress Hairline */}
            <div className="px-5 pt-2">
              <div className="h-[3.5px] w-full rounded-full bg-black/8 overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: isCorrect ? "74%" : "58%",
                    backgroundColor: "#057A55",
                  }}
                />
              </div>
            </div>
          </div>

          {/* Middle section: Live Veko Orb with Voice Ripple Rings + Spoken Line */}
          <div className="px-5 flex flex-col items-center text-center">
            <div className="relative flex items-center justify-center w-[112px] h-[112px]">
              {/* Soft expanding voice ripple rings */}
              <span
                aria-hidden="true"
                className="voice-ring absolute inset-2 rounded-full border-2"
                style={{
                  borderColor: isWrong
                    ? "rgba(217, 119, 6, 0.35)"
                    : "rgba(15, 169, 116, 0.38)",
                }}
              />
              <span
                aria-hidden="true"
                className="voice-ring-delay absolute inset-2 rounded-full border-2"
                style={{
                  borderColor: isWrong
                    ? "rgba(217, 119, 6, 0.25)"
                    : "rgba(15, 169, 116, 0.26)",
                }}
              />
              <div
                className="relative z-10 w-[82px] h-[82px] rounded-[28px] flex items-center justify-center transition-colors duration-200"
                style={{
                  backgroundColor: isWrong
                    ? "rgba(217, 119, 6, 0.14)"
                    : "rgba(15, 169, 116, 0.14)",
                }}
              >
                <img
                  src="/images/veko-mascot.png"
                  alt="Veko speaking live"
                  width={64}
                  height={64}
                  fetchPriority="high"
                  className="veko-speaking w-[64px] h-[64px] object-contain"
                />
              </div>
            </div>

            {/* Speaking status + waveform */}
            <div className="mt-1 flex items-center gap-2 text-[11px] font-semibold text-[#057A55]">
              <span>{isCorrect ? "Veko is celebrating" : "Veko is speaking"}</span>
              <span className="flex items-center gap-[2.5px] h-3" aria-hidden="true">
                {[5, 11, 7, 12, 6].map((h, i) => (
                  <span
                    key={i}
                    className="wave-bar w-[2px] rounded-full bg-[#057A55]"
                    style={{ height: `${h}px`, animationDelay: `${i * 100}ms` }}
                  />
                ))}
              </span>
            </div>

            {/* Spoken caption card */}
            <div
              aria-live="polite"
              className="mt-3 w-full rounded-2xl bg-white px-4 py-3 text-left text-[13px] leading-[1.45] font-medium"
              style={{
                boxShadow: "0 2px 6px rgba(13, 22, 18, 0.05)",
                border: "1px solid rgba(13, 22, 18, 0.06)",
              }}
            >
              “{vekoLine}”
            </div>

            {/* Interactive Pop Quiz */}
            <div
              className="mt-3 w-full space-y-2"
              role="group"
              aria-label="Interactive sample quiz"
            >
              <button
                type="button"
                onClick={() => setChoice("a")}
                aria-pressed={isCorrect}
                className="veko-pressable w-full flex items-center justify-between gap-2.5 rounded-2xl px-3.5 py-3 text-left text-[12.5px] font-semibold cursor-pointer"
                style={{
                  backgroundColor: isCorrect ? "rgba(5, 122, 85, 0.11)" : "#FFFFFF",
                  border: isCorrect
                    ? "1.5px solid #057A55"
                    : "1px solid rgba(13, 22, 18, 0.08)",
                  color: isCorrect ? "#057A55" : "#0D1612",
                }}
              >
                <span className="min-w-0">A. Proton gradient across membrane</span>
                <span
                  aria-hidden="true"
                  className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors duration-150"
                  style={{
                    backgroundColor: isCorrect ? "#057A55" : "#EAEFED",
                    color: isCorrect ? "#FFFFFF" : "transparent",
                  }}
                >
                  <Check className="w-3 h-3" strokeWidth={3} />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setChoice("b")}
                aria-pressed={isWrong}
                className="veko-pressable w-full flex items-center justify-between gap-2.5 rounded-2xl px-3.5 py-3 text-left text-[12.5px] font-medium cursor-pointer"
                style={{
                  backgroundColor: isWrong ? "rgba(217, 119, 6, 0.11)" : "#FFFFFF",
                  border: isWrong
                    ? "1.5px solid #D97706"
                    : "1px solid rgba(13, 22, 18, 0.08)",
                  color: isWrong ? "#92400E" : "#48564F",
                }}
              >
                <span className="min-w-0">B. Direct glucose breakdown</span>
                <span
                  aria-hidden="true"
                  className="w-5 h-5 rounded-full shrink-0"
                  style={{
                    backgroundColor: isWrong ? "#D97706" : "#EAEFED",
                  }}
                />
              </button>
            </div>
          </div>

          {/* Bottom section: Authentic Live Voice Call Dock */}
          <div className="px-5 pb-4 pt-2">
            <div className="mb-2.5 flex items-center justify-between px-1 text-[10.5px] font-medium text-[#687770]">
              <span>{choice ? "Try the other option" : "Tap A or B to test Veko"}</span>
              {choice ? (
                <button
                  type="button"
                  onClick={() => setChoice(null)}
                  className="inline-flex items-center gap-1 font-semibold text-[#057A55] cursor-pointer hover:underline underline-offset-2"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              ) : (
                <span>Or say “wait, why?”</span>
              )}
            </div>

            <div
              className="flex items-center justify-between rounded-2xl bg-white px-3 py-2.5"
              style={{
                border: "1px solid rgba(13, 22, 18, 0.07)",
                boxShadow: "0 4px 14px -6px rgba(13, 22, 18, 0.1)",
              }}
            >
              <span
                aria-hidden="true"
                className="w-9 h-9 rounded-full bg-[#F2F4F3] flex items-center justify-center text-[#525D58]"
              >
                <MicOff className="w-4 h-4" />
              </span>

              <span
                aria-hidden="true"
                className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-[11.5px] font-semibold text-white"
                style={{ backgroundColor: "#057A55" }}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Hold to interrupt</span>
              </span>

              <span
                aria-hidden="true"
                className="w-9 h-9 rounded-full bg-[#FEE2E2] flex items-center justify-center text-[#C81E1E]"
              >
                <PhoneOff className="w-4 h-4" />
              </span>
            </div>

            {/* iOS Home Indicator */}
            <div
              aria-hidden="true"
              className="mx-auto mt-3 h-[4px] w-24 rounded-full bg-black/20"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
