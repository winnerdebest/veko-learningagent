import React, { useEffect } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/theme/ThemeProvider';
import { PERSONA_THEMES } from '@/theme/tokens';

export type VekoMood = 'happy' | 'chill' | 'savage' | 'brainrot' | 'thinking' | 'focused' | 'curious';

interface VekoCompanionProps {
  mood?: VekoMood;
  size?: number;
  speaking?: boolean;
  variant?: 'expressive' | 'mascot3d';
  /** Tighter bounding box (~size x size*0.84) ideal for speech headers and tutor cards. */
  compact?: boolean;
  /** Optional body color override (e.g. persona color with curious expression on Quiz). */
  bodyColorOverride?: string;
  inkColorOverride?: string;
}

const MASCOT_PNG = require('../../../assets/veko-mascot.png');

const MOOD_COLORS: Record<VekoMood, { body: string; ink: string }> = {
  happy: { body: PERSONA_THEMES.dark.chill.solid, ink: '#0B1F19' },
  chill: { body: '#14B882', ink: '#0B1F19' },
  savage: { body: '#EF4444', ink: '#1F0A0A' },
  brainrot: { body: PERSONA_THEMES.dark.brainrot.solid, ink: PERSONA_THEMES.dark.brainrot.onSolid },
  thinking: { body: '#10B981', ink: '#0B1F19' },
  focused: { body: '#0FA974', ink: '#0B1F19' },
  curious: { body: '#18C78B', ink: '#0B1F19' },
};

export function VekoCompanion({
  mood = 'happy',
  size = 96,
  speaking = true,
  variant = 'expressive',
  compact = false,
  bodyColorOverride,
  inkColorOverride,
}: VekoCompanionProps) {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const basePalette = MOOD_COLORS[mood];
  const palette = {
    body: bodyColorOverride || basePalette.body,
    ink: inkColorOverride || basePalette.ink,
  };
  const waveColor = colors.ink;

  const floatY = useSharedValue(0);
  const breatheX = useSharedValue(1);
  const breatheY = useSharedValue(1);
  const tilt = useSharedValue(0);
  const shadowScale = useSharedValue(1);
  const blinkY = useSharedValue(1);
  const ringScale = useSharedValue(1);
  const ringOpacity = useSharedValue(0.22);
  const tapBounce = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      tapBounce.value = 1;
      return;
    }
    tapBounce.value = withSequence(
      withTiming(0.92, { duration: 85 }),
      withSpring(1, { damping: 11, stiffness: 260 })
    );
  }, [mood, tapBounce, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) {
      floatY.value = 0;
      shadowScale.value = 1;
      breatheX.value = 1;
      breatheY.value = 1;
      tilt.value = 0;
      blinkY.value = 1;
      return;
    }
    const ease = Easing.inOut(Easing.sin);

    // Floating hover
    floatY.value = withRepeat(
      withSequence(
        withTiming(-7, { duration: 1800, easing: ease }),
        withTiming(4, { duration: 1800, easing: ease })
      ),
      -1,
      false
    );

    // Ground shadow breathes inversely to float height
    shadowScale.value = withRepeat(
      withSequence(
        withTiming(0.82, { duration: 1800, easing: ease }),
        withTiming(1.06, { duration: 1800, easing: ease })
      ),
      -1,
      false
    );

    // Subtle organic squash-and-stretch breathing
    breatheX.value = withRepeat(
      withSequence(
        withTiming(1.028, { duration: 1650, easing: ease }),
        withTiming(0.98, { duration: 1650, easing: ease })
      ),
      -1,
      false
    );
    breatheY.value = withRepeat(
      withSequence(
        withTiming(0.978, { duration: 1650, easing: ease }),
        withTiming(1.025, { duration: 1650, easing: ease })
      ),
      -1,
      false
    );

    // Gentle curious head tilt
    tilt.value = withRepeat(
      withSequence(
        withTiming(2.4, { duration: 2400, easing: ease }),
        withTiming(-2.4, { duration: 2400, easing: ease })
      ),
      -1,
      false
    );

    // Natural blinking for expressive variant
    blinkY.value = withRepeat(
      withSequence(
        withDelay(2700, withTiming(0.12, { duration: 80 })),
        withTiming(1, { duration: 105 }),
        withDelay(1800, withTiming(1, { duration: 50 }))
      ),
      -1,
      false
    );
  }, [blinkY, breatheX, breatheY, floatY, reducedMotion, shadowScale, tilt]);

  useEffect(() => {
    if (!speaking || reducedMotion) {
      ringScale.value = reducedMotion ? 1 : withTiming(1, { duration: 220 });
      ringOpacity.value = reducedMotion ? 0 : withTiming(0, { duration: 220 });
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    ringScale.value = withRepeat(
      withSequence(
        withTiming(1.28, { duration: 1650, easing: ease }),
        withTiming(0.96, { duration: 1650, easing: ease })
      ),
      -1,
      false
    );
    ringOpacity.value = withRepeat(
      withSequence(
        withTiming(0.06, { duration: 1650, easing: ease }),
        withTiming(0.22, { duration: 1650, easing: ease })
      ),
      -1,
      false
    );
  }, [speaking, reducedMotion, ringOpacity, ringScale]);

  const handleTapMascot = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    tapBounce.value = withSequence(
      withTiming(0.86, { duration: 90 }),
      withSpring(1.08, { damping: 9, stiffness: 320 }),
      withSpring(1, { damping: 14, stiffness: 260 })
    );
  };

  const characterAnim = useAnimatedStyle(() => ({
    transform: [
      { translateY: floatY.value },
      { rotate: `${tilt.value}deg` },
      { scaleX: breatheX.value * tapBounce.value },
      { scaleY: breatheY.value * tapBounce.value },
    ],
  }));

  const shadowAnim = useAnimatedStyle(() => ({
    transform: [{ scaleX: shadowScale.value }],
    opacity: shadowScale.value * 0.24,
  }));

  const eyeAnim = useAnimatedStyle(() => ({
    transform: [{ scaleY: blinkY.value }],
  }));

  const ringAnim = useAnimatedStyle(() => ({
    transform: [{ scale: ringScale.value }],
    opacity: ringOpacity.value,
  }));

  if (variant === 'mascot3d') {
    return (
      <Pressable onPress={handleTapMascot} style={[styles.container, { width: size * 1.4, height: size * 1.32 }]}>
        {/* Soft ambient emerald aura glow — zero square box! */}
        <Animated.View
          style={[
            styles.auraGlow,
            {
              width: size * 0.92,
              height: size * 0.92,
              borderRadius: size * 0.46,
              backgroundColor: colors.accent,
            },
            ringAnim,
          ]}
        />

        {/* Real 3D transparent floating character */}
        <Animated.View style={characterAnim}>
          <Image
            source={MASCOT_PNG}
            style={{ width: size, height: size * 0.96 }}
            resizeMode="contain"
          />
        </Animated.View>

        {/* Grounded floating contact shadow */}
        <Animated.View
          style={[
            styles.groundShadow,
            {
              width: size * 0.5,
              height: Math.max(7, size * 0.06),
              backgroundColor: colors.mode === 'dark' ? colors.accent : '#0C1714',
            },
            shadowAnim,
          ]}
        />
      </Pressable>
    );
  }

  const boxW = compact ? size : size * 1.62;
  const boxH = compact ? Math.round(size * 0.84) : size * 1.38;
  const svgH = compact ? Math.round(size * 0.78) : size * 1.15;

  return (
    <Pressable onPress={handleTapMascot} style={[styles.container, { width: boxW, height: boxH }]}>
      <Animated.View
        style={[
          styles.auraGlow,
          {
            width: size * (compact ? 0.68 : 0.92),
            height: size * (compact ? 0.68 : 0.92),
            borderRadius: size * (compact ? 0.34 : 0.46),
            backgroundColor: palette.body,
          },
          ringAnim,
        ]}
      />

      <Animated.View style={[styles.svgWrap, { width: boxW, height: svgH }, characterAnim]}>
        <Svg width={boxW} height={svgH} viewBox="0 0 150 115">
          <Path d="M 24 30 Q 17 38 19 48" stroke={waveColor} strokeWidth="4.2" strokeLinecap="round" fill="none" opacity={0.78} />
          <Path d="M 14 23 Q 5 35 8 50" stroke={waveColor} strokeWidth="4.2" strokeLinecap="round" fill="none" opacity={0.45} />
          <Path d="M 126 30 Q 133 38 131 48" stroke={waveColor} strokeWidth="4.2" strokeLinecap="round" fill="none" opacity={0.78} />
          <Path d="M 136 23 Q 145 35 142 50" stroke={waveColor} strokeWidth="4.2" strokeLinecap="round" fill="none" opacity={0.45} />
          <Path
            d="M 40 52 C 40 24, 110 24, 110 52 C 110 82, 102 96, 75 96 C 48 96, 40 82, 40 52 Z"
            fill={palette.body}
          />
        </Svg>

        <Animated.View style={[styles.faceOverlay, eyeAnim]}>
          <Svg width={boxW} height={svgH} viewBox="0 0 150 115">
            {mood === 'chill' ? (
              <>
                <Path d="M 55 56 Q 61 50 67 56" stroke={palette.ink} strokeWidth="4.5" strokeLinecap="round" fill="none" />
                <Path d="M 83 56 Q 89 50 95 56" stroke={palette.ink} strokeWidth="4.5" strokeLinecap="round" fill="none" />
              </>
            ) : mood === 'savage' ? (
              <>
                <Path d="M 53 46 L 67 50" stroke={palette.ink} strokeWidth="4.2" strokeLinecap="round" />
                <Path d="M 97 46 L 83 50" stroke={palette.ink} strokeWidth="4.2" strokeLinecap="round" />
                <Circle cx="61" cy="57" r="5" fill={palette.ink} />
                <Circle cx="89" cy="57" r="5" fill={palette.ink} />
                <Circle cx="62.5" cy="55.2" r="1.7" fill="#FFFFFF" />
                <Circle cx="90.5" cy="55.2" r="1.7" fill="#FFFFFF" />
              </>
            ) : mood === 'brainrot' ? (
              <>
                <Circle cx="60" cy="55" r="7" fill={palette.ink} />
                <Circle cx="62" cy="53" r="2.4" fill="#FFFFFF" />
                <Circle cx="90" cy="55" r="7" fill={palette.ink} />
                <Circle cx="92" cy="53" r="2.4" fill="#FFFFFF" />
              </>
            ) : mood === 'focused' ? (
              <>
                <Path d="M 54 46 Q 61 44 67 47" stroke={palette.ink} strokeWidth="3.6" strokeLinecap="round" fill="none" />
                <Path d="M 96 46 Q 89 44 83 47" stroke={palette.ink} strokeWidth="3.6" strokeLinecap="round" fill="none" />
                <Circle cx="61" cy="57" r="5.4" fill={palette.ink} />
                <Circle cx="62.6" cy="55.2" r="1.8" fill="#FFFFFF" />
                <Circle cx="89" cy="57" r="5.4" fill={palette.ink} />
                <Circle cx="90.6" cy="55.2" r="1.8" fill="#FFFFFF" />
              </>
            ) : mood === 'thinking' ? (
              <>
                <Path d="M 82 42 Q 89 37 96 43" stroke={palette.ink} strokeWidth="3.8" strokeLinecap="round" fill="none" />
                <Circle cx="62" cy="54" r="5.2" fill={palette.ink} />
                <Circle cx="64" cy="52" r="1.8" fill="#FFFFFF" />
                <Circle cx="90" cy="54" r="5.2" fill={palette.ink} />
                <Circle cx="92" cy="52" r="1.8" fill="#FFFFFF" />
              </>
            ) : mood === 'curious' ? (
              <>
                <Path d="M 53 43 Q 60 38 67 43" stroke={palette.ink} strokeWidth="3.6" strokeLinecap="round" fill="none" />
                <Path d="M 83 43 Q 90 38 97 43" stroke={palette.ink} strokeWidth="3.6" strokeLinecap="round" fill="none" />
                <Circle cx="60" cy="56" r="6.2" fill={palette.ink} />
                <Circle cx="62" cy="53.5" r="2.2" fill="#FFFFFF" />
                <Circle cx="58.2" cy="58" r="1.1" fill="#FFFFFF" />
                <Circle cx="90" cy="56" r="6.2" fill={palette.ink} />
                <Circle cx="92" cy="53.5" r="2.2" fill="#FFFFFF" />
                <Circle cx="88.2" cy="58" r="1.1" fill="#FFFFFF" />
              </>
            ) : (
              <>
                {/* happy: cheerful friendly wink */}
                <Circle cx="61" cy="56" r="5.5" fill={palette.ink} />
                <Circle cx="62.8" cy="54" r="1.9" fill="#FFFFFF" />
                <Path d="M 83 56 Q 89 50 95 56" stroke={palette.ink} strokeWidth="4.4" strokeLinecap="round" fill="none" />
              </>
            )}
          </Svg>
        </Animated.View>

        <View style={styles.faceOverlay}>
          <Svg width={boxW} height={svgH} viewBox="0 0 150 115">
            {mood === 'savage' ? (
              <Path d="M 65 73 Q 77 70 87 67" stroke={palette.ink} strokeWidth="4.4" strokeLinecap="round" fill="none" />
            ) : mood === 'brainrot' ? (
              <Path d="M 64 68 Q 75 83 86 68 Z" fill={palette.ink} />
            ) : mood === 'thinking' ? (
              <Circle cx="78" cy="72" r="4.4" fill={palette.ink} />
            ) : mood === 'curious' ? (
              <Path d="M 66 69 Q 75 79 84 69 Z" fill={palette.ink} />
            ) : mood === 'focused' ? (
              <Path d="M 65 71 Q 75 76 85 71" stroke={palette.ink} strokeWidth="4.2" strokeLinecap="round" fill="none" />
            ) : (
              <Path d="M 64 68 Q 75 79 86 68" stroke={palette.ink} strokeWidth="4.4" strokeLinecap="round" fill="none" />
            )}
          </Svg>
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  auraGlow: {
    position: 'absolute',
  },
  groundShadow: {
    marginTop: 6,
    borderRadius: 999,
  },
  svgWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceOverlay: {
    position: 'absolute',
    inset: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
