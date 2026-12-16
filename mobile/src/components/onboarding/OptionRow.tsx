import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Check } from 'lucide-react-native';

import { useReducedMotion } from '@/hooks/useReducedMotion';
import { RADII, SPRING_CONFIG } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface OptionRowProps {
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  icon: React.ReactNode;
  index?: number;
  accentColor: string;
  accentInk: string;
  accentSoft: string;
  trailing?: React.ReactNode;
}

/**
 * Spacious selectable onboarding row:
 * - Selected state: 2px accent border, ~10% accent tint, small spring bounce, light haptic
 */
export function OptionRow({
  title,
  subtitle,
  selected,
  onPress,
  icon,
  index = 0,
  accentColor,
  accentInk,
  accentSoft,
  trailing,
}: OptionRowProps) {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  useEffect(() => {
    if (selected && !reducedMotion) {
      scale.value = withSequence(
        withTiming(0.97, { duration: 60 }),
        withSpring(1.018, { damping: 12, stiffness: 320 }),
        withSpring(1, SPRING_CONFIG)
      );
    }
  }, [selected, reducedMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reducedMotion ? 1 : scale.value }],
  }));

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onPress();
  };

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeInDown.delay(index * 35).duration(200)}
    >
      <AnimatedPressable
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        onPress={handlePress}
        onPressIn={() => {
          if (!reducedMotion) scale.value = withTiming(0.975, { duration: 60 });
        }}
        onPressOut={() => {
          if (!reducedMotion) scale.value = withSpring(1, SPRING_CONFIG);
        }}
        style={[
          styles.card,
          {
            backgroundColor: selected ? accentSoft : colors.surface,
            borderColor: selected ? accentColor : colors.borderStrong,
            borderWidth: selected ? 2 : 1.5,
          },
          animatedStyle,
        ]}
      >
        <View
          style={[
            styles.iconBadge,
            { backgroundColor: selected ? accentColor : colors.surfaceSubtle },
          ]}
        >
          {icon}
        </View>

        <View style={styles.textWrap}>
          <Text
            maxFontSizeMultiplier={1.4}
            style={[styles.title, { color: colors.ink, fontWeight: selected ? '700' : '600' }]}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              maxFontSizeMultiplier={1.35}
              style={[styles.subtitle, { color: colors.inkSecondary }]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        {trailing ? <View style={styles.trailingWrap}>{trailing}</View> : null}

        <View
          style={[
            styles.radio,
            {
              backgroundColor: selected ? accentColor : colors.surface,
              borderColor: selected ? accentColor : colors.borderStrong,
            },
          ]}
        >
          {selected ? <Check size={13} color={accentInk} strokeWidth={2.8} /> : null}
        </View>
      </AnimatedPressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 72,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: RADII.lg,
    gap: 14,
  },
  iconBadge: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
  },
  trailingWrap: {
    marginLeft: 2,
  },
  title: {
    fontSize: 16,
    letterSpacing: -0.25,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
    lineHeight: 18,
  },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
