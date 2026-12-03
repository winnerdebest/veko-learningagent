import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';
import { ChevronLeft, Eye, EyeOff } from 'lucide-react-native';

import { API_BASE_URL } from '@/api/client';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { SpringButton } from '@/components/ui/SpringButton';
import { VekoCompanion } from '@/components/veko/VekoCompanion';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

function GoogleLogo({ size = 19 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <Path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <Path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
      />
      <Path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </Svg>
  );
}

function AppleLogo({ size = 19, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </Svg>
  );
}

export default function AuthScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    mode?: string;
    token?: string;
    error?: string;
  }>();
  const { colors } = useTheme();
  const { pendingOnboarding, login, register, loginWithToken } = useAuth();

  const [authMode, setAuthMode] = useState<'signup' | 'login'>(
    params.mode === 'login' ? 'login' : 'signup'
  );
  const [name, setName] = useState(pendingOnboarding?.name || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handledTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (params.mode === 'login' || params.mode === 'signup') {
      setAuthMode(params.mode);
    }
  }, [params.mode]);

  useEffect(() => {
    if (pendingOnboarding?.name && !name) {
      setName(pendingOnboarding.name);
    }
  }, [pendingOnboarding?.name, name]);

  const finishAuthNavigation = useCallback(
    (authedUser: { onboarding_completed: boolean }) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (authedUser.onboarding_completed) {
        router.replace('/(tabs)');
      } else {
        router.replace('/onboarding');
      }
    },
    [router]
  );

  const handleOAuthCallbackToken = useCallback(
    async (incomingToken: string) => {
      if (!incomingToken || handledTokenRef.current === incomingToken) return;
      handledTokenRef.current = incomingToken;
      setGoogleLoading(true);
      setErrorMsg(null);
      try {
        const authed = await loginWithToken(incomingToken);
        finishAuthNavigation(authed);
      } catch (err) {
        handledTokenRef.current = null;
        setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
      } finally {
        setGoogleLoading(false);
      }
    },
    [finishAuthNavigation, loginWithToken]
  );

  // Handle veko://auth?token=... when opened via Expo Router params
  useEffect(() => {
    if (typeof params.token === 'string' && params.token) {
      handleOAuthCallbackToken(params.token);
    } else if (typeof params.error === 'string' && params.error) {
      setGoogleLoading(false);
      if (params.error !== 'cancelled') {
        setErrorMsg('Google sign-in could not be completed. Please try again.');
      }
    }
  }, [params.token, params.error, handleOAuthCallbackToken]);

  // Also listen for deep-link URL events if screen stays mounted while browser is open
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => {
      const parsed = Linking.parse(url);
      const tok = typeof parsed.queryParams?.token === 'string' ? parsed.queryParams.token : null;
      const err = typeof parsed.queryParams?.error === 'string' ? parsed.queryParams.error : null;
      if (tok) {
        handleOAuthCallbackToken(tok);
      } else if (err) {
        setGoogleLoading(false);
        if (err !== 'cancelled') {
          setErrorMsg('Google sign-in could not be completed. Please try again.');
        }
      }
    });
    return () => sub.remove();
  }, [handleOAuthCallbackToken]);

  const handleGooglePress = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleLoading(true);
    try {
      const startUrl = `${API_BASE_URL}/api/auth/google/start?redirect_to=${encodeURIComponent('veko://auth')}`;
      await Linking.openURL(startUrl);
      // Reset spinner if user dismisses browser without completing
      setTimeout(() => setGoogleLoading(false), 4000);
    } catch {
      setGoogleLoading(false);
      setErrorMsg('Could not open Google sign-in. Please check your browser.');
    }
  };

  const handleApplePress = () => {
    Haptics.selectionAsync().catch(() => {});
    setErrorMsg(null);
    setInfoMsg('Apple Sign-In launches with our iOS App Store release. Use Google or Email for now.');
  };

  const handleSubmitEmail = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) return;
    if (authMode === 'signup' && password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const authed =
        authMode === 'signup'
          ? await register(cleanEmail, password, name.trim() || pendingOnboarding?.name || '')
          : await login(cleanEmail, password);
      finishAuthNavigation(authed);
    } catch (err) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setErrorMsg(
        err instanceof Error
          ? err.message
          : authMode === 'signup'
          ? 'Could not create your account.'
          : 'Invalid email or password.'
      );
    } finally {
      setLoading(false);
    }
  };

  const isDark = colors.mode === 'dark';
  const fromOnboarding = Boolean(pendingOnboarding);
  const firstName = (pendingOnboarding?.name || '').trim().split(/\s+/)[0];

  const headline =
    authMode === 'login'
      ? 'Welcome back'
      : fromOnboarding && firstName
      ? `Ready when you are, ${firstName}`
      : fromOnboarding
      ? 'Save your study plan'
      : 'Create your Veko account';

  const subtitle =
    authMode === 'login'
      ? 'Sign in to pick up your decks and voice sessions.'
      : fromOnboarding
      ? 'Sign up in seconds to drop your first note and start studying out loud.'
      : 'Your lectures, study decks, and progress synced across devices.';

  const emailDisabled = !email.trim() || password.length < (authMode === 'signup' ? 6 : 1);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          {router.canGoBack() ? (
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                router.back();
              }}
              hitSlop={12}
              style={[styles.backBtn, { backgroundColor: colors.surfaceSubtle }]}
            >
              <ChevronLeft size={20} color={colors.ink} strokeWidth={2.2} />
            </Pressable>
          ) : (
            <View style={styles.backPlaceholder} />
          )}
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Floating 3D Emerald-Mint Mascot */}
          <Animated.View entering={FadeIn.duration(260)} style={styles.headerBlock}>
            <VekoCompanion mood="happy" size={92} variant="mascot3d" />
            <Text style={[styles.title, { color: colors.ink }]}>{headline}</Text>
            <Text style={[styles.subtitle, { color: colors.inkSecondary }]}>{subtitle}</Text>
          </Animated.View>

          {/* Social Sign-In Buttons */}
          <Animated.View entering={FadeInDown.delay(60).duration(260)} style={styles.socialStack}>
            <Pressable
              onPress={handleGooglePress}
              disabled={googleLoading || loading}
              style={({ pressed }) => [
                styles.socialBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.borderStrong,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              {googleLoading ? (
                <ActivityIndicator size="small" color={colors.ink} />
              ) : (
                <GoogleLogo size={19} />
              )}
              <Text style={[styles.socialBtnText, { color: colors.ink }]}>
                {googleLoading ? 'Opening Google...' : 'Continue with Google'}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleApplePress}
              style={({ pressed }) => [
                styles.socialBtn,
                {
                  backgroundColor: isDark ? '#FFFFFF' : '#111111',
                  borderColor: 'transparent',
                  opacity: pressed ? 0.82 : 0.72,
                },
              ]}
            >
              <AppleLogo size={19} color={isDark ? '#000000' : '#FFFFFF'} />
              <Text style={[styles.socialBtnText, { color: isDark ? '#000000' : '#FFFFFF' }]}>
                Continue with Apple
              </Text>
              <View
                style={[
                  styles.soonPill,
                  {
                    backgroundColor: isDark
                      ? 'rgba(0, 0, 0, 0.1)'
                      : 'rgba(255, 255, 255, 0.16)',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.soonText,
                    { color: isDark ? 'rgba(0, 0, 0, 0.65)' : 'rgba(255, 255, 255, 0.82)' },
                  ]}
                >
                  iOS Soon
                </Text>
              </View>
            </Pressable>
          </Animated.View>

          {infoMsg ? (
            <Animated.View
              entering={FadeIn.duration(200)}
              style={[styles.infoBanner, { backgroundColor: colors.accentSoft }]}
            >
              <Text style={[styles.infoText, { color: colors.accent }]}>{infoMsg}</Text>
            </Animated.View>
          ) : null}

          {/* Divider */}
          <View style={styles.dividerRow}>
            <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            <Text style={[styles.dividerLabel, { color: colors.inkTertiary }]}>
              or continue with email
            </Text>
            <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
          </View>

          {/* Sign Up / Sign In Segmented Switch */}
          <Animated.View entering={FadeInDown.delay(110).duration(260)}>
            <View style={[styles.segmented, { backgroundColor: colors.surfaceSubtle }]}>
              {(['signup', 'login'] as const).map((tab) => {
                const active = authMode === tab;
                return (
                  <Pressable
                    key={tab}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setAuthMode(tab);
                      setErrorMsg(null);
                    }}
                    style={[
                      styles.segmentItem,
                      active ? { backgroundColor: colors.surface } : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        {
                          color: active ? colors.ink : colors.inkSecondary,
                          fontWeight: active ? '600' : '500',
                        },
                      ]}
                    >
                      {tab === 'signup' ? 'Create Account' : 'Sign In'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Native iOS Inset Grouped Inputs */}
            <GroupedCard padded={false} style={styles.formCard}>
              {authMode === 'signup' ? (
                <>
                  <TextInput
                    value={name}
                    onChangeText={setName}
                    placeholder="First name"
                    placeholderTextColor={colors.inkTertiary}
                    autoCapitalize="words"
                    textContentType="name"
                    style={[styles.input, { color: colors.ink }]}
                  />
                  <View style={[styles.inputDivider, { backgroundColor: colors.border }]} />
                </>
              ) : null}

              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="Email address"
                placeholderTextColor={colors.inkTertiary}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="emailAddress"
                style={[styles.input, { color: colors.ink }]}
              />
              <View style={[styles.inputDivider, { backgroundColor: colors.border }]} />

              <View style={styles.passwordRow}>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder={authMode === 'signup' ? 'Password (6+ characters)' : 'Password'}
                  placeholderTextColor={colors.inkTertiary}
                  secureTextEntry={!showPassword}
                  textContentType={authMode === 'signup' ? 'newPassword' : 'password'}
                  style={[styles.passwordInput, { color: colors.ink }]}
                />
                <Pressable
                  onPress={() => setShowPassword((v) => !v)}
                  hitSlop={10}
                  style={styles.eyeBtn}
                >
                  {showPassword ? (
                    <EyeOff size={18} color={colors.inkTertiary} strokeWidth={2} />
                  ) : (
                    <Eye size={18} color={colors.inkTertiary} strokeWidth={2} />
                  )}
                </Pressable>
              </View>
            </GroupedCard>

            {errorMsg ? (
              <Text style={[styles.errorText, { color: colors.danger }]}>{errorMsg}</Text>
            ) : null}

            <SpringButton
              label={authMode === 'signup' ? 'Create Account & Continue' : 'Sign In'}
              onPress={handleSubmitEmail}
              loading={loading}
              disabled={emailDisabled || googleLoading}
              style={styles.submitBtn}
            />
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    paddingHorizontal: 18,
    paddingTop: 6,
    height: 44,
    justifyContent: 'center',
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backPlaceholder: {
    width: 34,
    height: 34,
  },
  content: {
    paddingHorizontal: 22,
    paddingBottom: 36,
  },
  headerBlock: {
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.7,
    textAlign: 'center',
    marginTop: 10,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 310,
  },
  socialStack: {
    gap: 11,
  },
  socialBtn: {
    height: 52,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  socialBtnText: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  soonPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    marginLeft: 2,
  },
  soonText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  infoBanner: {
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADII.md,
  },
  infoText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
    textAlign: 'center',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 20,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  dividerLabel: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  segmented: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: RADII.md,
    marginBottom: 14,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: RADII.md - 2,
  },
  segmentText: {
    fontSize: 13.5,
    letterSpacing: -0.15,
  },
  formCard: {
    overflow: 'hidden',
  },
  input: {
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  inputDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  passwordInput: {
    flex: 1,
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  eyeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  errorText: {
    fontSize: 13.5,
    fontWeight: '500',
    marginTop: 10,
    marginLeft: 4,
  },
  submitBtn: {
    marginTop: 16,
  },
});
