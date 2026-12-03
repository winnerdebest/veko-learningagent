import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Wifi, WifiOff } from 'lucide-react-native';

import { api, subscribeConnectionStatus } from '@/api/client';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

export function ConnectionBanner() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const [online, setOnline] = useState(true);
  const [justRecovered, setJustRecovered] = useState(false);
  const [checking, setChecking] = useState(false);
  const wasOfflineRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsub = subscribeConnectionStatus((isOnline) => {
      if (!isOnline) {
        wasOfflineRef.current = true;
        setJustRecovered(false);
        setOnline(false);
      } else {
        setOnline(true);
        if (wasOfflineRef.current) {
          wasOfflineRef.current = false;
          setJustRecovered(true);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
          hideTimerRef.current = setTimeout(() => setJustRecovered(false), 1800);
        }
      }
    });
    return () => {
      unsub();
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  const handleRetry = useCallback(async () => {
    if (checking) return;
    Haptics.selectionAsync().catch(() => {});
    setChecking(true);
    await api.pingHealth();
    setChecking(false);
  }, [checking]);

  // Quietly auto-check every 10s while offline so it recovers on its own
  useEffect(() => {
    if (online) return;
    const t = setInterval(() => {
      api.pingHealth().catch(() => {});
    }, 10_000);
    return () => clearInterval(t);
  }, [online]);

  if (online && !justRecovered) {
    return null;
  }

  const isDark = colors.mode === 'dark';

  return (
    <Animated.View
      entering={FadeInUp.duration(240)}
      exiting={FadeOutUp.duration(220)}
      pointerEvents="box-none"
      style={[styles.wrapper, { top: insets.top + 8 }]}
    >
      <Pressable
        onPress={!online ? handleRetry : undefined}
        style={[
          styles.pill,
          {
            backgroundColor: isDark
              ? 'rgba(28, 28, 30, 0.88)'
              : 'rgba(255, 255, 255, 0.92)',
            borderColor: justRecovered
              ? colors.accent
              : isDark
              ? 'rgba(255, 255, 255, 0.16)'
              : 'rgba(0, 0, 0, 0.08)',
          },
        ]}
      >
        <BlurView intensity={90} tint={colors.blurTint} style={StyleSheet.absoluteFill} />

        {justRecovered ? (
          <>
            <View style={[styles.dot, { backgroundColor: colors.accent }]} />
            <Wifi size={14} color={colors.accent} strokeWidth={2.2} />
            <Text style={[styles.text, { color: colors.ink }]}>Back online</Text>
          </>
        ) : (
          <>
            <View style={[styles.dot, { backgroundColor: colors.warning }]} />
            {checking ? (
              <ActivityIndicator size={13} color={colors.warning} />
            ) : (
              <WifiOff size={14} color={colors.warning} strokeWidth={2.2} />
            )}
            <Text style={[styles.text, { color: colors.ink }]}>
              {checking ? 'Reconnecting...' : 'Can’t reach Veko · Tap to retry'}
            </Text>
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 100,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  text: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
});
