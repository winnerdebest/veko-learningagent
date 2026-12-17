"use client";

import React, { useState } from "react";
import { Check, Mic, RotateCcw } from "lucide-react";

type Choice = null | "a" | "b";

export function HeroPhone() {
  const [choice, setChoice] = useState<Choice>(null);

  const vekoLine =
    choice === "a"
      ? "Spot on. Like water turning a turbine. Ready for Chapter 3?"
      : choice === "b"
      ? "Close. Think about what builds up across the inner membrane, then try again."
      : "Quick check from page 4. What actually makes ATP synthase spin?";

  return (
    <div className="mx-auto w-full max-w-[348px] sm:max-w-[372px]">
      {/* Realistic slim titanium-dark iPhone frame */}
      <div className="iphone-shell rounded-[46px] bg-[#141716] p-[11px]">
        <div
          className="relative overflow-hidden rounded-[36px] pb-5"
          style={{ backgroundColor: "#F2F2F7", color: "#0E1612" }}
        >
          {/* iOS Status Bar + Dynamic Island */}
          <div className="flex items-center justify-between px-6 pt-3 pb-2 text-[11px] font-semibold tracking-tight tabular-nums">
            <span>9:41</span>
            <div
              className="h-[22px] w-[86px] rounded-full bg-[#111312]"
              aria-hidden="true"
            />
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <svg width="14" height="10" viewBox="0 0 14 10" fill="currentColor">
                <rect x="0" y="6" width="2.4" height="4" rx="0.8" />
                <rect x="3.8" y="4" width="2.4" height="6" rx="0.8" />
                <rect x="7.6" y="2" width="2.4" height="8" rx="0.8" />
                <rect x="11.4" y="0" width="2.4" height="10" rx="0.8" />
              </svg>
              <svg width="20" height="10" viewBox="0 0 22 11" fill="none">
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
                <path
                  d="M20.3 3.7C21 4 21 7 20.3 7.3V3.7Z"
                  fill="currentColor"
                />
              </svg>
            </div>
          </div>

          {/* Active Study Session Header */}
          <div className="px-5 pt-2 pb-3 flex items-center justify-between">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6E7B74]">
                Bio 101 · Ch. 2 of 5
              </p>
              <p className="text-[14px] font-bold tracking-tight truncate">
                Cell Respiration &amp; ATP
              </p>
            </div>
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold shrink-0"
              style={{
                backgroundColor: "rgba(5, 122, 85, 0.11)",
                color: "#057A55",
              }}
            >
              <Mic className="w-3 h-3" aria-hidden="true" />
              <span>Live</span>
            </span>
          </div>

          {/* Veko Companion + Speech */}
          <div className="px-5 pt-2 flex flex-col items-center text-center">
            <div
              className="w-[74px] h-[74px] rounded-[24px] flex items-center justify-center transition-colors duration-200"
              style={{
                backgroundColor:
                  choice === "b"
                    ? "rgba(217, 119, 6, 0.13)"
                    : "rgba(5, 122, 85, 0.11)",
              }}
            >
              <img
                src="/images/veko-mascot.png"
                alt="Veko tutor companion"
                width={58}
                height={58}
                fetchPriority="high"
                className="veko-speaking w-[58px] h-[58px] object-contain"
              />
            </div>

            <div
              aria-live="polite"
              className="mt-3.5 w-full rounded-2xl bg-white px-4 py-3 text-left text-[13.5px] leading-[1.45] font-medium"
              style={{
                boxShadow: "0 1px 2px rgba(14, 22, 18, 0.05)",
                border: "1px solid rgba(14, 22, 18, 0.06)",
              }}
            >
              “{vekoLine}”
            </div>
          </div>

          {/* Interactive Pop Quiz Inside Phone */}
          <div className="px-5 mt-3 space-y-2" role="group" aria-label="Sample pop quiz">
            <button
              type="button"
              onClick={() => setChoice("a")}
              aria-pressed={choice === "a"}
              className="veko-pressable w-full flex items-center justify-between gap-2.5 rounded-2xl px-3.5 py-3 text-left text-[13px] font-semibold cursor-pointer"
              style={{
                backgroundColor:
                  choice === "a" ? "rgba(5, 122, 85, 0.11)" : "#FFFFFF",
                border:
                  choice === "a"
                    ? "1.5px solid #057A55"
                    : "1px solid rgba(14, 22, 18, 0.08)",
                color: choice === "a" ? "#057A55" : "#0E1612",
              }}
            >
              <span className="min-w-0">A. Proton gradient across the membrane</span>
              <span
                aria-hidden="true"
                className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors duration-150"
                style={{
                  backgroundColor: choice === "a" ? "#057A55" : "#EDF1EE",
                  color: choice === "a" ? "#FFFFFF" : "transparent",
                }}
              >
                <Check className="w-3 h-3" strokeWidth={3} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setChoice("b")}
              aria-pressed={choice === "b"}
              className="veko-pressable w-full flex items-center justify-between gap-2.5 rounded-2xl px-3.5 py-3 text-left text-[13px] font-medium cursor-pointer"
              style={{
                backgroundColor:
                  choice === "b" ? "rgba(217, 119, 6, 0.11)" : "#FFFFFF",
                border:
                  choice === "b"
                    ? "1.5px solid #D97706"
                    : "1px solid rgba(14, 22, 18, 0.08)",
                color: choice === "b" ? "#92400E" : "#4E5A54",
              }}
            >
              <span className="min-w-0">B. Direct glucose breakdown in cytosol</span>
              <span
                aria-hidden="true"
                className="w-5 h-5 rounded-full shrink-0"
                style={{
                  backgroundColor: choice === "b" ? "#D97706" : "#EDF1EE",
                }}
              />
            </button>
          </div>

          {/* Quiet Interactive Prompt / Reset Footer */}
          <div className="px-5 pt-3.5 flex items-center justify-between text-[11px] font-medium text-[#6E7B74]">
            <span>{choice ? "Try the other option or reset" : "Tap an answer to test Veko"}</span>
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
              <span className="flex items-center gap-[2.5px] h-3" aria-hidden="true">
                {[6, 11, 8, 12, 7].map((h, i) => (
                  <span
                    key={i}
                    className="wave-bar w-[2px] rounded-full bg-[#057A55]/70"
                    style={{ height: `${h}px`, animationDelay: `${i * 110}ms` }}
                  />
                ))}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
