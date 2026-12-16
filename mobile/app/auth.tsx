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
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInRight,
  FadeOut,
  FadeOutLeft,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';
import { Check, ChevronLeft, Eye, EyeOff, Mail } from 'lucide-react-native';

import { API_BASE_URL, TutorVibe } from '@/api/client';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { SpringButton } from '@/components/ui/SpringButton';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPRING_CONFIG } from '@/theme/tokens';

// Complete any pending in-app auth session on cold resume
WebBrowser.maybeCompleteAuthSession();

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const VIBE_LABELS: Record<TutorVibe, string> = {
  chill: 'Chill Study Buddy',
  savage: 'Savage Tutor',
  brainrot: 'Brainrot / ELI5',
};

function GoogleLogo({ size = 20 }: { size?: number }) {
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

function AppleLogo({ size = 20, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </Svg>
  );
}

function TactileButton({
  onPress,
  disabled,
  style,
  children,
}: {
  onPress: () => void;
  disabled?: boolean;
  style?: object;
  children: React.ReactNode;
}) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => {
        scale.value = withSpring(0.975, SPRING_CONFIG);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, SPRING_CONFIG);
      }}
      style={[style, animStyle]}
    >
      {children}
    </AnimatedPressable>
  );
}

type HandoffStage = 'idle' | 'verifying' | 'syncing' | 'done';

function AuthHandoffView({
  stage,
  firstName,
  vibeLabel,
  vibeMood,
}: {
  stage: Exclude<HandoffStage, 'idle'>;
  firstName: string;
  vibeLabel: string | null;
  vibeMood: VekoMood;
}) {
  const { colors } = useTheme();
  const pulse = useSharedValue(0.88);
  const ringOpacity = useSharedValue(0.38);

  useEffect(() => {
    if (stage === 'done') {
      pulse.value = withSpring(1.06, { damping: 14, stiffness: 180 });
      ringOpacity.value = withTiming(0.22, { duration: 300 });
      return;
    }
    pulse.value = withRepeat(
      withTiming(1.16, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
    ringOpacity.value = withRepeat(
      withTiming(0.12, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
  }, [stage, pulse, ringOpacity]);

  const haloStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
    opacity: ringOpacity.value,
  }));

  const title =
    stage === 'verifying'
      ? 'Signing you in...'
      : stage === 'syncing'
      ? vibeLabel
        ? `Saving your ${vibeLabel} plan...`
        : 'Setting up your study desk...'
      : firstName
      ? `You’re all set, ${firstName}`
      : 'You’re all set';

  const sub =
    stage === 'done'
      ? 'Opening your library now...'
      : 'Just a second while Veko syncs your account.';

  return (
    <Animated.View entering={FadeIn.duration(240)} exiting={FadeOut.duration(200)} style={styles.handoffWrap}>
      <View style={styles.haloContainer}>
        <Animated.View
          style={[
            styles.haloRing,
            { backgroundColor: colors.accent },
            haloStyle,
          ]}
        />
        <VekoCompanion
          mood={stage === 'done' ? vibeMood : 'thinking'}
          size={112}
          speaking={stage !== 'done'}
        />
        {stage === 'done' ? (
          <Animated.View
            entering={ZoomIn.springify().damping(14).stiffness(220)}
            style={[
              styles.doneCheckBadge,
              { backgroundColor: colors.accent, borderColor: colors.bg },
            ]}
          >
            <Check size={18} color={colors.accentInk} strokeWidth={3} />
          </Animated.View>
        ) : null}
      </View>

      <Animated.Text
        key={stage}
        entering={FadeInDown.duration(220)}
        style={[styles.handoffTitle, { color: colors.ink }]}
      >
        {title}
      </Animated.Text>
      <Text style={[styles.handoffSub, { color: colors.inkSecondary }]}>{sub}</Text>

      {/* Progress dots showing live step */}
      <View style={styles.handoffDots}>
        {(['verifying', 'syncing', 'done'] as const).map((s, idx) => {
          const currentIdx = stage === 'verifying' ? 0 : stage === 'syncing' ? 1 : 2;
          const active = idx <= currentIdx;
          return (
            <View
              key={s}
              style={[
                styles.handoffDot,
                {
                  backgroundColor: active ? colors.accent : colors.surfaceSubtle,
                  width: idx === currentIdx ? 22 : 8,
                },
              ]}
            />
          );
        })}
      </View>
    </Animated.View>
  );
}

export default function AuthScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    mode?: string;
    token?: string;
    error?: string;
    next?: string;
  }>();
  const { colors } = useTheme();
  const { pendingOnboarding, login, register, loginWithApple, loginWithToken } = useAuth();

  const [authMode, setAuthMode] = useState<'signup' | 'login'>(
    params.mode === 'login' ? 'login' : 'signup'
  );
  const [view, setView] = useState<'methods' | 'email'>('methods');
  const [handoffStage, setHandoffStage] = useState<HandoffStage>('idle');

  const [name, setName] = useState(pendingOnboarding?.name || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [googleOpening, setGoogleOpening] = useState(false);
  const [appleOpening, setAppleOpening] = useState(false);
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

  const runAnimatedHandoff = useCallback(
    async (authAction: () => Promise<{ onboarding_completed: boolean; name?: string }>) => {
      setErrorMsg(null);
      setInfoMsg(null);
      setHandoffStage('verifying');

      const syncTimer = setTimeout(() => {
        setHandoffStage((curr) => (curr === 'verifying' ? 'syncing' : curr));
      }, 650);

      try {
        const authed = await authAction();
        clearTimeout(syncTimer);
        setHandoffStage('done');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setTimeout(() => {
          if (authed.onboarding_completed) {
            if (params.next === 'upload') {
              router.replace('/(tabs)?openUpload=1');
            } else {
              router.replace('/(tabs)');
            }
          } else {
            router.replace('/onboarding');
          }
        }, 850);
      } catch (err) {
        clearTimeout(syncTimer);
        setHandoffStage('idle');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        throw err;
      }
    },
    [params.next, router]
  );

  const handleOAuthCallbackToken = useCallback(
    async (incomingToken: string) => {
      if (!incomingToken || handledTokenRef.current === incomingToken) return;
      handledTokenRef.current = incomingToken;
      setGoogleOpening(false);
      try {
        await runAnimatedHandoff(() => loginWithToken(incomingToken));
      } catch (err) {
        handledTokenRef.current = null;
        setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
      }
    },
    [loginWithToken, runAnimatedHandoff]
  );

  // Handle veko://auth?token=... when opened via Expo Router params
  useEffect(() => {
    if (typeof params.token === 'string' && params.token) {
      handleOAuthCallbackToken(params.token);
    } else if (typeof params.error === 'string' && params.error) {
      setGoogleOpening(false);
      if (params.error !== 'cancelled') {
        setErrorMsg('Google sign-in could not be completed. Please try again.');
      }
    }
  }, [params.token, params.error, handleOAuthCallbackToken]);

  // Also listen for deep-link URL events (fallback when external browser is used)
  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => {
      const parsed = Linking.parse(url);
      const tok = typeof parsed.queryParams?.token === 'string' ? parsed.queryParams.token : null;
      const err = typeof parsed.queryParams?.error === 'string' ? parsed.queryParams.error : null;
      if (tok) {
        handleOAuthCallbackToken(tok);
      } else if (err) {
        setGoogleOpening(false);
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
    setGoogleOpening(true);

    const redirectUri = 'veko://auth';
    const inAppUrl = `${API_BASE_URL}/api/auth/google/start?redirect_to=${encodeURIComponent(redirectUri)}&inapp=true`;

    try {
      // Open native in-app mini browser (Chrome Custom Tabs on Android / ASWebAuthenticationSession on iOS)
      const result = await WebBrowser.openAuthSessionAsync(inAppUrl, redirectUri, {
        toolbarColor: colors.bg,
        controlsColor: colors.accent,
        showInRecents: false,
      });

      setGoogleOpening(false);

      if (result.type === 'success' && result.url) {
        const parsed = Linking.parse(result.url);
        const tok = typeof parsed.queryParams?.token === 'string' ? parsed.queryParams.token : null;
        const err = typeof parsed.queryParams?.error === 'string' ? parsed.queryParams.error : null;
        if (tok) {
          await handleOAuthCallbackToken(tok);
        } else if (err && err !== 'cancelled') {
          setErrorMsg('Google sign-in could not be completed. Please try again.');
        }
      }
      // If result.type is 'cancel' or 'dismiss', stay cleanly on the 3-button gate with zero error
    } catch {
      // Graceful fallback if running on an older dev APK without expo-web-browser compiled in
      try {
        const externalUrl = `${API_BASE_URL}/api/auth/google/start?redirect_to=${encodeURIComponent(redirectUri)}`;
        await Linking.openURL(externalUrl);
        setTimeout(() => setGoogleOpening(false), 3500);
      } catch {
        setGoogleOpening(false);
        setErrorMsg('Could not open Google sign-in right now. Please try again.');
      }
    }
  };

  const handleApplePress = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setErrorMsg(null);
    setInfoMsg(null);

    if (Platform.OS !== 'ios') {
      setInfoMsg('Sign in with Apple is available on iOS. Use Google or Email on Android.');
      return;
    }

    setAppleOpening(true);
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });

      if (!credential.identityToken) {
        setAppleOpening(false);
        setErrorMsg('Apple did not return a sign-in token. Please try again.');
        return;
      }

      const fullName = [credential.fullName?.givenName, credential.fullName?.familyName]
        .filter(Boolean)
        .join(' ')
        .trim();

      setAppleOpening(false);
      await runAnimatedHandoff(() =>
        loginWithApple(credential.identityToken!, fullName || pendingOnboarding?.name || '')
      );
    } catch (err: unknown) {
      setAppleOpening(false);
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'ERR_REQUEST_CANCELED') {
        return;
      }
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Apple sign-in could not be completed. Please try again.'
      );
    }
  };

  const handleSubmitEmail = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) return;
    if (authMode === 'signup' && password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    try {
      await runAnimatedHandoff(() =>
        authMode === 'signup'
          ? register(cleanEmail, password, name.trim() || pendingOnboarding?.name || '')
          : login(cleanEmail, password)
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : authMode === 'signup'
          ? 'Could not create your account.'
          : 'Invalid email or password.'
      );
    }
  };

  const handleBack = () => {
    Haptics.selectionAsync().catch(() => {});
    setErrorMsg(null);
    setInfoMsg(null);
    if (view === 'email') {
      setView('methods');
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/onboarding');
    }
  };

  const isDark = colors.mode === 'dark';
  const fromOnboarding = Boolean(pendingOnboarding);
  const firstName = (pendingOnboarding?.name || name || '').trim().split(/\s+/)[0];
  const savedVibe = pendingOnboarding?.default_vibe
    ? VIBE_LABELS[pendingOnboarding.default_vibe]
    : null;
  const savedFocus = pendingOnboarding?.department || pendingOnboarding?.education_level || null;
  const activeMood: VekoMood = (pendingOnboarding?.default_vibe as VekoMood) || 'happy';

  if (handoffStage !== 'idle') {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <AuthHandoffView
          stage={handoffStage}
          firstName={firstName}
          vibeLabel={savedVibe}
          vibeMood={activeMood}
        />
      </SafeAreaView>
    );
  }

  const headline =
    authMode === 'login'
      ? 'Welcome back'
      : fromOnboarding && firstName
      ? `Save your plan, ${firstName}`
      : fromOnboarding
      ? 'Save your study plan'
      : 'Create your Veko account';

  const subtitle =
    authMode === 'login'
      ? 'Sign in to pick up your decks and voice sessions.'
      : fromOnboarding
      ? 'Lock in your setup so you can drop your first note and start talking with Veko.'
      : 'Your lectures, study decks, and progress synced across devices.';

  const emailDisabled = !email.trim() || password.length < (authMode === 'signup' ? 6 : 1);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Bar — keeps onboarding continuity when coming from Calibration */}
        <View style={styles.topBar}>
          <Pressable
            onPress={handleBack}
            hitSlop={12}
            style={[styles.backBtn, { backgroundColor: colors.surfaceSubtle }]}
          >
            <ChevronLeft size={20} color={colors.ink} strokeWidth={2.2} />
          </Pressable>

          {fromOnboarding && authMode === 'signup' ? (
            <View style={[styles.progressTrack, { backgroundColor: colors.surfaceSubtle }]}>
              <View style={[styles.progressFill, { backgroundColor: colors.accent }]} />
            </View>
          ) : (
            <View style={styles.flex} />
          )}

          {fromOnboarding && authMode === 'signup' ? (
            <Text style={[styles.stepTag, { color: colors.accent }]}>Final step</Text>
          ) : (
            <View style={styles.backPlaceholder} />
          )}
        </View>

        {view === 'methods' ? (
          <Animated.View
            key="methods"
            entering={FadeIn.duration(240)}
            exiting={FadeOutLeft.duration(180)}
            style={styles.methodsContainer}
          >
            {/* Center Hero */}
            <View style={styles.heroCenter}>
              <Animated.View entering={FadeInDown.springify().damping(18).stiffness(180)}>
                <VekoCompanion mood={activeMood} size={108} speaking />
              </Animated.View>

              {fromOnboarding && authMode === 'signup' && (savedVibe || savedFocus) ? (
                <Animated.View
                  entering={FadeInDown.delay(60).springify().damping(18).stiffness(180)}
                  style={[
                    styles.planPill,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.planCheck, { backgroundColor: colors.accent }]}>
                    <Check size={11} color={colors.accentInk} strokeWidth={3} />
                  </View>
                  <Text style={[styles.planPillText, { color: colors.ink }]} numberOfLines={1}>
                    {[savedVibe, savedFocus].filter(Boolean).join(' · ')}
                  </Text>
                </Animated.View>
              ) : null}

              <Animated.Text
                entering={FadeInDown.delay(100).springify().damping(18).stiffness(180)}
                style={[styles.title, { color: colors.ink }]}
              >
                {headline}
              </Animated.Text>
              <Animated.Text
                entering={FadeInDown.delay(140).duration(240)}
                style={[styles.subtitle, { color: colors.inkSecondary }]}
              >
                {subtitle}
              </Animated.Text>
            </View>

            {/* Clean 3-Button Progressive Gate with Tactile Springs */}
            <Animated.View
              entering={FadeInDown.delay(160).springify().damping(20).stiffness(190)}
              style={styles.bottomStack}
            >
              {errorMsg ? (
                <Text style={[styles.bannerError, { color: colors.danger }]}>{errorMsg}</Text>
              ) : null}

              {infoMsg ? (
                <Animated.View
                  entering={FadeIn.duration(200)}
                  style={[styles.infoBanner, { backgroundColor: colors.accentSoft }]}
                >
                  <Text style={[styles.infoText, { color: colors.accent }]}>{infoMsg}</Text>
                </Animated.View>
              ) : null}

              <TactileButton
                onPress={handleGooglePress}
                disabled={googleOpening}
                style={[
                  styles.primarySocialBtn,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.borderStrong,
                  },
                ]}
              >
                {googleOpening ? (
                  <ActivityIndicator size="small" color={colors.ink} />
                ) : (
                  <GoogleLogo size={20} />
                )}
                <Text style={[styles.socialBtnText, { color: colors.ink }]}>
                  {googleOpening ? 'Opening Google...' : 'Continue with Google'}
                </Text>
              </TactileButton>

              {Platform.OS === 'ios' ? (
                <TactileButton
                  onPress={handleApplePress}
                  disabled={appleOpening || googleOpening}
                  style={[
                    styles.primarySocialBtn,
                    {
                      backgroundColor: isDark ? '#FFFFFF' : '#111111',
                      borderColor: 'transparent',
                    },
                  ]}
                >
                  {appleOpening ? (
                    <ActivityIndicator size="small" color={isDark ? '#000000' : '#FFFFFF'} />
                  ) : (
                    <AppleLogo size={20} color={isDark ? '#000000' : '#FFFFFF'} />
                  )}
                  <Text style={[styles.socialBtnText, { color: isDark ? '#000000' : '#FFFFFF' }]}>
                    {appleOpening ? 'Signing in with Apple...' : 'Continue with Apple'}
                  </Text>
                </TactileButton>
              ) : null}

              <TactileButton
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setView('email');
                }}
                style={[
                  styles.emailTriggerBtn,
                  { backgroundColor: colors.surfaceSubtle },
                ]}
              >
                <Mail size={18} color={colors.ink} strokeWidth={2} />
                <Text style={[styles.socialBtnText, { color: colors.ink }]}>
                  Continue with Email
                </Text>
              </TactileButton>

              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setErrorMsg(null);
                  setInfoMsg(null);
                  if (authMode === 'login' && !fromOnboarding) {
                    router.replace('/onboarding');
                    return;
                  }
                  setAuthMode((m) => (m === 'signup' ? 'login' : 'signup'));
                }}
                style={styles.switchModeBtn}
              >
                <Text style={[styles.switchModeText, { color: colors.inkSecondary }]}>
                  {authMode === 'signup' ? (
                    <>
                      Already have an account?{' '}
                      <Text style={{ color: colors.accent, fontWeight: '600' }}>Sign in</Text>
                    </>
                  ) : (
                    <>
                      New to Veko?{' '}
                      <Text style={{ color: colors.accent, fontWeight: '600' }}>
                        Create account
                      </Text>
                    </>
                  )}
                </Text>
              </Pressable>
            </Animated.View>
          </Animated.View>
        ) : (
          /* Stage 2: Focused Email Form */
          <ScrollView
            contentContainerStyle={styles.emailContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Animated.View entering={FadeInRight.duration(240)}>
              <Text style={[styles.emailTitle, { color: colors.ink }]}>
                {authMode === 'signup' ? 'Sign up with email' : 'Sign in with email'}
              </Text>
              <Text style={[styles.emailSub, { color: colors.inkSecondary }]}>
                {authMode === 'signup'
                  ? firstName
                    ? `We’ll save everything under ${firstName}.`
                    : 'Enter your email and pick a password to save your decks.'
                  : 'Welcome back. Enter your email and password.'}
              </Text>

              <GroupedCard padded={false} style={styles.formCard}>
                {authMode === 'signup' && !fromOnboarding ? (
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
                  autoFocus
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
                label={authMode === 'signup' ? 'Create Account & Start Studying' : 'Sign In'}
                onPress={handleSubmitEmail}
                disabled={emailDisabled}
                style={styles.submitBtn}
              />

              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setErrorMsg(null);
                  setAuthMode((m) => (m === 'signup' ? 'login' : 'signup'));
                }}
                style={styles.switchModeBtn}
              >
                <Text style={[styles.switchModeText, { color: colors.inkSecondary }]}>
                  {authMode === 'signup' ? (
                    <>
                      Already have an account?{' '}
                      <Text style={{ color: colors.accent, fontWeight: '600' }}>Sign in</Text>
                    </>
                  ) : (
                    <>
                      Need an account?{' '}
                      <Text style={{ color: colors.accent, fontWeight: '600' }}>Sign up</Text>
                    </>
                  )}
                </Text>
              </Pressable>
            </Animated.View>
          </ScrollView>
        )}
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 6,
    height: 48,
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
  progressTrack: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    width: '100%',
    height: '100%',
    borderRadius: 3,
  },
  stepTag: {
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  methodsContainer: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingBottom: 20,
  },
  heroCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 12,
  },
  planPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 14,
    maxWidth: '92%',
  },
  planCheck: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planPillText: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  title: {
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.8,
    textAlign: 'center',
    marginTop: 14,
  },
  subtitle: {
    fontSize: 15.5,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 310,
  },
  bottomStack: {
    gap: 11,
  },
  primarySocialBtn: {
    height: 54,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  emailTriggerBtn: {
    height: 54,
    borderRadius: RADII.lg,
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
  bannerError: {
    fontSize: 13.5,
    fontWeight: '500',
    textAlign: 'center',
    marginBottom: 2,
  },
  infoBanner: {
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
  switchModeBtn: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  switchModeText: {
    fontSize: 14.5,
  },
  emailContent: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 36,
  },
  emailTitle: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  emailSub: {
    fontSize: 15,
    lineHeight: 21,
    marginTop: 6,
    marginBottom: 22,
  },
  formCard: {
    overflow: 'hidden',
  },
  input: {
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 15,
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
    paddingVertical: 15,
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
    marginTop: 18,
  },
  handoffWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  haloContainer: {
    width: 156,
    height: 156,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  haloRing: {
    position: 'absolute',
    width: 144,
    height: 144,
    borderRadius: 72,
  },
  doneCheckBadge: {
    position: 'absolute',
    bottom: 14,
    right: 16,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handoffTitle: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  handoffSub: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 21,
    marginTop: 6,
  },
  handoffDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 26,
  },
  handoffDot: {
    height: 8,
    borderRadius: 4,
  },
});
