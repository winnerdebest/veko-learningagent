import React, { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';

import { TutorVibe } from '@/api/client';
import { VEKO_VOICE_SAMPLES } from '@/data/vekoVoiceSamples';
import { VekoAudio } from '../../../modules/veko-audio';

const FallbackWebView = WebView as unknown as React.ComponentType<Record<string, unknown>>;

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

const pcmCache: Partial<Record<TutorVibe, Uint8Array>> = {};
const pcmB64Cache: Partial<Record<TutorVibe, string>> = {};
const wavB64Cache: Partial<Record<TutorVibe, string>> = {};

function getDecodedPcmBytes(vibe: TutorVibe): Uint8Array {
  const existing = pcmCache[vibe];
  if (existing) return existing;
  const ulaw = base64ToBytes(VEKO_VOICE_SAMPLES[vibe].mulawBase64);
  const pcm = new Uint8Array(ulaw.length * 2);
  for (let i = 0; i < ulaw.length; i++) {
    const s = MULAW_DECODE_TABLE[ulaw[i]];
    pcm[i * 2] = s & 0xff;
    pcm[i * 2 + 1] = (s >> 8) & 0xff;
  }
  pcmCache[vibe] = pcm;
  return pcm;
}

export function getSamplePcm16Base64(vibe: TutorVibe): string {
  const cached = pcmB64Cache[vibe];
  if (cached) return cached;
  const b64 = bytesToBase64(getDecodedPcmBytes(vibe));
  pcmB64Cache[vibe] = b64;
  return b64;
}

function getSampleWavBase64(vibe: TutorVibe): string {
  const cached = wavB64Cache[vibe];
  if (cached) return cached;
  const pcm = getDecodedPcmBytes(vibe);
  const sampleRate = VEKO_VOICE_SAMPLES[vibe].sampleRate || 16000;
  const wav = new Uint8Array(44 + pcm.length);
  const dv = new DataView(wav.buffer);
  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) wav[off + i] = str.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  dv.setUint32(4, 36 + pcm.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, 1, true); // Mono
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  writeStr(36, 'data');
  dv.setUint32(40, pcm.length, true);
  wav.set(pcm, 44);
  const b64 = bytesToBase64(wav);
  wavB64Cache[vibe] = b64;
  return b64;
}

const FALLBACK_HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><script>
var currentAudio = null;
function stopClip() {
  if (currentAudio) {
    try { currentAudio.pause(); currentAudio.currentTime = 0; } catch (e) {}
    currentAudio = null;
  }
}
function playWavB64(b64) {
  stopClip();
  try {
    var a = new Audio('data:audio/wav;base64,' + b64);
    currentAudio = a;
    a.onended = function() {
      currentAudio = null;
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage('ended');
    };
    a.onerror = function() {
      currentAudio = null;
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage('error');
    };
    var p = a.play();
    if (p && p.catch) {
      p.catch(function() {
        window.ReactNativeWebView && window.ReactNativeWebView.postMessage('blocked');
      });
    }
  } catch (e) {
    window.ReactNativeWebView && window.ReactNativeWebView.postMessage('error');
  }
}
</script></body></html>`;

export interface SamplePlayerController {
  play: (vibe: TutorVibe) => Promise<void>;
  stop: () => Promise<void>;
  usingNative: boolean;
  FallbackHost: React.ReactNode;
}

/**
 * Plays bundled 3-4s tutor voice previews WITHOUT microphone permission or capture sessions.
 * Primary: native playback-only `VekoAudio.playSamplePcmBase64` (honors iOS Silent Mode via .playback).
 * Last-resort fallback: hidden WebView WAV player ONLY when running on an older native binary
 * prior to the next iOS/Android build containing `playSamplePcmBase64`.
 */
export function useVekoSamplePlayer(onEnded?: () => void): SamplePlayerController {
  const webViewRef = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const usingNative = VekoAudio.hasSamplePlayer;

  const clearTimer = useCallback(() => {
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!usingNative) return;
    const sub = VekoAudio.addSamplePlaybackEndListener(() => {
      clearTimer();
      onEndedRef.current?.();
    });
    return () => {
      sub?.remove();
    };
  }, [usingNative, clearTimer]);

  const stop = useCallback(async () => {
    clearTimer();
    if (usingNative) {
      await VekoAudio.stopSample().catch(() => {});
    } else {
      webViewRef.current?.injectJavaScript('stopClip(); true;');
    }
  }, [usingNative, clearTimer]);

  const play = useCallback(
    async (vibe: TutorVibe) => {
      clearTimer();
      const clip = VEKO_VOICE_SAMPLES[vibe];
      if (usingNative) {
        const pcmB64 = getSamplePcm16Base64(vibe);
        await VekoAudio.playSamplePcmBase64(pcmB64, clip.sampleRate);
        // Safety fallback timer in case native event is dropped
        fallbackTimerRef.current = setTimeout(() => {
          onEndedRef.current?.();
        }, clip.durationMs + 600);
        return;
      }

      // Last-resort fallback on older dev binaries without native playSamplePcmBase64
      const wavB64 = getSampleWavBase64(vibe);
      webViewRef.current?.injectJavaScript(`playWavB64("${wavB64}"); true;`);
      fallbackTimerRef.current = setTimeout(() => {
        onEndedRef.current?.();
      }, clip.durationMs + 900);
    },
    [usingNative, clearTimer]
  );

  useEffect(() => {
    return () => {
      clearTimer();
      if (usingNative) {
        VekoAudio.stopSample().catch(() => {});
      }
    };
  }, [usingNative, clearTimer]);

  const FallbackHost = usingNative ? null : (
    <View pointerEvents="none" style={styles.hiddenHost}>
      <FallbackWebView
        ref={webViewRef}
        source={{ html: FALLBACK_HTML }}
        originWhitelist={['*']}
        javaScriptEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        onMessage={(ev: WebViewMessageEvent) => {
          const msg = ev.nativeEvent.data;
          if (msg === 'ended' || msg === 'error' || msg === 'blocked') {
            clearTimer();
            onEndedRef.current?.();
          }
        }}
      />
    </View>
  );

  return { play, stop, usingNative, FallbackHost };
}

const styles = StyleSheet.create({
  hiddenHost: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    left: -10,
    top: -10,
    overflow: 'hidden',
  },
});
