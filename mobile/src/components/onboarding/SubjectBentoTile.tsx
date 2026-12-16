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
import { useTheme } from '@/theme/ThemeProvider';
import { PersonaPalette, RADII, SPRING_CONFIG } from '@/theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface SubjectBentoTileProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon: React.ReactNode;
  iconTintBg: string;
  accent: PersonaPalette;
  index: number;
  fullWidth?: boolean;
  allowGrow?: boolean;
}

/**
 * Equal-height Subject Bento tile sized so all 8 fit cleanly without clipping:
 * - Fixed 102px height (or flexible minHeight under large Dynamic Type)
 * - 2-line centered label inside fixed 34px label box
 * - Individual tinted icon badge per subject
 * - Brand accent border + ~10% tint + small bounce + light haptic when selected
 */
export function SubjectBentoTile({
  label,
  selected,
  onPress,
  icon,
  iconTintBg,
  accent,
  index,
  fullWidth = false,
  allowGrow = false,
}: SubjectBentoTileProps) {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  useEffect(() => {
    if (selected && !reducedMotion) {
      scale.value = withSequence(
        withTiming(0.96, { duration: 55 }),
        withSpring(1.025, { damping: 12, stiffness: 320 }),
        withSpring(1, SPRING_CONFIG)
      );
    }
  }, [selected, reducedMotion, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reducedMotion ? 1 : scale.value }],
  }));

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onPress();
  };

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeInDown.delay(index * 20).duration(170)}
      style={fullWidth ? styles.fullWrap : styles.halfWrap}
    >
      <AnimatedPressable
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        onPress={handlePress}
        onPressIn={() => {
          if (!reducedMotion) scale.value = withTiming(0.965, { duration: 55 });
        }}
        onPressOut={() => {
          if (!reducedMotion) scale.value = withSpring(1, SPRING_CONFIG);
        }}
        style={[
          styles.tile,
          fullWidth ? styles.tileRow : allowGrow ? styles.tileColGrow : styles.tileColFixed,
          {
            backgroundColor: selected ? accent.softBg : colors.surface,
            borderColor: selected ? accent.border : colors.borderStrong,
            borderWidth: selected ? 2 : 1.5,
          },
          animStyle,
        ]}
      >
        {selected ? (
          <View
            style={[
              styles.checkBadge,
              fullWidth ? styles.checkBadgeRow : styles.checkBadgeCorner,
              { backgroundColor: accent.solid },
            ]}
          >
            <Check size={12} color={accent.onSolid} strokeWidth={3} />
          </View>
        ) : null}

        <View style={[styles.iconBadge, { backgroundColor: iconTintBg }]}>{icon}</View>

        <View style={fullWidth ? styles.labelBoxRow : styles.labelBoxCol}>
          <Text
            numberOfLines={2}
            maxFontSizeMultiplier={1.35}
            style={[
              styles.label,
              fullWidth ? styles.labelLeft : styles.labelCenter,
              { color: colors.ink },
            ]}
          >
            {label}
          </Text>
        </View>
      </AnimatedPressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  halfWrap: {
    width: '48.2%',
  },
  fullWrap: {
    width: '100%',
  },
  tile: {
    borderRadius: RADII.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    position: 'relative',
  },
  tileColFixed: {
    height: 102,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  tileColGrow: {
    minHeight: 102,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  tileRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelBoxCol: {
    height: 34,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  labelBoxRow: {
    flex: 1,
    justifyContent: 'center',
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
    lineHeight: 17,
  },
  labelCenter: {
    textAlign: 'center',
  },
  labelLeft: {
    textAlign: 'left',
  },
  checkBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBadgeCorner: {
    position: 'absolute',
    top: 8,
    right: 8,
  },
  checkBadgeRow: {
    position: 'absolute',
    right: 16,
  },
});
