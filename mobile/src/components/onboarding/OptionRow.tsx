import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Check } from 'lucide-react-native';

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
}

export function OptionRow({
  title,
  subtitle,
  selected,
  onPress,
  icon,
  index = 0,
}: OptionRowProps) {
  const { colors } = useTheme();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onPress();
  };

  return (
    <Animated.View entering={FadeInDown.delay(index * 45).duration(240)}>
      <AnimatedPressable
        onPress={handlePress}
        onPressIn={() => {
          scale.value = withSpring(0.975, SPRING_CONFIG);
        }}
        onPressOut={() => {
          scale.value = withSpring(1, SPRING_CONFIG);
        }}
        style={[
          styles.card,
          {
            backgroundColor: selected ? colors.surface : colors.surfaceSubtle,
            borderColor: selected ? colors.accent : 'transparent',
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
            { backgroundColor: selected ? colors.accent : colors.surface },
          ]}
        >
          {icon}
        </View>

        <View style={styles.textWrap}>
          <Text style={[styles.title, { color: colors.ink, fontWeight: selected ? '700' : '600' }]}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: colors.inkSecondary }]}>{subtitle}</Text>
          ) : null}
        </View>

        <View
          style={[
            styles.radio,
            {
              backgroundColor: selected ? colors.accent : colors.surface,
              borderColor: selected ? colors.accent : colors.borderStrong,
            },
          ]}
        >
          {selected ? <Check size={13} color={colors.accentInk} strokeWidth={2.8} /> : null}
        </View>
      </AnimatedPressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 66,
    paddingHorizontal: 15,
    paddingVertical: 13,
    borderRadius: RADII.lg,
    gap: 14,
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
  title: {
    fontSize: 16,
    letterSpacing: -0.25,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
    lineHeight: 17,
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
