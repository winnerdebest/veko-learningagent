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

import { useReducedMotion } from '@/hooks/useReducedMotion';

interface MiniWaveformProps {
  active: boolean;
  color: string;
}

const BARS = [
  { min: 0.35, max: 1.0, dur: 420, delay: 0 },
  { min: 0.45, max: 0.9, dur: 360, delay: 90 },
  { min: 0.3, max: 1.0, dur: 480, delay: 160 },
  { min: 0.5, max: 0.85, dur: 390, delay: 60 },
  { min: 0.3, max: 0.95, dur: 440, delay: 130 },
];

function WaveBar({
  active,
  color,
  min,
  max,
  dur,
  delay,
}: {
  active: boolean;
  color: string;
  min: number;
  max: number;
  dur: number;
  delay: number;
}) {
  const scaleY = useSharedValue(min);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) {
      scaleY.value = active ? (min + max) / 2 : 0.35;
      return;
    }
    if (active) {
      scaleY.value = withDelay(
        delay,
        withRepeat(
          withSequence(
            withTiming(max, { duration: dur, easing: Easing.inOut(Easing.sin) }),
            withTiming(min, { duration: dur, easing: Easing.inOut(Easing.sin) })
          ),
          -1,
          false
        )
      );
    } else {
      scaleY.value = withTiming(0.35, { duration: 200 });
    }
  }, [active, delay, dur, max, min, reducedMotion, scaleY]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: scaleY.value }],
  }));

  return <Animated.View style={[styles.bar, { backgroundColor: color }, animStyle]} />;
}

export function MiniWaveform({ active, color }: MiniWaveformProps) {
  return (
    <View style={styles.row}>
      {BARS.map((b, i) => (
        <WaveBar key={i} active={active} color={color} {...b} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 18,
  },
  bar: {
    width: 3,
    height: 16,
    borderRadius: 2,
  },
});
