import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { AudioLines } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';

interface VoiceOrbProps {
  size?: number;
}

export function VoiceOrb({ size = 112 }: VoiceOrbProps) {
  const { colors } = useTheme();

  const ring1Scale = useSharedValue(1);
  const ring1Opacity = useSharedValue(0.32);
  const ring2Scale = useSharedValue(1);
  const ring2Opacity = useSharedValue(0.22);
  const coreScale = useSharedValue(1);

  useEffect(() => {
    const ease = Easing.inOut(Easing.sin);

    ring1Scale.value = withRepeat(
      withSequence(withTiming(1.38, { duration: 1900, easing: ease }), withTiming(1, { duration: 1900, easing: ease })),
      -1,
      false
    );
    ring1Opacity.value = withRepeat(
      withSequence(withTiming(0.08, { duration: 1900, easing: ease }), withTiming(0.34, { duration: 1900, easing: ease })),
      -1,
      false
    );

    ring2Scale.value = withDelay(
      650,
      withRepeat(
        withSequence(withTiming(1.62, { duration: 2200, easing: ease }), withTiming(1.06, { duration: 2200, easing: ease })),
        -1,
        false
      )
    );
    ring2Opacity.value = withDelay(
      650,
      withRepeat(
        withSequence(withTiming(0.04, { duration: 2200, easing: ease }), withTiming(0.2, { duration: 2200, easing: ease })),
        -1,
        false
      )
    );

    coreScale.value = withRepeat(
      withSequence(withTiming(1.05, { duration: 1500, easing: ease }), withTiming(0.97, { duration: 1500, easing: ease })),
      -1,
      false
    );
  }, [coreScale, ring1Opacity, ring1Scale, ring2Opacity, ring2Scale]);

  const r1Style = useAnimatedStyle(() => ({
    transform: [{ scale: ring1Scale.value }],
    opacity: ring1Opacity.value,
  }));

  const r2Style = useAnimatedStyle(() => ({
    transform: [{ scale: ring2Scale.value }],
    opacity: ring2Opacity.value,
  }));

  const coreStyle = useAnimatedStyle(() => ({
    transform: [{ scale: coreScale.value }],
  }));

  return (
    <View style={[styles.wrap, { width: size * 1.75, height: size * 1.75 }]}>
      <Animated.View
        style={[
          styles.ring,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: colors.accent,
          },
          r2Style,
        ]}
      />
      <Animated.View
        style={[
          styles.ring,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: colors.accent,
          },
          r1Style,
        ]}
      />
      <Animated.View
        style={[
          styles.core,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: colors.accent,
            shadowColor: colors.accent,
          },
          coreStyle,
        ]}
      >
        <AudioLines size={Math.round(size * 0.38)} color={colors.accentInk} strokeWidth={1.9} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
  },
  core: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
    elevation: 8,
  },
});
