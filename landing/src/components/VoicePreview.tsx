"use client";

import React, { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { PhoneFrame } from "@/components/PhoneFrame";
import { TUTOR_VIBES, VibeId } from "@/lib/site";

const WAVE_HEIGHTS = [10, 20, 14, 26, 17, 24, 12, 22, 15, 11];

const DARK_ACCENTS: Record<
  VibeId,
  { glow: string; bright: string; edge: string; softBg: string; border: string }
> = {
  chill: {
    glow: "rgba(24, 199, 139, 0.24)",
    bright: "#18C78B",
    edge: "#0E8F63",
    softBg: "rgba(24, 199, 139, 0.14)",
    border: "rgba(24, 199, 139, 0.42)",
  },
  savage: {
    glow: "rgba(248, 113, 113, 0.22)",
    bright: "#F87171",
    edge: "#B91C1C",
    softBg: "rgba(248, 113, 113, 0.14)",
    border: "rgba(248, 113, 113, 0.42)",
  },
  brainrot: {
    glow: "rgba(245, 158, 11, 0.22)",
    bright: "#F59E0B",
    edge: "#B45309",
    softBg: "rgba(245, 158, 11, 0.15)",
    border: "rgba(245, 158, 11, 0.42)",
  },
};

export function VoicePreview() {
  const [selected, setSelected] = useState<VibeId>("chill");
  const [playingId, setPlayingId] = useState<VibeId | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const active = TUTOR_VIBES.find((v) => v.id === selected) || TUTOR_VIBES[0];
  const darkPalette = DARK_ACCENTS[active.id];
  const isPlaying = playingId === active.id;

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingId(null);
  };

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const playVibe = (id: VibeId) => {
    const item = TUTOR_VIBES.find((v) => v.id === id);
    if (!item) return;

    if (playingId === id) {
      stopAudio();
      return;
    }

    if (audioRef.current) {
      audioRef.current.pause();
    }

    const audio = new Audio(item.audioSrc);
    audioRef.current = audio;
    setSelected(id);
    setPlayingId(id);

    audio.onended = () => {
      setPlayingId((cur) => (cur === id ? null : cur));
    };
    audio.onerror = () => {
      setPlayingId((cur) => (cur === id ? null : cur));
    };
    audio.play().catch(() => {
      setPlayingId(null);
    });
  };

  const handleSelect = (id: VibeId) => {
    if (playingId && playingId !== id) {
      stopAudio();
    }
    setSelected(id);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = TUTOR_VIBES[(idx + 1) % TUTOR_VIBES.length];
      handleSelect(next.id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = TUTOR_VIBES[(idx - 1 + TUTOR_VIBES.length) % TUTOR_VIBES.length];
      handleSelect(prev.id);
    }
  };

  return (
    <div className="relative">
      {/* Dynamic ambient studio glow matching active persona */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-80 w-[90%] max-w-3xl rounded-full blur-3xl transition-colors duration-300"
        style={{ backgroundColor: darkPalette.glow }}
      />

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-12 items-center">
        {/* Left: Dark studio voice player */}
        <div className="lg:col-span-7">
          <p
            className="text-xs font-bold uppercase tracking-[0.14em]"
            style={{ color: darkPalette.bright }}
          >
            Real voice samples
          </p>
          <h2 className="mt-2.5 text-3xl sm:text-5xl font-extrabold tracking-[-0.035em] leading-[1.06] text-white">
            Hear how <span translate="no">Veko</span> talks you through it.
          </h2>
          <p className="mt-3.5 text-base leading-relaxed text-white/70 max-w-lg">
            Switch between Chill, Savage, and Brainrot anytime in the app. Tap play
            below to hear the actual voices.
          </p>

          {/* Vibe selector tabs */}
          <div
            className="mt-7 flex flex-wrap gap-2.5"
            role="tablist"
            aria-label="Tutor vibes"
          >
            {TUTOR_VIBES.map((vibe, idx) => {
              const isActive = vibe.id === selected;
              const pal = DARK_ACCENTS[vibe.id];
              return (
                <button
                  key={vibe.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelect(vibe.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className="veko-pressable rounded-full px-4 py-2 text-sm font-semibold cursor-pointer"
                  style={{
                    backgroundColor: isActive ? pal.bright : "rgba(255, 255, 255, 0.06)",
                    color: isActive ? "#061811" : "rgba(255, 255, 255, 0.78)",
                    border: isActive
                      ? `1px solid ${pal.bright}`
                      : "1px solid rgba(255, 255, 255, 0.12)",
                  }}
                >
                  {vibe.label}
                </button>
              );
            })}
          </div>

          {/* Dark glass audio console */}
          <div
            className="mt-6 rounded-3xl p-6 sm:p-7 transition-colors duration-200"
            style={{
              backgroundColor: "rgba(255, 255, 255, 0.05)",
              border: isPlaying
                ? `1.5px solid ${darkPalette.border}`
                : "1px solid rgba(255, 255, 255, 0.1)",
            }}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-colors duration-200"
                  style={{ backgroundColor: darkPalette.softBg }}
                >
                  <img
                    src="/images/veko-mascot.png"
                    alt=""
                    width={38}
                    height={38}
                    loading="lazy"
                    className={`w-9 h-9 object-contain ${isPlaying ? "veko-speaking" : ""}`}
                  />
                </div>
                <div>
                  <div className="text-sm font-bold text-white tracking-tight">
                    <span translate="no">Veko</span> · {active.label}
                  </div>
                  <div
                    className="text-xs font-medium"
                    style={{ color: darkPalette.bright }}
                  >
                    {active.tagline}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => playVibe(active.id)}
                aria-label={
                  isPlaying
                    ? `Pause ${active.label} voice sample`
                    : `Play ${active.label} voice sample`
                }
                className="veko-pressable inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold shrink-0 cursor-pointer"
                style={{
                  backgroundColor: darkPalette.bright,
                  color: "#061811",
                  boxShadow: `0 3px 0 0 ${darkPalette.edge}`,
                }}
              >
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                )}
                <span>{isPlaying ? "Playing" : "Hear Veko"}</span>
              </button>
            </div>

            <p
              aria-live="polite"
              className="mt-5 text-lg sm:text-xl font-medium leading-snug tracking-[-0.015em] text-white/95"
            >
              “{active.quote}”
            </p>

            <div
              className="mt-5 pt-4 border-t flex items-center justify-between gap-4"
              style={{ borderColor: "rgba(255, 255, 255, 0.1)" }}
            >
              <div className="flex items-center gap-1 h-6" aria-hidden="true">
                {WAVE_HEIGHTS.map((h, i) => (
                  <span
                    key={i}
                    className={
                      isPlaying ? "wave-bar w-[3px] rounded-full" : "w-[3px] rounded-full"
                    }
                    style={{
                      height: `${h}px`,
                      backgroundColor: darkPalette.bright,
                      opacity: isPlaying ? 0.95 : 0.35,
                      animationDelay: `${i * 80}ms`,
                    }}
                  />
                ))}
              </div>
              <span className="text-xs font-medium tabular-nums text-white/55">
                {isPlaying ? "Playing real sample…" : "4s audio preview"}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Real Dark-Mode Veko iOS App Screenshot */}
        <div className="lg:col-span-5 flex justify-center">
          <div className="w-full max-w-[274px] sm:max-w-[292px]">
            <PhoneFrame
              src="/screens/tutor-dark.png"
              alt="Veko dark mode Tutor Picker screen showing Chill, Savage, and Brainrot"
              className="iphone-shell"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
