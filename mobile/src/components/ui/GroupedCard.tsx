import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { RADII } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

interface GroupedCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}

export function GroupedCard({ children, style, padded = true }: GroupedCardProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
        padded ? styles.padded : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  padded: {
    padding: 18,
  },
});
