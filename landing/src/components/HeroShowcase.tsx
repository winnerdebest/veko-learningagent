"use client";

import React from "react";
import { HeroPhone } from "@/components/HeroPhone";
import { PhoneFrame } from "@/components/PhoneFrame";

export function HeroShowcase() {
  return (
    <div className="relative mx-auto max-w-5xl pt-4 pb-2">
      {/* Grounded emerald ambient floor shadow under the 3 phones */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 bottom-2 -translate-x-1/2 h-24 w-[82%] max-w-2xl rounded-full blur-3xl"
        style={{ backgroundColor: "rgba(5, 122, 85, 0.16)" }}
      />

      <div className="relative flex items-center justify-center">
        {/* Left Angled Real App Screenshot: Tutor Picker */}
        <div className="hidden md:block w-[248px] lg:w-[272px] -mr-9 translate-y-6 -rotate-[6deg] z-10 iphone-fan-left">
          <PhoneFrame
            src="/screens/tutor-light.png"
            alt="Veko Pick Your Tutor screen showing Chill, Savage, and Brainrot vibes"
            priority
            className="iphone-shell-side"
          />
        </div>

        {/* Center Upright Interactive Hero iPhone */}
        <div className="relative z-20 w-full max-w-[332px] sm:max-w-[352px]">
          <HeroPhone />
        </div>

        {/* Right Angled Real App Screenshot: Coach Recap */}
        <div className="hidden md:block w-[248px] lg:w-[272px] -ml-9 translate-y-6 rotate-[6deg] z-10 iphone-fan-right">
          <PhoneFrame
            src="/screens/recap-light.png"
            alt="Veko Chapter Coach Recap showing 80% score, Next Focus, and Takeaways"
            priority
            className="iphone-shell-side"
          />
        </div>
      </div>
    </div>
  );
}
