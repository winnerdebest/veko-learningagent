import React, { useEffect } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import Animated, {
  Easing,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

import { useTheme } from '@/theme/ThemeProvider';

export type VekoMood = 'happy' | 'chill' | 'savage' | 'brainrot' | 'thinking' | 'focused';

export interface VekoReaction {
  kind: 'correct' | 'wrong';
  nonce: number;
}

interface VekoCompanionProps {
  mood?: VekoMood;
  size?: number;
  speaking?: boolean;
  variant?: 'expressive' | 'mascot3d';
  /** Live 0..1 vocal loudness driven from Veko's incoming 24kHz PCM audio */
  voiceLevel?: SharedValue<number>;
  /** One-shot expressive reaction triggered on quiz/check-in results */
  reaction?: VekoReaction | null;
}

const MASCOT_PNG = require('../../../assets/veko-mascot.png');

const MOOD_COLORS: Record<VekoMood, { body: string; ink: string; mouthInner: string; tongue: string }> = {
  happy: { body: '#18C78B', ink: '#0B1F19', mouthInner: '#091A14', tongue: '#FB7185' },
  chill: { body: '#14B882', ink: '#0B1F19', mouthInner: '#091A14', tongue: '#FB7185' },
  savage: { body: '#EF4444', ink: '#1F0A0A', mouthInner: '#2A0707', tongue: '#FCA5A5' },
  brainrot: { body: '#F59E0B', ink: '#1E1404', mouthInner: '#241502', tongue: '#FB7185' },
  thinking: { body: '#10B981', ink: '#0B1F19', mouthInner: '#091A14', tongue: '#FB7185' },
  focused: { body: '#0EA571', ink: '#0B1F19', mouthInner: '#091A14', tongue: '#FB7185' },
};

export function VekoCompanion({
  mood = 'happy',
  size = 96,
  speaking = true,
  variant = 'expressive',
  voiceLevel,
  reaction = null,
}: VekoCompanionProps) {
  const { colors } = useTheme();
  const palette = MOOD_COLORS[mood];
  const waveColor = colors.ink;

  const fallbackVoice = useSharedValue(0);
  const activeVoice = voiceLevel ?? fallbackVoice;

  const floatY = useSharedValue(0);
  const breatheX = useSharedValue(1);
  const breatheY = useSharedValue(1);
  const tilt = useSharedValue(0);
  const shadowScale = useSharedValue(1);
  const blinkY = useSharedValue(1);
  const ringScale = useSharedValue(1);
  const ringOpacity = useSharedValue(0.22);
  const tapBounce = useSharedValue(1);
  const shakeX = useSharedValue(0);
  const browOffset = useSharedValue(0);
  const gazeX = useSharedValue(0);

  // Subtle bounce when switching moods
  useEffect(() => {
    tapBounce.value = withSequence(
      withTiming(0.92, { duration: 85 }),
      withSpring(1, { damping: 11, stiffness: 260 })
    );
  }, [mood, tapBounce]);

  // Expressive reactions on right / wrong answers
  useEffect(() => {
    if (!reaction) return;
    if (reaction.kind === 'wrong') {
      // Furious / exasperated head shake + dramatic eyebrow drop
      shakeX.value = withSequence(
        withTiming(-8, { duration: 55 }),
        withTiming(8, { duration: 55 }),
        withTiming(-7, { duration: 55 }),
        withTiming(7, { duration: 55 }),
        withTiming(-4, { duration: 55 }),
        withSpring(0, { damping: 14, stiffness: 260 })
      );
      browOffset.value = withSequence(
        withTiming(4.5, { duration: 110 }),
        withDelay(650, withSpring(0, { damping: 14, stiffness: 200 }))
      );
    } else {
      // Impressed pop + eyebrow raise
      tapBounce.value = withSequence(
        withTiming(0.88, { duration: 80 }),
        withSpring(1.12, { damping: 8, stiffness: 280 }),
        withSpring(1, { damping: 14, stiffness: 220 })
      );
      browOffset.value = withSequence(
        withTiming(-4, { duration: 120 }),
        withDelay(500, withSpring(0, { damping: 14, stiffness: 200 }))
      );
    }
  }, [reaction, browOffset, shakeX, tapBounce]);

  // Fallback gentle voice pulse when speaking=true but no live voiceLevel SharedValue is passed
  useEffect(() => {
    if (voiceLevel) return;
    if (!speaking) {
      fallbackVoice.value = withTiming(0, { duration: 120 });
      return;
    }
    fallbackVoice.value = withRepeat(
      withSequence(
        withTiming(0.55, { duration: 140 }),
        withTiming(0.18, { duration: 110 }),
        withTiming(0.75, { duration: 160 }),
        withTiming(0.1, { duration: 130 })
      ),
      -1,
      false
    );
  }, [speaking, voiceLevel, fallbackVoice]);

  // Subtle curious gaze shift while listening
  useEffect(() => {
    if (speaking) {
      gazeX.value = withTiming(0, { duration: 180 });
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    gazeX.value = withRepeat(
      withSequence(
        withDelay(1200, withTiming(2.2, { duration: 700, easing: ease })),
        withDelay(1400, withTiming(-2.2, { duration: 700, easing: ease })),
        withDelay(1000, withTiming(0, { duration: 600, easing: ease }))
      ),
      -1,
      false
    );
  }, [speaking, gazeX]);

  useEffect(() => {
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

    // Organic squash-and-stretch breathing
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
  }, [blinkY, breatheX, breatheY, floatY, shadowScale, tilt]);

  useEffect(() => {
    if (!speaking) {
      ringScale.value = withTiming(1, { duration: 220 });
      ringOpacity.value = withTiming(0, { duration: 220 });
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    ringScale.value = withRepeat(
      withSequence(
        withTiming(1.28, { duration: 1400, easing: ease }),
        withTiming(0.98, { duration: 1400, easing: ease })
      ),
      -1,
      false
    );
    ringOpacity.value = withRepeat(
      withSequence(
        withTiming(0.08, { duration: 1400, easing: ease }),
        withTiming(0.26, { duration: 1400, easing: ease })
      ),
      -1,
      false
    );
  }, [speaking, ringOpacity, ringScale]);

  const handleTapMascot = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    tapBounce.value = withSequence(
      withTiming(0.86, { duration: 90 }),
      withSpring(1.08, { damping: 9, stiffness: 320 }),
      withSpring(1, { damping: 14, stiffness: 260 })
    );
  };

  const isSavage = mood === 'savage';

  const characterAnim = useAnimatedStyle(() => {
    // Extra energetic bounce / angry intensity when yelling loudly in Savage mode
    const v = activeVoice.value;
    const yellBoost = isSavage && v > 0.55 ? (v - 0.55) * 0.16 : 0;
    const talkLift = -v * 3.5;
    return {
      transform: [
        { translateX: shakeX.value },
        { translateY: floatY.value + talkLift },
        { rotate: `${tilt.value}deg` },
        { scaleX: (breatheX.value + yellBoost * 0.5) * tapBounce.value },
        { scaleY: (breatheY.value + yellBoost) * tapBounce.value },
      ],
    };
  });

  const shadowAnim = useAnimatedStyle(() => ({
    transform: [{ scaleX: shadowScale.value }],
    opacity: shadowScale.value * 0.24,
  }));

  const eyeAnim = useAnimatedStyle(() => ({
    transform: [
      { translateX: gazeX.value },
      { scaleY: blinkY.value },
    ],
  }));

  const browAnim = useAnimatedStyle(() => {
    // Savage eyebrows drop lower when he raises his voice!
    const loudDrop = isSavage ? activeVoice.value * 3.2 : -activeVoice.value * 1.4;
    return {
      transform: [{ translateY: browOffset.value + loudDrop }],
    };
  });

  // Idle closed mouth fades out smoothly when talking
  const idleMouthAnim = useAnimatedStyle(() => ({
    opacity: activeVoice.value > 0.08 ? 0 : 1,
  }));

  // Live audio-driven talking mouth scales with real vocal loudness!
  const talkingMouthAnim = useAnimatedStyle(() => {
    const v = activeVoice.value;
    const open = v > 0.08;
    const scaleY = open ? 0.28 + v * 1.18 : 0.05;
    const scaleX = open ? 0.86 + v * 0.32 : 0.7;
    return {
      opacity: open ? 1 : 0,
      transform: [{ scaleX }, { scaleY }],
    };
  });

  const ringAnim = useAnimatedStyle(() => {
    const voiceBoost = activeVoice.value * 0.24;
    return {
      transform: [{ scale: ringScale.value + voiceBoost }],
      opacity: Math.min(0.42, ringOpacity.value + activeVoice.value * 0.18),
    };
  });

  if (variant === 'mascot3d') {
    return (
      <Pressable onPress={handleTapMascot} style={[styles.container, { width: size * 1.4, height: size * 1.32 }]}>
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
        <Animated.View style={characterAnim}>
          <Image
            source={MASCOT_PNG}
            style={{ width: size, height: size * 0.96 }}
            resizeMode="contain"
          />
        </Animated.View>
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

  const boxW = size * 1.62;
  const boxH = size * 1.38;

  return (
    <Pressable onPress={handleTapMascot} style={[styles.container, { width: boxW, height: boxH }]}>
      <Animated.View
        style={[
          styles.auraGlow,
          {
            width: size * 0.96,
            height: size * 0.96,
            borderRadius: size * 0.48,
            backgroundColor: palette.body,
          },
          ringAnim,
        ]}
      />

      <Animated.View style={[styles.svgWrap, { width: boxW, height: size * 1.15 }, characterAnim]}>
        {/* Acoustic Wave Ears + Spirit Body */}
        <Svg width={boxW} height={size * 1.15} viewBox="0 0 150 115">
          <Path d="M 24 30 Q 17 38 19 48" stroke={waveColor} strokeWidth="4.2" strokeLinecap="round" fill="none" opacity={0.78} />
          <Path d="M 14 23 Q 5 35 8 50" stroke={waveColor} strokeWidth="4.2" strokeLinecap="round" fill="none" opacity={0.45} />
          <Path d="M 126 30 Q 133 38 131 48" stroke={waveColor} strokeWidth="4.2" strokeLinecap="round" fill="none" opacity={0.78} />
          <Path d="M 136 23 Q 145 35 142 50" stroke={waveColor} strokeWidth="4.2" strokeLinecap="round" fill="none" opacity={0.45} />
          <Path
            d="M 40 52 C 40 24, 110 24, 110 52 C 110 82, 102 96, 75 96 C 48 96, 40 82, 40 52 Z"
            fill={palette.body}
          />
        </Svg>

        {/* Expressive Animated Eyebrows Layer */}
        <Animated.View style={[styles.faceOverlay, browAnim]}>
          <Svg width={boxW} height={size * 1.15} viewBox="0 0 150 115">
            {mood === 'savage' ? (
              <>
                <Path d="M 51 44 L 68 50" stroke={palette.ink} strokeWidth="4.6" strokeLinecap="round" />
                <Path d="M 99 44 L 82 50" stroke={palette.ink} strokeWidth="4.6" strokeLinecap="round" />
              </>
            ) : mood === 'happy' || mood === 'thinking' || mood === 'focused' ? (
              <Path d="M 82 44 Q 89 39 95 44" stroke={palette.ink} strokeWidth="3.6" strokeLinecap="round" fill="none" />
            ) : null}
          </Svg>
        </Animated.View>

        {/* Animated Blinking & Listening Eyes Layer */}
        <Animated.View style={[styles.faceOverlay, eyeAnim]}>
          <Svg width={boxW} height={size * 1.15} viewBox="0 0 150 115">
            {mood === 'chill' ? (
              <>
                <Path d="M 55 56 Q 61 50 67 56" stroke={palette.ink} strokeWidth="4.5" strokeLinecap="round" fill="none" />
                <Path d="M 83 56 Q 89 50 95 56" stroke={palette.ink} strokeWidth="4.5" strokeLinecap="round" fill="none" />
              </>
            ) : mood === 'savage' ? (
              <>
                <Circle cx="61" cy="57" r="5.2" fill={palette.ink} />
                <Circle cx="89" cy="57" r="5.2" fill={palette.ink} />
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
            ) : (
              <>
                <Circle cx="61" cy="56" r="5.5" fill={palette.ink} />
                <Circle cx="62.8" cy="54" r="1.9" fill="#FFFFFF" />
                <Circle cx="89" cy="56" r="5.5" fill={palette.ink} />
                <Circle cx="90.8" cy="54" r="1.9" fill="#FFFFFF" />
              </>
            )}
          </Svg>
        </Animated.View>

        {/* Idle Mouth (shown when silent) */}
        <Animated.View style={[styles.faceOverlay, idleMouthAnim]}>
          <Svg width={boxW} height={size * 1.15} viewBox="0 0 150 115">
            {mood === 'savage' ? (
              <Path d="M 64 74 Q 76 70 88 68" stroke={palette.ink} strokeWidth="4.4" strokeLinecap="round" fill="none" />
            ) : mood === 'brainrot' ? (
              <Path d="M 64 69 Q 75 81 86 69 Z" fill={palette.ink} />
            ) : mood === 'thinking' ? (
              <Circle cx="77" cy="72" r="4.4" fill={palette.ink} />
            ) : (
              <Path d="M 64 69 Q 75 78 86 68" stroke={palette.ink} strokeWidth="4.4" strokeLinecap="round" fill="none" />
            )}
          </Svg>
        </Animated.View>

        {/* Real-Time Audio-Driven Talking / Yelling Mouth */}
        <Animated.View style={[styles.mouthAnchor, { top: size * 0.62 }, talkingMouthAnim]}>
          <Svg width={size * 0.42} height={size * 0.3} viewBox="0 0 42 30">
            {mood === 'savage' ? (
              <>
                {/* Expressive open shouting mouth */}
                <Path
                  d="M 5 8 Q 21 3 37 8 C 38 22, 31 27, 21 27 C 11 27, 4 22, 5 8 Z"
                  fill={palette.mouthInner}
                />
                {/* Top teeth flash when yelling */}
                <Path d="M 10 8 Q 21 6 32 8 L 30 12 Q 21 10.5 12 12 Z" fill="#FFFFFF" opacity={0.92} />
                {/* Tongue */}
                <Ellipse cx="21" cy="22.5" rx="9" ry="4" fill={palette.tongue} opacity={0.85} />
              </>
            ) : (
              <>
                {/* Warm rounded talking mouth */}
                <Path
                  d="M 7 6 Q 21 9 35 6 C 35 20, 29 26, 21 26 C 13 26, 7 20, 7 6 Z"
                  fill={palette.mouthInner}
                />
                <Ellipse cx="21" cy="21" rx="8" ry="4" fill={palette.tongue} opacity={0.85} />
              </>
            )}
          </Svg>
        </Animated.View>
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
  mouthAnchor: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
