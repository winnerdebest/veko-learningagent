import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { BookOpen, Plus, User } from 'lucide-react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { SPRING_CONFIG } from '@/theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface LiquidGlassDockProps {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  navigation?: {
    emit: (event: { type: 'tabPress'; target: string; canPreventDefault: boolean }) => {
      defaultPrevented: boolean;
    };
    navigate: (name: string) => void;
  };
  navigateToTab?: (routeKey: string) => void;
  onAddPress: () => void;
}

export function LiquidGlassDock({
  state,
  navigation,
  navigateToTab,
  onAddPress,
}: LiquidGlassDockProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [pillWidth, setPillWidth] = useState(0);

  const activeIdx = state.index;
  const tabCount = state.routes.length;
  const indicatorX = useSharedValue(0);
  const addScale = useSharedValue(1);

  const innerPadding = 5;
  const slotWidth = pillWidth > 0 ? (pillWidth - innerPadding * 2) / tabCount : 0;

  useEffect(() => {
    if (slotWidth > 0) {
      indicatorX.value = withSpring(activeIdx * slotWidth, {
        damping: 22,
        stiffness: 260,
        mass: 0.8,
      });
    }
  }, [activeIdx, slotWidth, indicatorX]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.value }],
  }));

  const addBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: addScale.value }],
  }));

  const bottomOffset = Math.max(insets.bottom, Platform.OS === 'ios' ? 18 : 14);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.dockWrapper, { bottom: bottomOffset }]}
    >
      {/* Left/Center: iOS 26 Liquid Glass Pill */}
      <View
        onLayout={(e) => setPillWidth(e.nativeEvent.layout.width)}
        style={[
          styles.glassPill,
          {
            backgroundColor:
              colors.mode === 'dark'
                ? 'rgba(28, 28, 30, 0.78)'
                : 'rgba(255, 255, 255, 0.84)',
            borderColor:
              colors.mode === 'dark'
                ? 'rgba(255, 255, 255, 0.16)'
                : 'rgba(255, 255, 255, 0.9)',
            shadowOpacity: colors.mode === 'dark' ? 0.45 : 0.12,
          },
        ]}
      >
        <BlurView
          intensity={90}
          tint={colors.blurTint}
          style={StyleSheet.absoluteFill}
        />

        {/* Animated spring-sliding active pill */}
        {slotWidth > 0 ? (
          <Animated.View
            style={[
              styles.activeHighlight,
              {
                width: slotWidth,
                backgroundColor:
                  colors.mode === 'dark'
                    ? 'rgba(255, 255, 255, 0.13)'
                    : 'rgba(0, 0, 0, 0.06)',
              },
              indicatorStyle,
            ]}
          />
        ) : null}

        {state.routes.map((route, idx) => {
          const focused = state.index === idx;
          const isLibrary = route.name === 'index';
          const Icon = isLibrary ? BookOpen : User;
          const label = isLibrary ? 'Library' : 'Profile';

          const onPress = () => {
            Haptics.selectionAsync().catch(() => {});
            if (navigateToTab) {
              if (!focused) navigateToTab(route.key);
              return;
            }
            if (navigation) {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) {
                navigation.navigate(route.name);
              }
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              style={styles.tabSlot}
            >
              <Icon
                size={20}
                color={focused ? colors.accent : colors.inkSecondary}
                strokeWidth={focused ? 2.2 : 1.85}
              />
              <Text
                style={[
                  styles.tabLabel,
                  {
                    color: focused ? colors.ink : colors.inkSecondary,
                    fontWeight: focused ? '600' : '500',
                  },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Right: Detached iOS 26 Emerald + Action Circle */}
      <AnimatedPressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          onAddPress();
        }}
        onPressIn={() => {
          addScale.value = withSpring(0.9, SPRING_CONFIG);
        }}
        onPressOut={() => {
          addScale.value = withSpring(1, SPRING_CONFIG);
        }}
        style={[
          styles.addCircle,
          {
            backgroundColor: colors.accent,
            shadowColor: colors.accent,
          },
          addBtnStyle,
        ]}
      >
        <Plus size={25} color={colors.accentInk} strokeWidth={2.5} />
      </AnimatedPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  dockWrapper: {
    position: 'absolute',
    left: 24,
    right: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  glassPill: {
    flex: 1,
    maxWidth: 248,
    height: 58,
    borderRadius: 29,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 5,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  activeHighlight: {
    position: 'absolute',
    top: 5,
    bottom: 5,
    left: 5,
    borderRadius: 24,
  },
  tabSlot: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  tabLabel: {
    fontSize: 13.5,
    letterSpacing: -0.2,
  },
  addCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.34,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
});
