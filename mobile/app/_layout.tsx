import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack, usePathname, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';

import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { SubscriptionProvider } from '@/context/SubscriptionContext';
import {
  installGlobalCrashHandler,
  setCrashAuthToken,
  setCrashScreen,
} from '@/services/crashReporter';
import {
  initNotificationPresentation,
  registerPushTokenIfPermitted,
  subscribeNotificationResponses,
} from '@/services/notifications';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

SplashScreen.preventAutoHideAsync().catch(() => {});
installGlobalCrashHandler();

function RootNavigator() {
  const router = useRouter();
  const pathname = usePathname();
  const { colors } = useTheme();
  const { initializing, token } = useAuth();

  useEffect(() => {
    setCrashScreen(pathname);
  }, [pathname]);

  useEffect(() => {
    setCrashAuthToken(token);
  }, [token]);

  useEffect(() => {
    initNotificationPresentation();
    return subscribeNotificationResponses((route) => {
      router.push(route as any);
    });
  }, [router]);

  useEffect(() => {
    if (token) {
      registerPushTokenIfPermitted(token).catch(() => {});
    }
  }, [token]);

  useEffect(() => {
    if (!initializing) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [initializing]);
  return (
    <>
      <StatusBar style={colors.statusBar} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'ios_from_right',
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        <Stack.Screen
          name="auth"
          options={{
            animation: 'slide_from_right',
          }}
        />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="deck/[id]" />
        <Stack.Screen
          name="session/[id]"
          options={{
            animation: 'slide_from_bottom',
            gestureEnabled: false,
          }}
        />
        <Stack.Screen
          name="paywall"
          options={{
            presentation: 'modal',
            animation: 'slide_from_bottom',
          }}
        />
        <Stack.Screen
          name="edit-profile"
          options={{
            presentation: 'modal',
            animation: 'slide_from_bottom',
          }}
        />
      </Stack>
      <ConnectionBanner />
    </>
  );
}

export default function RootLayout() {
  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <ThemeProvider>
            <AuthProvider>
              <SubscriptionProvider>
                <RootNavigator />
              </SubscriptionProvider>
            </AuthProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}
