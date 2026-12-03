import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import { AudioLines } from 'lucide-react-native';

import { SpringButton } from '@/components/ui/SpringButton';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/theme/ThemeProvider';

export default function EntryGate() {
  const { colors } = useTheme();
  const { user, pendingOnboarding, initializing, error, refreshUser } = useAuth();

  if (initializing) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
          <AudioLines size={30} color={colors.accent} strokeWidth={1.85} />
        </View>
        <ActivityIndicator color={colors.inkSecondary} style={styles.spinner} />
      </View>
    );
  }

  if (error && !user) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg, paddingHorizontal: 28 }]}>
        <Text style={[styles.errTitle, { color: colors.ink }]}>Couldn’t reach Veko</Text>
        <Text style={[styles.errSub, { color: colors.inkSecondary }]}>{error}</Text>
        <SpringButton label="Try Again" onPress={refreshUser} style={styles.retryBtn} />
      </View>
    );
  }

  if (user) {
    if (user.onboarding_completed) {
      return <Redirect href="/(tabs)" />;
    }
    return <Redirect href="/onboarding" />;
  }

  // Unauthenticated user:
  // If they already finished onboarding locally, take them straight to the Auth Gate.
  // Otherwise, let them experience onboarding first before signing up.
  if (pendingOnboarding) {
    return <Redirect href="/auth" />;
  }

  return <Redirect href="/onboarding" />;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinner: {
    marginTop: 22,
  },
  errTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginBottom: 8,
  },
  errSub: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 24,
  },
  retryBtn: {
    minWidth: 160,
  },
});
