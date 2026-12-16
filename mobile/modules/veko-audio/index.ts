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

export interface SamplePlaybackEndEvent {
  finished: boolean;
}

interface VekoAudioNativeModule {
  start(inputRate: number, outputRate: number): Promise<void>;
  stop(): Promise<void>;
  setMuted(muted: boolean): void;
  setSpeakerphone?(enabled: boolean): void;
  playPcmBase64(base64: string): void;
  flushPlayback(): void;
  playSamplePcmBase64?(base64: string, sampleRate: number): Promise<void>;
  stopSample?(): Promise<void>;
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
  addListener(
    eventName: 'onSamplePlaybackEnd',
    listener: (event: SamplePlaybackEndEvent) => void
  ): EventSubscription;
}

const NativeModule = requireOptionalNativeModule<VekoAudioNativeModule>('VekoAudio');

export const VekoAudio = {
  isAvailable: Boolean(NativeModule),
  hasSamplePlayer: Boolean(NativeModule && typeof NativeModule.playSamplePcmBase64 === 'function'),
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
  playSamplePcmBase64: async (base64: string, sampleRate = 16000): Promise<void> => {
    if (!NativeModule || typeof NativeModule.playSamplePcmBase64 !== 'function') {
      throw new Error('Playback-only sample player requires the updated Veko dev build.');
    }
    return NativeModule.playSamplePcmBase64(base64, sampleRate);
  },
  stopSample: async (): Promise<void> => {
    if (!NativeModule || typeof NativeModule.stopSample !== 'function') return;
    return NativeModule.stopSample();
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
  addSamplePlaybackEndListener: (
    listener: (event: SamplePlaybackEndEvent) => void
  ): EventSubscription | null => {
    if (!NativeModule) return null;
    try {
      return NativeModule.addListener('onSamplePlaybackEnd', listener);
    } catch {
      return null;
    }
  },
};
