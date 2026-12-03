import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { TutorVibe } from '@/api/client';

const ORB_PALETTES: Record<TutorVibe, { core: string; mid: string; outer: string }> = {
  chill: { core: '#18C78B', mid: '#34D399', outer: '#0FA974' },
  savage: { core: '#EF4444', mid: '#F97316', outer: '#DC2626' },
  brainrot: { core: '#F59E0B', mid: '#FBBF24', outer: '#D97706' },
};

interface VoiceOrbProps {
  vibe: TutorVibe;
  size?: number;
  speaking: boolean;
  muted: boolean;
  micLevel: SharedValue<number>;
  voiceLevel: SharedValue<number>;
}

/**
 * Minimal Siri / ChatGPT Voice-style fluid audio-reactive orb.
 * Smoothly responds to Veko's live 24kHz voice loudness when speaking
 * and to your live microphone loudness while listening.
 */
export function VoiceOrb({
  vibe,
  size = 132,
  speaking,
  muted,
  micLevel,
  voiceLevel,
}: VoiceOrbProps) {
  const palette = ORB_PALETTES[vibe] || ORB_PALETTES.chill;
  const idleBreath = useSharedValue(1);

  useEffect(() => {
    idleBreath.value = withRepeat(
      withSequence(
        withTiming(1.06, { duration: 1800, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.96, { duration: 1800, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
  }, [idleBreath]);

  const outerStyle = useAnimatedStyle(() => {
    const energy = speaking ? voiceLevel.value : muted ? 0 : micLevel.value;
    return {
      transform: [{ scale: idleBreath.value + 0.14 + energy * 0.42 }],
      opacity: muted ? 0.08 : 0.16 + energy * 0.22,
    };
  });

  const midStyle = useAnimatedStyle(() => {
    const energy = speaking ? voiceLevel.value : muted ? 0 : micLevel.value;
    return {
      transform: [{ scale: idleBreath.value + 0.04 + energy * 0.26 }],
      opacity: muted ? 0.16 : 0.34 + energy * 0.28,
    };
  });

  const coreStyle = useAnimatedStyle(() => {
    const energy = speaking ? voiceLevel.value : muted ? 0 : micLevel.value;
    return {
      transform: [{ scale: idleBreath.value * (1 + energy * 0.14) }],
      opacity: muted ? 0.45 : 1,
    };
  });

  const half = size / 2;

  return (
    <View style={[styles.wrap, { width: size * 1.5, height: size * 1.5 }]}>
      <Animated.View
        style={[
          styles.circle,
          {
            width: size,
            height: size,
            borderRadius: half,
            backgroundColor: palette.outer,
          },
          outerStyle,
        ]}
      />
      <Animated.View
        style={[
          styles.circle,
          {
            width: size * 0.84,
            height: size * 0.84,
            borderRadius: (size * 0.84) / 2,
            backgroundColor: palette.mid,
          },
          midStyle,
        ]}
      />
      <Animated.View
        style={[
          styles.circle,
          {
            width: size * 0.66,
            height: size * 0.66,
            borderRadius: (size * 0.66) / 2,
            backgroundColor: palette.core,
            shadowColor: palette.core,
            shadowOpacity: 0.45,
            shadowRadius: 22,
            shadowOffset: { width: 0, height: 0 },
            elevation: 8,
          },
          coreStyle,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    position: 'absolute',
  },
});
