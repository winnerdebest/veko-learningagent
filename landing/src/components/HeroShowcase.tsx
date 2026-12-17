"use client";

import React from "react";
import { FileText, Mic } from "lucide-react";
import { HeroPhone } from "@/components/HeroPhone";
import { PhoneFrame } from "@/components/PhoneFrame";

export function HeroShowcase() {
  return (
    <div className="relative mx-auto max-w-5xl pt-2 pb-4">
      {/* Grounded emerald ambient floor shadow under the 3 phones */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 bottom-2 -translate-x-1/2 h-28 w-[84%] max-w-2xl rounded-full blur-3xl"
        style={{ backgroundColor: "rgba(5, 122, 85, 0.18)" }}
      />

      {/* Floating ambient product-context pills (desktop only, instant clarity) */}
      <div
        aria-hidden="true"
        className="float-slow hidden lg:flex items-center gap-2.5 absolute -left-2 top-16 z-30 rounded-2xl border px-3.5 py-2.5 backdrop-blur-md"
        style={{
          backgroundColor: "rgba(255, 255, 255, 0.88)",
          borderColor: "var(--color-border-strong)",
          boxShadow: "0 12px 30px -14px rgba(13, 22, 18, 0.2)",
        }}
      >
        <span
          className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
          style={{
            backgroundColor: "var(--color-brand-soft)",
            color: "var(--color-brand)",
          }}
        >
          <FileText className="w-3.5 h-3.5" />
        </span>
        <div className="text-left">
          <div className="text-xs font-bold leading-tight">Bio_Ch4_Notes.pdf</div>
          <div className="text-[10.5px]" style={{ color: "var(--color-ink-tertiary)" }}>
            5 chapters ready
          </div>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="float-slow-alt hidden lg:flex items-center gap-2.5 absolute -right-2 bottom-24 z-30 rounded-2xl border px-3.5 py-2.5 backdrop-blur-md"
        style={{
          backgroundColor: "rgba(255, 255, 255, 0.88)",
          borderColor: "var(--color-border-strong)",
          boxShadow: "0 12px 30px -14px rgba(13, 22, 18, 0.2)",
        }}
      >
        <span
          className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
          style={{
            backgroundColor: "var(--color-brand-soft)",
            color: "var(--color-brand)",
          }}
        >
          <Mic className="w-3.5 h-3.5" />
        </span>
        <div className="text-left">
          <div className="text-xs font-bold leading-tight">“Wait, why does that spin?”</div>
          <div className="text-[10.5px]" style={{ color: "var(--color-ink-tertiary)" }}>
            Interrupt anytime
          </div>
        </div>
      </div>

      <div className="relative flex items-center justify-center">
        {/* Left Angled Real App Screenshot: Tutor Picker (slightly smaller so center stands proudest) */}
        <div className="hero-fan-left hidden md:block w-[228px] lg:w-[248px] -mr-8 z-10">
          <div className="iphone-fan-left">
            <PhoneFrame
              src="/screens/tutor-light.png"
              alt="Veko Pick Your Tutor screen showing Chill, Savage, and Brainrot vibes"
              priority
              className="iphone-shell-side"
            />
          </div>
        </div>

        {/* Center Upright Tall Interactive Hero iPhone (tallest & foregrounded) */}
        <div className="relative z-20 w-full max-w-[310px] sm:max-w-[322px]">
          <HeroPhone />
        </div>

        {/* Right Angled Real App Screenshot: Coach Recap */}
        <div className="hero-fan-right hidden md:block w-[228px] lg:w-[248px] -ml-8 z-10">
          <div className="iphone-fan-right">
            <PhoneFrame
              src="/screens/recap-light.png"
              alt="Veko Chapter Coach Recap showing 80% score, Next Focus, and Takeaways"
              priority
              className="iphone-shell-side"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
