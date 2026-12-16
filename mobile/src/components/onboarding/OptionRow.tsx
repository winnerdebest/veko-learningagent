import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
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
  accentColor?: string;
  accentInk?: string;
  accentSoft?: string;
  trailing?: React.ReactNode;
}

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

  const activeColor = accentColor || colors.accent;
  const activeInk = accentInk || colors.accentInk;
  const activeBg = selected ? accentSoft || colors.surface : colors.surfaceSubtle;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reducedMotion ? 1 : scale.value }],
  }));

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onPress();
  };

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeInDown.delay(index * 40).duration(220)}
    >
      <AnimatedPressable
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        onPress={handlePress}
        onPressIn={() => {
          if (!reducedMotion) scale.value = withSpring(0.975, SPRING_CONFIG);
        }}
        onPressOut={() => {
          if (!reducedMotion) scale.value = withSpring(1, SPRING_CONFIG);
        }}
        style={[
          styles.card,
          {
            backgroundColor: activeBg,
            borderColor: selected ? activeColor : 'transparent',
            borderWidth: 2,
            shadowColor: colors.ink,
            shadowOpacity: selected ? 0.08 : 0,
            shadowRadius: selected ? 12 : 0,
            shadowOffset: { width: 0, height: 4 },
            elevation: selected ? 3 : 0,
          },
          animatedStyle,
        ]}
      >
        <View
          style={[
            styles.iconBadge,
            { backgroundColor: selected ? activeColor : colors.surface },
          ]}
        >
          {icon}
        </View>

        <View style={styles.textWrap}>
          <Text
            maxFontSizeMultiplier={1.45}
            style={[styles.title, { color: colors.ink, fontWeight: selected ? '700' : '600' }]}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              maxFontSizeMultiplier={1.4}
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
              backgroundColor: selected ? activeColor : colors.surface,
              borderColor: selected ? activeColor : colors.borderStrong,
            },
          ]}
        >
          {selected ? <Check size={13} color={activeInk} strokeWidth={2.8} /> : null}
        </View>
      </AnimatedPressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 68,
    paddingHorizontal: 15,
    paddingVertical: 13,
    borderRadius: RADII.lg,
    gap: 12,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 13,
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
