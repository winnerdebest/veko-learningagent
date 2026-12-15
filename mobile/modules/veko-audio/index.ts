import { requireOptionalNativeModule, EventSubscription } from 'expo-modules-core';

export interface AudioChunkEvent {
  base64: string;
  rms: number;
  isPlaying?: boolean;
  loudspeaker?: boolean;
}

export interface AudioDebugEvent {
  message: string;
}

export interface AudioPlaybackStateEvent {
  playing: boolean;
}

interface VekoAudioNativeModule {
  start(inputRate: number, outputRate: number): Promise<void>;
  stop(): Promise<void>;
  setMuted(muted: boolean): void;
  setSpeakerphone?(enabled: boolean): void;
  playPcmBase64(base64: string): void;
  flushPlayback(): void;
  addListener(
    eventName: 'onAudioChunk',
    listener: (event: AudioChunkEvent) => void
  ): EventSubscription;
  addListener(
    eventName: 'onAudioDebug',
    listener: (event: AudioDebugEvent) => void
  ): EventSubscription;
  addListener(
    eventName: 'onPlaybackState',
    listener: (event: AudioPlaybackStateEvent) => void
  ): EventSubscription;
}

const NativeModule = requireOptionalNativeModule<VekoAudioNativeModule>('VekoAudio');

export const VekoAudio = {
  isAvailable: Boolean(NativeModule),
  start: async (inputRate = 16000, outputRate = 24000): Promise<void> => {
    if (!NativeModule) {
      throw new Error('VekoAudio native module requires the Veko Custom Dev Build.');
    }
    return NativeModule.start(inputRate, outputRate);
  },
  stop: async (): Promise<void> => {
    if (!NativeModule) return;
    return NativeModule.stop();
  },
  setMuted: (muted: boolean): void => {
    NativeModule?.setMuted(muted);
  },
  setSpeakerphone: (enabled: boolean): void => {
    try {
      NativeModule?.setSpeakerphone?.(enabled);
    } catch {
      // Safe no-op on older dev APK prior to native rebuild
    }
  },
  playPcmBase64: (base64: string): void => {
    NativeModule?.playPcmBase64(base64);
  },
  flushPlayback: (): void => {
    NativeModule?.flushPlayback();
  },
  addAudioChunkListener: (
    listener: (event: AudioChunkEvent) => void
  ): EventSubscription | null => {
    if (!NativeModule) return null;
    return NativeModule.addListener('onAudioChunk', listener);
  },
  addDebugListener: (
    listener: (event: AudioDebugEvent) => void
  ): EventSubscription | null => {
    if (!NativeModule) return null;
    try {
      return NativeModule.addListener('onAudioDebug', listener);
    } catch {
      return null;
    }
  },
  addPlaybackStateListener: (
    listener: (event: AudioPlaybackStateEvent) => void
  ): EventSubscription | null => {
    if (!NativeModule) return null;
    try {
      return NativeModule.addListener('onPlaybackState', listener);
    } catch {
      return null;
    }
  },
};
