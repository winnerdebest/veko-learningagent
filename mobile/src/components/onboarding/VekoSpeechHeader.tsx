import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { useTheme } from '@/theme/ThemeProvider';

interface VekoSpeechHeaderProps {
  mood: VekoMood;
  message: string;
  bodyColorOverride?: string;
  inkColorOverride?: string;
  bubbleBorderColor?: string;
}

/**
 * Compact 64px Veko mascot paired with a short (max 8 words) speech bubble
 * used at the top of Goal, Subject, Tutor, and Quiz onboarding screens.
 */
export function VekoSpeechHeader({
  mood,
  message,
  bodyColorOverride,
  inkColorOverride,
  bubbleBorderColor,
}: VekoSpeechHeaderProps) {
  const { colors } = useTheme();
  const borderCol = bubbleBorderColor || colors.borderStrong;

  return (
    <View style={styles.row}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <VekoCompanion
          mood={mood}
          size={64}
          compact
          speaking={false}
          bodyColorOverride={bodyColorOverride}
          inkColorOverride={inkColorOverride}
        />
      </View>

      <View style={styles.bubbleWrap}>
        <View style={styles.tailWrap} pointerEvents="none">
          <Svg width={10} height={16} viewBox="0 0 10 16">
            <Path
              d="M 10 1 L 1 8 L 10 15 Z"
              fill={colors.surface}
              stroke={borderCol}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <Path d="M 9 2 L 9 14" stroke={colors.surface} strokeWidth="2.5" />
          </Svg>
        </View>
        <View
          style={[
            styles.bubble,
            {
              backgroundColor: colors.surface,
              borderColor: borderCol,
            },
          ]}
        >
          <Text maxFontSizeMultiplier={1.35} style={[styles.message, { color: colors.ink }]}>
            {message}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  bubbleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  tailWrap: {
    marginRight: -1.5,
    zIndex: 2,
  },
  bubble: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  message: {
    fontSize: 14.5,
    fontWeight: '600',
    lineHeight: 20,
    letterSpacing: -0.15,
  },
});
