"use client";

import React, { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { TUTOR_VIBES, VibeId } from "@/lib/site";

const WAVE_HEIGHTS = [10, 18, 13, 22, 16, 20, 11];

export function VoicePreview() {
  const [selected, setSelected] = useState<VibeId>("chill");
  const [playingId, setPlayingId] = useState<VibeId | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const active = TUTOR_VIBES.find((v) => v.id === selected) || TUTOR_VIBES[0];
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
      {/* Left: Editorial copy + clean vibe pills */}
      <div className="lg:col-span-5">
        <h2 className="text-3xl sm:text-4xl font-extrabold tracking-[-0.03em] leading-[1.08]">
          Pick a vibe that keeps you awake.
        </h2>
        <p
          className="mt-3.5 text-base leading-relaxed"
          style={{ color: "var(--color-ink-secondary)" }}
        >
          Switch anytime between Chill, Savage, and Brainrot. Tap play to hear how
          Veko sounds.
        </p>

        <div
          className="mt-6 flex flex-wrap gap-2"
          role="tablist"
          aria-label="Tutor vibes"
        >
          {TUTOR_VIBES.map((vibe, idx) => {
            const isActive = vibe.id === selected;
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
                  backgroundColor: isActive ? vibe.solid : "var(--color-surface)",
                  color: isActive ? "#FFFFFF" : "var(--color-ink-secondary)",
                  border: isActive
                    ? `1px solid ${vibe.solid}`
                    : "1px solid var(--color-border)",
                }}
              >
                {vibe.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Clean open speech showcase */}
      <div className="lg:col-span-7">
        <div
          className="rounded-3xl p-6 sm:p-8 transition-colors duration-200"
          style={{
            backgroundColor: "var(--color-surface)",
            border: isPlaying
              ? `1.5px solid ${active.solid}`
              : "1px solid var(--color-border)",
          }}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-colors duration-200"
                style={{ backgroundColor: active.softBg }}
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
                <div className="text-sm font-bold tracking-tight">
                  <span translate="no">Veko</span> · {active.label}
                </div>
                <div className="text-xs font-medium" style={{ color: active.text }}>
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
              className="veko-pressable inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold text-white shrink-0 cursor-pointer"
              style={{
                backgroundColor: active.solid,
                boxShadow: `0 3px 0 0 ${active.edge}`,
              }}
            >
              {isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              )}
              <span>{isPlaying ? "Playing" : "Play"}</span>
            </button>
          </div>

          <p
            aria-live="polite"
            className="mt-6 text-lg sm:text-xl font-medium leading-snug tracking-[-0.015em]"
          >
            “{active.quote}”
          </p>

          {/* Subtle live equalizer track */}
          <div
            className="mt-6 pt-5 border-t flex items-center justify-between gap-4"
            style={{ borderColor: "var(--color-border)" }}
          >
            <div className="flex items-center gap-1 h-5" aria-hidden="true">
              {WAVE_HEIGHTS.map((h, i) => (
                <span
                  key={i}
                  className={isPlaying ? "wave-bar w-[3px] rounded-full" : "w-[3px] rounded-full"}
                  style={{
                    height: `${h}px`,
                    backgroundColor: active.solid,
                    opacity: isPlaying ? 0.9 : 0.28,
                    animationDelay: `${i * 85}ms`,
                  }}
                />
              ))}
            </div>
            <span
              className="text-xs font-medium tabular-nums"
              style={{ color: "var(--color-ink-tertiary)" }}
            >
              {isPlaying ? "Playing real sample…" : "4s voice sample"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
