import { useCallback, useEffect, useRef } from 'react';

import { TutorVibe } from '@/api/client';
import { VEKO_VOICE_SAMPLES } from '@/data/vekoVoiceSamples';
import { VekoAudio } from '../../../modules/veko-audio';

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Precomputed ITU-T G.711 mu-law -> signed 16-bit PCM lookup table
const MULAW_DECODE_TABLE = new Int16Array(256);
for (let i = 0; i < 256; i++) {
  const u = ~i & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  let sample = ((mantissa << 3) + 0x84) << exponent;
  sample -= 0x84;
  MULAW_DECODE_TABLE[i] = sign ? -sample : sample;
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const len = clean.length;
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array(Math.max(0, (len * 3) / 4 - pad));
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const e1 = B64_CHARS.indexOf(clean[i]);
    const e2 = B64_CHARS.indexOf(clean[i + 1]);
    const e3 = i + 2 < len ? B64_CHARS.indexOf(clean[i + 2]) : 0;
    const e4 = i + 3 < len ? B64_CHARS.indexOf(clean[i + 3]) : 0;
    const triplet = (e1 << 18) | (e2 << 12) | (e3 << 6) | e4;
    if (p < out.length) out[p++] = (triplet >> 16) & 255;
    if (p < out.length) out[p++] = (triplet >> 8) & 255;
    if (p < out.length) out[p++] = triplet & 255;
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (a << 16) | (b << 8) | c;
    out += B64_CHARS[(triplet >> 18) & 63];
    out += B64_CHARS[(triplet >> 12) & 63];
    out += i + 1 < bytes.length ? B64_CHARS[(triplet >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64_CHARS[triplet & 63] : '=';
  }
  return out;
}

const pcmB64Cache: Partial<Record<TutorVibe, string>> = {};

export function getSamplePcm16Base64(vibe: TutorVibe): string {
  const cached = pcmB64Cache[vibe];
  if (cached) return cached;
  const ulaw = base64ToBytes(VEKO_VOICE_SAMPLES[vibe].mulawBase64);
  const pcm = new Uint8Array(ulaw.length * 2);
  for (let i = 0; i < ulaw.length; i++) {
    const s = MULAW_DECODE_TABLE[ulaw[i]];
    pcm[i * 2] = s & 0xff;
    pcm[i * 2 + 1] = (s >> 8) & 0xff;
  }
  const b64 = bytesToBase64(pcm);
  pcmB64Cache[vibe] = b64;
  return b64;
}

export interface SamplePlayerController {
  /** True only when the installed native binary includes playback-only VekoAudio.playSamplePcmBase64. */
  canPlaySamples: boolean;
  play: (vibe: TutorVibe) => Promise<void>;
  stop: () => Promise<void>;
}

/**
 * Feature-detects native playback-only `VekoAudio.playSamplePcmBase64` (NO capture session,
 * NO microphone permission, honors iOS Silent Mode via .playback).
 * When the installed binary lacks `playSamplePcmBase64`, `canPlaySamples` is false so the UI
 * hides the Play pill cleanly without falling back to a WebView.
 */
export function useVekoSamplePlayer(onEnded?: () => void): SamplePlayerController {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const canPlaySamples = VekoAudio.hasSamplePlayer;

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!canPlaySamples) return;
    const sub = VekoAudio.addSamplePlaybackEndListener(() => {
      clearTimer();
      onEndedRef.current?.();
    });
    return () => {
      sub?.remove();
    };
  }, [canPlaySamples, clearTimer]);

  const stop = useCallback(async () => {
    clearTimer();
    if (canPlaySamples) {
      await VekoAudio.stopSample().catch(() => {});
    }
  }, [canPlaySamples, clearTimer]);

  const play = useCallback(
    async (vibe: TutorVibe) => {
      if (!canPlaySamples) return;
      clearTimer();
      const clip = VEKO_VOICE_SAMPLES[vibe];
      const pcmB64 = getSamplePcm16Base64(vibe);
      await VekoAudio.playSamplePcmBase64(pcmB64, clip.sampleRate);
      // Safety timer in case native end event is delayed
      timerRef.current = setTimeout(() => {
        onEndedRef.current?.();
      }, clip.durationMs + 600);
    },
    [canPlaySamples, clearTimer]
  );

  useEffect(() => {
    return () => {
      clearTimer();
      if (canPlaySamples) {
        VekoAudio.stopSample().catch(() => {});
      }
    };
  }, [canPlaySamples, clearTimer]);

  return { canPlaySamples, play, stop };
}
