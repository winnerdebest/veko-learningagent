import React, { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { useReducedMotion } from '@/hooks/useReducedMotion';

const COLORS = ['#0FA974', '#34D399', '#FFB800', '#38BDF8', '#FF5A5F', '#A855F7'];

interface PieceSpec {
  id: number;
  color: string;
  width: number;
  height: number;
  borderRadius: number;
  startX: number;
  driftX: number;
  peakY: number;
  endY: number;
  spinDeg: number;
  delayMs: number;
  durationMs: number;
}

function ConfettiPiece({ spec }: { spec: PieceSpec }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = 0;
    progress.value = withDelay(
      spec.delayMs,
      withTiming(1, {
        duration: spec.durationMs,
        easing: Easing.out(Easing.cubic),
      })
    );
  }, [progress, spec.delayMs, spec.durationMs]);

  const animStyle = useAnimatedStyle(() => {
    const p = progress.value;
    // Parabolic arc: pop upward briefly (0..0.22), then fall smoothly under gravity
    const y =
      p < 0.22
        ? spec.peakY * (p / 0.22)
        : spec.peakY + (spec.endY - spec.peakY) * ((p - 0.22) / 0.78) * ((p - 0.22) / 0.78);
    const x = spec.startX + spec.driftX * p + Math.sin(p * Math.PI * 3) * 14;
    const opacity = p < 0.72 ? 1 : Math.max(0, 1 - (p - 0.72) / 0.28);
    const scale = p < 0.12 ? 0.4 + (p / 0.12) * 0.6 : 1;

    return {
      opacity,
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${spec.spinDeg * p}deg` },
        { scale },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        styles.piece,
        {
          width: spec.width,
          height: spec.height,
          borderRadius: spec.borderRadius,
          backgroundColor: spec.color,
        },
        animStyle,
      ]}
    />
  );
}

interface ConfettiBurstProps {
  triggerKey: number;
}

export function ConfettiBurst({ triggerKey }: ConfettiBurstProps) {
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();

  const pieces = useMemo<PieceSpec[]>(() => {
    if (triggerKey <= 0 || reducedMotion) return [];
    const count = 42;
    const out: PieceSpec[] = [];
    for (let i = 0; i < count; i++) {
      // Deterministic-feeling spread mixed with randomness per burst
      const seed = (i * 2654435761 + triggerKey * 97) % 1000;
      const r1 = (seed % 100) / 100;
      const r2 = ((seed * 7) % 100) / 100;
      const r3 = ((seed * 13) % 100) / 100;
      const isDot = i % 5 === 0;
      const isSquare = i % 3 === 0 && !isDot;
      out.push({
        id: i,
        color: COLORS[i % COLORS.length],
        width: isDot ? 7 : isSquare ? 8 : 6,
        height: isDot ? 7 : isSquare ? 8 : 14,
        borderRadius: isDot ? 4 : 2,
        startX: width * (0.15 + r1 * 0.7),
        driftX: (r2 - 0.5) * width * 0.65,
        peakY: -40 - r3 * 110,
        endY: height * (0.65 + r2 * 0.35),
        spinDeg: (r1 > 0.5 ? 1 : -1) * (360 + Math.round(r3 * 540)),
        delayMs: Math.round(r2 * 240),
        durationMs: 1850 + Math.round(r3 * 800),
      });
    }
    return out;
  }, [triggerKey, width, height]);

  if (triggerKey <= 0 || reducedMotion) return null;

  return (
    <View key={triggerKey} pointerEvents="none" style={styles.overlay}>
      {pieces.map((p) => (
        <ConfettiPiece key={p.id} spec={p} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 99,
    overflow: 'hidden',
  },
  piece: {
    position: 'absolute',
    top: '22%',
    left: 0,
  },
});
