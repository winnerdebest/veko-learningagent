import React, { useEffect, useMemo, useState } from 'react';
import {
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
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInRight,
  FadeOutLeft,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Coffee,
  Flame,
  Square,
  Volume2,
  X,
  Zap,
} from 'lucide-react-native';

import { TutorVibe } from '@/api/client';
import { CalibrationView } from '@/components/onboarding/CalibrationView';
import { MiniWaveform } from '@/components/onboarding/MiniWaveform';
import { OptionRow } from '@/components/onboarding/OptionRow';
import { useVekoSamplePlayer } from '@/components/onboarding/SampleAudioPlayer';
import { ConfettiBurst } from '@/components/ui/ConfettiBurst';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { SelectionChip } from '@/components/ui/SelectionChip';
import { SpringButton } from '@/components/ui/SpringButton';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import {
  getMiniQuizForSubject,
  isUnder13,
  PERSONA_QUIZ_REACTIONS,
  SUBJECT_CHIPS,
} from '@/data/onboardingQuiz';
import { VEKO_VOICE_SAMPLES } from '@/data/vekoVoiceSamples';
import { useAuth } from '@/context/AuthContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/theme/ThemeProvider';
import { getPersonaPalette, RADII } from '@/theme/tokens';

const AGE_BLOCK_KEY = 'veko_age_gate_blocked_v1';
const QUESTION_STEPS = 5; // 1: Age, 2: Name, 3: Subject & Level, 4: Tutor, 5: Mini-Quiz
const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

const MONTHS = [
  { num: 1, label: 'Jan' },
  { num: 2, label: 'Feb' },
  { num: 3, label: 'Mar' },
  { num: 4, label: 'Apr' },
  { num: 5, label: 'May' },
  { num: 6, label: 'Jun' },
  { num: 7, label: 'Jul' },
  { num: 8, label: 'Aug' },
  { num: 9, label: 'Sep' },
  { num: 10, label: 'Oct' },
  { num: 11, label: 'Nov' },
  { num: 12, label: 'Dec' },
];

const EDUCATION_LEVELS = ['High School', 'Undergraduate', 'Postgrad', 'Med / Law', 'Self-Study'];

const OPTIONAL_COUNTRIES = [
  { label: 'United States', system: 'US University' },
  { label: 'United Kingdom', system: 'UK / A-Level' },
  { label: 'Nigeria', system: 'WAEC / University' },
  { label: 'Canada', system: 'Canadian University' },
  { label: 'Other', system: 'General' },
];

const VIBES: {
  id: TutorVibe;
  title: string;
  subtitle: string;
  icon: typeof Coffee;
}[] = [
  {
    id: 'chill',
    title: 'Chill Study Buddy',
    subtitle: 'Calm late-night library partner who keeps you locked in.',
    icon: Coffee,
  },
  {
    id: 'savage',
    title: 'Savage Tutor',
    subtitle: 'Playful roasts on lazy guesses, refuses to let you fail.',
    icon: Flame,
  },
  {
    id: 'brainrot',
    title: 'Brainrot / ELI5',
    subtitle: 'Fast analogies that make tough lectures unforgettable.',
    icon: Zap,
  },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const { colors, mode } = useTheme();
  const reducedMotion = useReducedMotion();
  const { token, user, saveOnboarding, savePendingOnboarding } = useAuth();

  // Steps: 0=Welcome, 1=Age, 2=Name, 3=Subject&Level, 4=Tutor+Samples, 5=MiniQuiz, 6=Plan
  const [step, setStep] = useState(0);
  const [ageBlocked, setAgeBlocked] = useState(false);

  // Neutral age gate state (never sent to backend)
  const [birthMonth, setBirthMonth] = useState<number | null>(null);
  const [birthYearText, setBirthYearText] = useState('');

  // Profile fields persisted to backend
  const [name, setName] = useState(user?.name || '');
  const [subjectChip, setSubjectChip] = useState<string>(
    user?.department && SUBJECT_CHIPS.some((c) => c.id === user.department)
      ? user.department
      : SUBJECT_CHIPS[0].id
  );
  const [customSubject, setCustomSubject] = useState(
    user?.department && !SUBJECT_CHIPS.some((c) => c.id === user.department) ? user.department : ''
  );
  const [educationLevel, setEducationLevel] = useState(user?.education_level || 'Undergraduate');
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [country, setCountry] = useState(user?.country || '');
  const [examDate, setExamDate] = useState(user?.next_exam_date || '');
  const [vibe, setVibe] = useState<TutorVibe>(user?.default_vibe || 'chill');

  // Voice sample playback state
  const [playingVibe, setPlayingVibe] = useState<TutorVibe | null>(null);
  const samplePlayer = useVekoSamplePlayer(() => {
    setPlayingVibe(null);
  });

  // 5-second mini-quiz state
  const [quizChoice, setQuizChoice] = useState<number | null>(null);
  const [quizConfettiKey, setQuizConfettiKey] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const progressAnim = useSharedValue(0);

  // Check on-device-only under-13 gate flag on mount (blocks immediate retry)
  useEffect(() => {
    SecureStore.getItemAsync(AGE_BLOCK_KEY)
      .then((val) => {
        if (val === '1') {
          setAgeBlocked(true);
        }
      })
      .catch(() => {});
  }, []);

  // Redirect already-onboarded signed-in users straight to Home
  useEffect(() => {
    if (token && user?.onboarding_completed) {
      router.replace('/(tabs)');
    }
  }, [router, token, user?.onboarding_completed]);

  // Stop any playing voice sample whenever leaving Step 4
  useEffect(() => {
    if (step !== 4 && playingVibe !== null) {
      samplePlayer.stop().catch(() => {});
      setPlayingVibe(null);
    }
  }, [step, playingVibe, samplePlayer]);

  useEffect(() => {
    const pct = step >= 1 && step <= QUESTION_STEPS ? step / QUESTION_STEPS : step > QUESTION_STEPS ? 1 : 0;
    if (reducedMotion) {
      progressAnim.value = pct;
    } else {
      progressAnim.value = withSpring(pct, { damping: 22, stiffness: 200 });
    }
  }, [step, progressAnim, reducedMotion]);

  const progressBarStyle = useAnimatedStyle(() => ({
    width: `${Math.round(progressAnim.value * 100)}%`,
  }));

  const resolvedSubject = useMemo(() => {
    if (subjectChip === 'General Studies' && customSubject.trim()) {
      return customSubject.trim();
    }
    return subjectChip;
  }, [subjectChip, customSubject]);

  const activeQuiz = useMemo(() => getMiniQuizForSubject(resolvedSubject), [resolvedSubject]);
  const activePersona = getPersonaPalette(mode, vibe);

  const parsedBirthYear = useMemo(() => {
    const digits = birthYearText.replace(/[^0-9]/g, '');
    if (digits.length !== 4) return null;
    const yr = Number(digits);
    const curYear = new Date().getFullYear();
    if (yr < 1920 || yr > curYear) return null;
    return yr;
  }, [birthYearText]);

  const handleBack = () => {
    if (step > 0) {
      Haptics.selectionAsync().catch(() => {});
      setStep((s) => s - 1);
    }
  };

  const handleContinueFromAge = async () => {
    if (!birthMonth || !parsedBirthYear) return;
    if (isUnder13(parsedBirthYear, birthMonth)) {
      // Minimal on-device-only flag to prevent immediate retry; store NOTHING on backend
      await SecureStore.setItemAsync(AGE_BLOCK_KEY, '1').catch(() => {});
      setBirthMonth(null);
      setBirthYearText('');
      setName('');
      setCountry('');
      setExamDate('');
      setAgeBlocked(true);
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setStep(2);
  };

  const handleToggleSample = async (targetVibe: TutorVibe) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setVibe(targetVibe);
    if (playingVibe === targetVibe) {
      await samplePlayer.stop().catch(() => {});
      setPlayingVibe(null);
      return;
    }
    setPlayingVibe(targetVibe);
    try {
      await samplePlayer.play(targetVibe);
    } catch {
      setPlayingVibe(null);
    }
  };

  const handleSelectQuizOption = (idx: number) => {
    if (quizChoice !== null) return;
    setQuizChoice(idx);
    const correct = idx === activeQuiz.correctIndex;
    if (correct) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setQuizConfettiKey((k) => k + 1);
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
  };

  const handleFinish = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await samplePlayer.stop().catch(() => {});
      const matchedCountry = OPTIONAL_COUNTRIES.find((c) => c.label === country);
      const payload = {
        name: name.trim() || 'Student',
        department: resolvedSubject || 'General Studies',
        education_level: educationLevel,
        default_vibe: vibe,
        country: country.trim() || undefined,
        exam_system: matchedCountry?.system || undefined,
        next_exam_date: examDate.trim() || undefined,
        theme_preference: mode,
        onboarding_completed: true,
      };
      if (token && user) {
        await saveOnboarding(payload);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        router.replace('/(tabs)?openUpload=1');
      } else {
        await savePendingOnboarding(payload);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        router.replace('/auth?mode=signup&next=upload');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save your profile. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Under-13 neutral stop screen (no data persisted to backend)
  if (ageBlocked) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={styles.blockedContainer}>
          <GroupedCard style={styles.blockedCard}>
            <Text maxFontSizeMultiplier={1.4} style={[styles.blockedTitle, { color: colors.ink }]}>
              Not available right now
            </Text>
            <Text
              maxFontSizeMultiplier={1.45}
              style={[styles.blockedBody, { color: colors.inkSecondary }]}
            >
              Veko isn’t available for your age group at this time. Nothing was saved to any account.
            </Text>
          </GroupedCard>
        </View>
      </SafeAreaView>
    );
  }

  // Step 0: Vibrant Welcome Hero (using theme colors)
  if (step === 0) {
    const chillPalette = getPersonaPalette(mode, 'chill');
    const savagePalette = getPersonaPalette(mode, 'savage');
    const brainrotPalette = getPersonaPalette(mode, 'brainrot');

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View pointerEvents="none" style={styles.heroGlowWrap}>
          <Svg width="100%" height={280} viewBox="0 0 360 280">
            <Defs>
              <RadialGradient id="vekoGlow" cx="50%" cy="42%" rx="55%" ry="50%">
                <Stop offset="0%" stopColor={chillPalette.solid} stopOpacity={mode === 'dark' ? 0.28 : 0.16} />
                <Stop offset="65%" stopColor={brainrotPalette.solid} stopOpacity={mode === 'dark' ? 0.08 : 0.06} />
                <Stop offset="100%" stopColor={colors.bg} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="360" height="280" fill="url(#vekoGlow)" />
          </Svg>
        </View>

        <ScrollView
          contentContainerStyle={styles.heroContainer}
          showsVerticalScrollIndicator={false}
        >
          <Animated.View
            entering={reducedMotion ? undefined : FadeIn.duration(300)}
            style={styles.heroCenter}
          >
            <VekoCompanion mood="happy" size={142} speaking variant="mascot3d" />

            <View style={styles.heroBadgeRow}>
              <View style={[styles.heroPill, { backgroundColor: chillPalette.softBg }]}>
                <Text maxFontSizeMultiplier={1.3} style={[styles.heroPillText, { color: chillPalette.text }]}>
                  Chill
                </Text>
              </View>
              <View style={[styles.heroPill, { backgroundColor: savagePalette.softBg }]}>
                <Text maxFontSizeMultiplier={1.3} style={[styles.heroPillText, { color: savagePalette.text }]}>
                  Savage
                </Text>
              </View>
              <View style={[styles.heroPill, { backgroundColor: brainrotPalette.softBg }]}>
                <Text maxFontSizeMultiplier={1.3} style={[styles.heroPillText, { color: brainrotPalette.text }]}>
                  Brainrot
                </Text>
              </View>
            </View>

            <Text maxFontSizeMultiplier={1.35} style={[styles.heroTitle, { color: colors.ink }]}>
              Hear it. Say it.{'\n'}Ace the exam.
            </Text>

            <Text maxFontSizeMultiplier={1.4} style={[styles.heroSub, { color: colors.inkSecondary }]}>
              Drop your slides or PDF. Veko teaches it out loud and quizzes you back until it clicks.
            </Text>
          </Animated.View>

          <View style={styles.heroFooter}>
            <SpringButton
              label="Get Started"
              onPress={() => setStep(1)}
              icon={<ArrowRight size={18} color={colors.bg} strokeWidth={2.2} />}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                router.push('/auth?mode=login');
              }}
              style={styles.signInBtn}
            >
              <Text maxFontSizeMultiplier={1.4} style={[styles.signInText, { color: colors.inkSecondary }]}>
                Already have an account?{' '}
                <Text style={{ color: chillPalette.text, fontWeight: '700' }}>Sign in</Text>
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // Step 6: Personalized Study Plan Reveal + Upload CTA (Celebration #2)
  if (step === 6) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <CalibrationView
          name={name.trim()}
          subject={resolvedSubject}
          educationLevel={educationLevel}
          vibe={vibe}
          country={country}
          examDate={examDate}
          miniQuizRight={quizChoice !== null ? quizChoice === activeQuiz.correctIndex : null}
          submitting={submitting}
          errorMsg={errorMsg}
          ctaLabel="Upload your first notes"
          onComplete={handleFinish}
        />
      </SafeAreaView>
    );
  }

  const continueDisabled =
    (step === 1 && (!birthMonth || !parsedBirthYear)) ||
    (step === 2 && !name.trim()) ||
    (step === 5 && quizChoice === null);

  const handleContinue = () => {
    if (step === 1) {
      handleContinueFromAge();
      return;
    }
    if (step === 3) {
      // Reset mini-quiz if subject changed
      setQuizChoice(null);
    }
    if (step === 4) {
      samplePlayer.stop().catch(() => {});
      setPlayingVibe(null);
      setQuizChoice(null);
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setStep((s) => s + 1);
  };

  const quizCorrect = quizChoice !== null && quizChoice === activeQuiz.correctIndex;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      {/* Hidden last-resort WebView host only mounted if native sample player is unavailable */}
      {samplePlayer.FallbackHost}
      {/* Celebration #1 confetti strictly on mini-quiz step */}
      {step === 5 ? <ConfettiBurst triggerKey={quizConfettiKey} /> : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Progress Bar */}
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={handleBack}
            hitSlop={12}
            style={styles.backBtn}
          >
            <ChevronLeft size={23} color={colors.ink} strokeWidth={2.1} />
          </Pressable>

          <View style={[styles.progressTrack, { backgroundColor: colors.surfaceSubtle }]}>
            <Animated.View
              style={[
                styles.progressFill,
                { backgroundColor: step >= 4 ? activePersona.solid : colors.accent },
                progressBarStyle,
              ]}
            />
          </View>

          <Text maxFontSizeMultiplier={1.3} style={[styles.stepCounter, { color: colors.inkSecondary }]}>
            {step}/{QUESTION_STEPS}
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={[styles.scrollContent, step === 2 ? styles.centeredStep : null]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Step 1: Neutral Birth Month & Birth Year (zero hint of cutoff) */}
          {step === 1 ? (
            <Animated.View
              key="step-1"
              entering={reducedMotion ? undefined : FadeInRight.duration(200)}
              exiting={reducedMotion ? undefined : FadeOutLeft.duration(130)}
            >
              <Text maxFontSizeMultiplier={1.35} style={[styles.stepTitle, { color: colors.ink }]}>
                When were you born?
              </Text>
              <Text maxFontSizeMultiplier={1.4} style={[styles.stepSub, { color: colors.inkSecondary }]}>
                This helps us set up an age-appropriate study experience.
              </Text>

              <Text maxFontSizeMultiplier={1.35} style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                BIRTH MONTH
              </Text>
              <View style={styles.monthGrid}>
                {MONTHS.map((m) => {
                  const selected = birthMonth === m.num;
                  const chill = getPersonaPalette(mode, 'chill');
                  return (
                    <Pressable
                      key={m.num}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setBirthMonth(m.num);
                      }}
                      style={[
                        styles.monthCell,
                        {
                          backgroundColor: selected ? chill.solid : colors.surface,
                          borderColor: selected ? chill.solid : colors.borderStrong,
                        },
                      ]}
                    >
                      <Text
                        maxFontSizeMultiplier={1.3}
                        style={[
                          styles.monthText,
                          { color: selected ? chill.onSolid : colors.ink },
                        ]}
                      >
                        {m.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text
                maxFontSizeMultiplier={1.35}
                style={[styles.fieldLabel, { color: colors.inkSecondary, marginTop: 22 }]}
              >
                BIRTH YEAR
              </Text>
              <GroupedCard padded={false}>
                <TextInput
                  value={birthYearText}
                  onChangeText={(t) => setBirthYearText(t.replace(/[^0-9]/g, '').slice(0, 4))}
                  placeholder="e.g. 2004"
                  placeholderTextColor={colors.inkSecondary}
                  keyboardType="number-pad"
                  maxLength={4}
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    if (birthMonth && parsedBirthYear) handleContinueFromAge();
                  }}
                  style={[styles.groupedInput, { color: colors.ink }]}
                />
              </GroupedCard>
            </Animated.View>
          ) : null}

          {/* Step 2: First Name (calm, zero mascot spam) */}
          {step === 2 ? (
            <Animated.View
              key="step-2"
              entering={reducedMotion ? undefined : FadeInRight.duration(200)}
              exiting={reducedMotion ? undefined : FadeOutLeft.duration(130)}
              style={styles.nameWrap}
            >
              <Text maxFontSizeMultiplier={1.35} style={[styles.stepTitleCenter, { color: colors.ink }]}>
                What should Veko call you?
              </Text>
              <Text
                maxFontSizeMultiplier={1.4}
                style={[styles.stepSubCenter, { color: colors.inkSecondary }]}
              >
                Just your first name is fine.
              </Text>

              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Type your first name"
                placeholderTextColor={colors.inkSecondary}
                autoFocus
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="next"
                onSubmitEditing={() => {
                  if (name.trim()) setStep(3);
                }}
                style={[
                  styles.heroInput,
                  {
                    color: colors.ink,
                    borderBottomColor: name.trim() ? colors.accent : colors.borderStrong,
                  },
                ]}
              />
            </Animated.View>
          ) : null}

          {/* Step 3: Subject & Level (+ Optional Exam Date & Country) */}
          {step === 3 ? (
            <Animated.View
              key="step-3"
              entering={reducedMotion ? undefined : FadeInRight.duration(200)}
              exiting={reducedMotion ? undefined : FadeOutLeft.duration(130)}
            >
              <Text maxFontSizeMultiplier={1.35} style={[styles.stepTitle, { color: colors.ink }]}>
                What are you studying, {name.trim() || 'friend'}?
              </Text>
              <Text maxFontSizeMultiplier={1.4} style={[styles.stepSub, { color: colors.inkSecondary }]}>
                Pick your main subject and level so examples fit your classes.
              </Text>

              <Text maxFontSizeMultiplier={1.35} style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                SUBJECT
              </Text>
              <View style={styles.chipWrap}>
                {SUBJECT_CHIPS.map((chip) => (
                  <SelectionChip
                    key={chip.id}
                    label={chip.label}
                    selected={subjectChip === chip.id}
                    onPress={() => setSubjectChip(chip.id)}
                  />
                ))}
              </View>

              {subjectChip === 'General Studies' ? (
                <View style={styles.customSubjectWrap}>
                  <GroupedCard padded={false}>
                    <TextInput
                      value={customSubject}
                      onChangeText={setCustomSubject}
                      placeholder="Optional: type your exact course or major"
                      placeholderTextColor={colors.inkSecondary}
                      autoCapitalize="words"
                      style={[styles.groupedInput, { color: colors.ink }]}
                    />
                  </GroupedCard>
                </View>
              ) : null}

              <Text
                maxFontSizeMultiplier={1.35}
                style={[styles.fieldLabel, { color: colors.inkSecondary, marginTop: 22 }]}
              >
                LEVEL
              </Text>
              <View style={styles.chipWrap}>
                {EDUCATION_LEVELS.map((lvl) => (
                  <SelectionChip
                    key={lvl}
                    label={lvl}
                    selected={educationLevel === lvl}
                    onPress={() => setEducationLevel(lvl)}
                  />
                ))}
              </View>

              {/* Collapsible Optional Exam Date & Country */}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showOptionalDetails }}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setShowOptionalDetails((v) => !v);
                }}
                style={[
                  styles.optionalToggle,
                  { backgroundColor: colors.surface, borderColor: colors.borderStrong },
                ]}
              >
                <Text maxFontSizeMultiplier={1.4} style={[styles.optionalToggleText, { color: colors.ink }]}>
                  Optional: Exam date & country
                </Text>
                {showOptionalDetails ? (
                  <ChevronUp size={18} color={colors.inkSecondary} />
                ) : (
                  <ChevronDown size={18} color={colors.inkSecondary} />
                )}
              </Pressable>

              {showOptionalDetails ? (
                <View style={styles.optionalBody}>
                  <Text maxFontSizeMultiplier={1.35} style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                    NEXT EXAM DATE (OPTIONAL)
                  </Text>
                  <GroupedCard padded={false}>
                    <TextInput
                      value={examDate}
                      onChangeText={setExamDate}
                      placeholder="e.g. May 2027, Next Friday, Finals Week"
                      placeholderTextColor={colors.inkSecondary}
                      style={[styles.groupedInput, { color: colors.ink }]}
                    />
                  </GroupedCard>

                  <Text
                    maxFontSizeMultiplier={1.35}
                    style={[styles.fieldLabel, { color: colors.inkSecondary, marginTop: 16 }]}
                  >
                    COUNTRY / SYSTEM (OPTIONAL)
                  </Text>
                  <View style={styles.chipWrap}>
                    {OPTIONAL_COUNTRIES.map((c) => (
                      <SelectionChip
                        key={c.label}
                        label={c.label}
                        selected={country === c.label}
                        onPress={() => setCountry(country === c.label ? '' : c.label)}
                      />
                    ))}
                  </View>
                </View>
              ) : null}
            </Animated.View>
          ) : null}

          {/* Step 4: Pick Your Tutor + Bundled "Hear Veko" Samples (no mic permission!) */}
          {step === 4 ? (
            <Animated.View
              key="step-4"
              entering={reducedMotion ? undefined : FadeInRight.duration(200)}
              exiting={reducedMotion ? undefined : FadeOutLeft.duration(130)}
            >
              <Text maxFontSizeMultiplier={1.35} style={[styles.stepTitle, { color: colors.ink }]}>
                Pick your tutor’s vibe.
              </Text>
              <Text maxFontSizeMultiplier={1.4} style={[styles.stepSub, { color: colors.inkSecondary }]}>
                Tap Hear Veko to preview each voice — you can switch anytime.
              </Text>

              {/* Active Sample Transcript Preview Box */}
              <View
                style={[
                  styles.sampleStage,
                  {
                    backgroundColor: activePersona.softBg,
                    borderColor: activePersona.border,
                  },
                ]}
              >
                <View style={styles.sampleStageTop}>
                  <MiniWaveform active={playingVibe === vibe} color={activePersona.text} />
                  <Text
                    maxFontSizeMultiplier={1.35}
                    style={[styles.sampleStageLabel, { color: activePersona.text }]}
                  >
                    {playingVibe === vibe ? 'Playing sample…' : 'Voice preview'}
                  </Text>
                </View>
                <Text maxFontSizeMultiplier={1.4} style={[styles.sampleQuote, { color: colors.ink }]}>
                  “{VEKO_VOICE_SAMPLES[vibe].transcript}”
                </Text>
              </View>

              <View style={styles.optionStack}>
                {VIBES.map((item, idx) => {
                  const Icon = item.icon;
                  const active = vibe === item.id;
                  const pal = getPersonaPalette(mode, item.id);
                  const isPlayingThis = playingVibe === item.id;

                  return (
                    <OptionRow
                      key={item.id}
                      index={idx}
                      title={item.title}
                      subtitle={item.subtitle}
                      selected={active}
                      accentColor={pal.solid}
                      accentInk={pal.onSolid}
                      accentSoft={pal.softBg}
                      onPress={() => setVibe(item.id)}
                      icon={
                        <Icon
                          size={19}
                          color={active ? pal.onSolid : pal.text}
                          strokeWidth={2}
                        />
                      }
                      trailing={
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={
                            isPlayingThis
                              ? `Stop ${item.title} voice sample`
                              : `Hear ${item.title} voice sample`
                          }
                          onPress={(e) => {
                            e.stopPropagation();
                            handleToggleSample(item.id);
                          }}
                          style={[
                            styles.hearBtn,
                            {
                              backgroundColor: isPlayingThis ? pal.solid : colors.surface,
                              borderColor: pal.border,
                            },
                          ]}
                        >
                          {isPlayingThis ? (
                            <Square size={12} color={pal.onSolid} fill={pal.onSolid} />
                          ) : (
                            <Volume2 size={14} color={pal.text} strokeWidth={2.2} />
                          )}
                          <Text
                            maxFontSizeMultiplier={1.25}
                            style={[
                              styles.hearBtnText,
                              { color: isPlayingThis ? pal.onSolid : pal.text },
                            ]}
                          >
                            {isPlayingThis ? 'Stop' : 'Hear Veko'}
                          </Text>
                        </Pressable>
                      }
                    />
                  );
                })}
              </View>
            </Animated.View>
          ) : null}

          {/* Step 5: 5-Second Subject Mini-Quiz (Pre-written bank + Celebration #1) */}
          {step === 5 ? (
            <Animated.View
              key="step-5"
              entering={reducedMotion ? undefined : FadeInRight.duration(200)}
              exiting={reducedMotion ? undefined : FadeOutLeft.duration(130)}
            >
              <View style={[styles.quizTopicPill, { backgroundColor: activePersona.softBg }]}>
                <Text maxFontSizeMultiplier={1.3} style={[styles.quizTopicText, { color: activePersona.text }]}>
                  {activeQuiz.topicTag}
                </Text>
              </View>

              <Text maxFontSizeMultiplier={1.35} style={[styles.quizQuestion, { color: colors.ink }]}>
                {activeQuiz.question}
              </Text>

              <View style={styles.quizOptionStack}>
                {activeQuiz.options.map((opt, idx) => {
                  const answered = quizChoice !== null;
                  const isPicked = quizChoice === idx;
                  const isCorrectOpt = idx === activeQuiz.correctIndex;
                  const chillPal = getPersonaPalette(mode, 'chill');
                  const savagePal = getPersonaPalette(mode, 'savage');

                  let cardBg = colors.surface;
                  let borderColor = colors.borderStrong;
                  let badgeBg = colors.surfaceSubtle;
                  let badgeTextColor = colors.ink;

                  if (answered && isCorrectOpt) {
                    cardBg = chillPal.softBg;
                    borderColor = chillPal.solid;
                    badgeBg = chillPal.solid;
                    badgeTextColor = chillPal.onSolid;
                  } else if (answered && isPicked && !isCorrectOpt) {
                    cardBg = savagePal.softBg;
                    borderColor = savagePal.solid;
                    badgeBg = savagePal.solid;
                    badgeTextColor = savagePal.onSolid;
                  }

                  return (
                    <Pressable
                      key={opt}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isPicked, disabled: answered }}
                      disabled={answered}
                      onPress={() => handleSelectQuizOption(idx)}
                      style={[
                        styles.quizOptionCard,
                        {
                          backgroundColor: cardBg,
                          borderColor,
                          opacity: answered && !isCorrectOpt && !isPicked ? 0.6 : 1,
                        },
                      ]}
                    >
                      <View style={[styles.quizLetterBadge, { backgroundColor: badgeBg }]}>
                        {answered && isCorrectOpt ? (
                          <Check size={14} color={badgeTextColor} strokeWidth={2.8} />
                        ) : answered && isPicked && !isCorrectOpt ? (
                          <X size={14} color={badgeTextColor} strokeWidth={2.8} />
                        ) : (
                          <Text
                            maxFontSizeMultiplier={1.25}
                            style={[styles.quizLetterText, { color: badgeTextColor }]}
                          >
                            {OPTION_LETTERS[idx]}
                          </Text>
                        )}
                      </View>
                      <Text maxFontSizeMultiplier={1.4} style={[styles.quizOptionText, { color: colors.ink }]}>
                        {opt}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Celebration #1: Mascot + Fixed In-Character Persona Reaction ONLY after answering */}
              {quizChoice !== null ? (
                <Animated.View
                  entering={reducedMotion ? undefined : FadeInDown.duration(240)}
                  style={[
                    styles.reactionCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: activePersona.border,
                    },
                  ]}
                >
                  <VekoCompanion mood={vibe as VekoMood} size={56} speaking />
                  <View style={styles.flex}>
                    <Text
                      maxFontSizeMultiplier={1.35}
                      style={[styles.reactionLine, { color: colors.ink }]}
                    >
                      {quizCorrect
                        ? PERSONA_QUIZ_REACTIONS[vibe].right
                        : PERSONA_QUIZ_REACTIONS[vibe].wrong}
                    </Text>
                    <Text
                      maxFontSizeMultiplier={1.35}
                      style={[styles.reactionExplain, { color: colors.inkSecondary }]}
                    >
                      {activeQuiz.explanation}
                    </Text>
                  </View>
                </Animated.View>
              ) : null}
            </Animated.View>
          ) : null}
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.bg }]}>
          <SpringButton
            label={step === 5 ? 'See My Study Plan' : 'Continue'}
            disabled={continueDisabled}
            onPress={handleContinue}
            icon={<ArrowRight size={18} color={colors.bg} strokeWidth={2.2} />}
          />
        </View>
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
  heroGlowWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  heroContainer: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 22,
  },
  heroCenter: {
    alignItems: 'center',
    marginTop: 18,
  },
  heroBadgeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 18,
    marginBottom: 18,
  },
  heroPill: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  heroPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  heroTitle: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -1,
    textAlign: 'center',
    lineHeight: 40,
  },
  heroSub: {
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
    marginTop: 12,
    maxWidth: 320,
  },
  heroFooter: {
    gap: 12,
    marginTop: 28,
  },
  signInBtn: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  signInText: {
    fontSize: 15,
  },
  blockedContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  blockedCard: {
    padding: 24,
    gap: 10,
  },
  blockedTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  blockedBody: {
    fontSize: 15,
    lineHeight: 22,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    flex: 1,
    height: 7,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADII.pill,
  },
  stepCounter: {
    fontSize: 13,
    fontWeight: '600',
    minWidth: 30,
    textAlign: 'right',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 24,
  },
  centeredStep: {
    justifyContent: 'center',
  },
  stepTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.6,
    lineHeight: 32,
  },
  stepTitleCenter: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.6,
    textAlign: 'center',
    lineHeight: 32,
  },
  stepSub: {
    fontSize: 15,
    lineHeight: 21,
    marginTop: 6,
    marginBottom: 22,
  },
  stepSubCenter: {
    fontSize: 15,
    lineHeight: 21,
    marginTop: 6,
    marginBottom: 28,
    textAlign: 'center',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  monthCell: {
    width: '23%',
    minHeight: 44,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  monthText: {
    fontSize: 14,
    fontWeight: '700',
  },
  nameWrap: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  heroInput: {
    width: '100%',
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
    paddingVertical: 14,
    borderBottomWidth: 2,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  customSubjectWrap: {
    marginTop: 12,
  },
  groupedInput: {
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  optionalToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
    paddingHorizontal: 15,
    paddingVertical: 13,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  optionalToggleText: {
    fontSize: 14,
    fontWeight: '600',
  },
  optionalBody: {
    marginTop: 14,
  },
  sampleStage: {
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    padding: 14,
    marginBottom: 16,
    gap: 8,
  },
  sampleStageTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sampleStageLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  sampleQuote: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  optionStack: {
    gap: 12,
  },
  hearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1.5,
  },
  hearBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  quizTopicPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    marginBottom: 12,
  },
  quizTopicText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  quizQuestion: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    lineHeight: 29,
    marginBottom: 18,
  },
  quizOptionStack: {
    gap: 10,
  },
  quizOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    gap: 12,
  },
  quizLetterBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quizLetterText: {
    fontSize: 13,
    fontWeight: '800',
  },
  quizOptionText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
  },
  reactionCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginTop: 18,
    padding: 15,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
  },
  reactionLine: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 21,
  },
  reactionExplain: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
