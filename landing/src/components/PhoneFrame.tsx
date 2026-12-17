import React from "react";

interface PhoneFrameProps {
  src: string;
  alt: string;
  priority?: boolean;
  darkBezel?: boolean;
  className?: string;
}

export function PhoneFrame({
  src,
  alt,
  priority = false,
  className = "",
}: PhoneFrameProps) {
  return (
    <div
      className={`relative rounded-[44px] bg-[#121614] p-[10px] select-none ${className}`}
    >
      <div className="relative overflow-hidden rounded-[34px] bg-[#0B0D0C]">
        {/* Dynamic Island pill seated cleanly between 9:41 and 5G 100% */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[9px] left-1/2 -translate-x-1/2 z-10 h-[18px] w-[72px] rounded-full bg-[#0C0F0E]"
        />
        <img
          src={src}
          alt={alt}
          width={390}
          height={844}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          className="block w-full h-auto"
        />
      </div>
    </div>
  );
}
