"use client";

import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2 } from "lucide-react";
import { TUTOR_VIBES, VibeId } from "@/lib/site";

const WAVE_HEIGHTS = [14, 24, 18, 30, 22, 28, 16, 26, 20, 14];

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

  const handleSelectVibe = (id: VibeId) => {
    if (playingId && playingId !== id) {
      stopAudio();
    }
    setSelected(id);
  };

  return (
    <div
      className="rounded-3xl border p-6 sm:p-8 transition-colors duration-200"
      style={{
        backgroundColor: "var(--color-surface)",
        borderColor: isPlaying ? active.solid : "var(--color-border)",
        boxShadow: "0 1px 2px rgba(15, 23, 20, 0.04)",
      }}
    >
      {/* 3-Vibe Segmented Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          className="inline-flex rounded-2xl p-1 gap-1"
          style={{ backgroundColor: "var(--color-surface-subtle)" }}
          role="tablist"
          aria-label="Tutor vibes"
        >
          {TUTOR_VIBES.map((vibe) => {
            const isActive = vibe.id === selected;
            return (
              <button
                key={vibe.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectVibe(vibe.id)}
                className="veko-pressable rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer"
                style={{
                  backgroundColor: isActive ? "var(--color-surface)" : "transparent",
                  color: isActive ? vibe.text : "var(--color-ink-secondary)",
                  boxShadow: isActive ? "0 1px 3px rgba(15, 23, 20, 0.08)" : "none",
                }}
              >
                {vibe.label}
              </button>
            );
          })}
        </div>

        <span
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
          style={{
            backgroundColor: active.softBg,
            color: active.text,
          }}
        >
          <Volume2 className="w-3.5 h-3.5" />
          {active.tagline}
        </span>
      </div>

      {/* Quote + Real Voice Sample Player */}
      <div className="mt-6 flex flex-col sm:flex-row sm:items-center gap-5">
        <div
          className="w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 transition-colors duration-200"
          style={{ backgroundColor: active.softBg }}
        >
          <img
            src="/images/veko-mascot.png"
            alt="Veko mascot"
            width={52}
            height={52}
            className="w-13 h-13 object-contain"
          />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-base sm:text-lg font-medium leading-snug tracking-tight">
            &ldquo;{active.quote}&rdquo;
          </p>
        </div>

        <button
          type="button"
          onClick={() => playVibe(active.id)}
          aria-label={isPlaying ? `Pause ${active.label} voice sample` : `Play ${active.label} voice sample`}
          className="veko-pressable inline-flex items-center justify-center gap-2.5 rounded-2xl px-5 py-3 text-sm font-semibold text-white shrink-0 cursor-pointer"
          style={{
            backgroundColor: active.solid,
            boxShadow: `0 3px 0 0 ${active.edge}`,
          }}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current" />
          )}
          <span>{isPlaying ? "Playing" : "Hear Veko"}</span>
          <span className="flex items-center gap-[3px] h-5 ml-0.5" aria-hidden="true">
            {WAVE_HEIGHTS.slice(0, 5).map((h, idx) => (
              <span
                key={idx}
                className={isPlaying ? "wave-bar w-[2.5px] rounded-full bg-white/90" : "w-[2.5px] rounded-full bg-white/55"}
                style={{
                  height: `${Math.round(h * 0.55)}px`,
                  animationDelay: `${idx * 90}ms`,
                }}
              />
            ))}
          </span>
        </button>
      </div>
    </div>
  );
}
