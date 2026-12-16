import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PersonaPalette } from '@/theme/tokens';

interface OnboardingButtonProps {
  label: string;
  palette: PersonaPalette;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/**
 * Tactile onboarding primary button:
 * - Solid accent fill with a darker 4px bottom edge
 * - Pressing shifts the face down 2px + light haptic
 * - Disabled state renders the accent at 40% opacity
 */
export function OnboardingButton({
  label,
  palette,
  onPress,
  disabled = false,
  loading = false,
  icon,
  style,
  accessibilityLabel,
}: OnboardingButtonProps) {
  const reducedMotion = useReducedMotion();
  const pressY = useSharedValue(0);
  const isDisabled = disabled || loading;

  const faceAnim = useAnimatedStyle(() => ({
    transform: [{ translateY: reducedMotion ? 0 : pressY.value }],
  }));

  const handlePressIn = () => {
    if (isDisabled) return;
    if (!reducedMotion) {
      pressY.value = withTiming(2, { duration: 55 });
    }
  };

  const handlePressOut = () => {
    if (!reducedMotion) {
      pressY.value = withTiming(0, { duration: 90 });
    }
  };

  const handlePress = () => {
    if (isDisabled) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onPress();
  };

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={[
        styles.shell,
        {
          backgroundColor: palette.edge,
          opacity: isDisabled ? 0.4 : 1,
        },
        style,
      ]}
    >
      <Animated.View
        style={[
          styles.face,
          {
            backgroundColor: palette.solid,
          },
          faceAnim,
        ]}
      >
        {loading ? (
          <ActivityIndicator color={palette.onSolid} size="small" />
        ) : (
          <View style={styles.inner}>
            <Text
              maxFontSizeMultiplier={1.35}
              style={[styles.label, { color: palette.onSolid }]}
            >
              {label}
            </Text>
            {icon ? <View style={styles.iconWrap}>{icon}</View> : null}
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderRadius: 18,
    paddingBottom: 4,
  },
  face: {
    minHeight: 52,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  label: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
