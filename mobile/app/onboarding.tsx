import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInRight,
  FadeOutLeft,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  ArrowRight,
  BookOpen,
  Brain,
  Check,
  ChevronLeft,
  Clock,
  Code2,
  Cpu,
  Dna,
  EyeOff,
  Layers,
  Scale,
  Square,
  Stethoscope,
  TrendingUp,
  Volume2,
  X,
} from 'lucide-react-native';

import { TutorVibe } from '@/api/client';
import { CalibrationView } from '@/components/onboarding/CalibrationView';
import { MiniWaveform } from '@/components/onboarding/MiniWaveform';
import { OnboardingButton } from '@/components/onboarding/OnboardingButton';
import { OptionRow } from '@/components/onboarding/OptionRow';
import { useVekoSamplePlayer } from '@/components/onboarding/SampleAudioPlayer';
import { SubjectBentoTile } from '@/components/onboarding/SubjectBentoTile';
import { VekoSpeechHeader } from '@/components/onboarding/VekoSpeechHeader';
import { ConfettiBurst } from '@/components/ui/ConfettiBurst';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import {
  deriveStartingLevel,
  getQuizQuestionsForSubject,
  isAgeUnder13,
  isRealSubjectChip,
  PERSONA_QUIZ_REACTIONS,
  SubjectChipId,
} from '@/data/onboardingQuiz';
import { VEKO_VOICE_SAMPLES } from '@/data/vekoVoiceSamples';
import { useAuth } from '@/context/AuthContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useScreenReader } from '@/hooks/useScreenReader';
import { trackOnboardingEvent } from '@/services/onboardingAnalytics';
import { useTheme } from '@/theme/ThemeProvider';
import {
  getBrandAccent,
  getPersonaPalette,
  PersonaPalette,
  RADII,
  SPRING_CONFIG,
  ThemeMode,
} from '@/theme/tokens';

const AGE_BLOCK_KEY = 'veko_age_gate_blocked_v1';
const AUTO_ADVANCE_MS = 300;
const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

const GOALS = [
  {
    id: 'Cramming last minute',
    title: 'Ace an upcoming exam',
    subtitle: 'Focus on high-yield exam traps',
    icon: Clock,
  },
  {
    id: 'Zoning out reading PDFs',
    title: 'Stop zoning out on PDFs',
    subtitle: 'Turn long slides into voice talks',
    icon: EyeOff,
  },
  {
    id: 'Blanking during exams',
    title: 'Stop blanking on tests',
    subtitle: 'Drill active recall out loud',
    icon: Brain,
  },
  {
    id: 'Dense complex concepts',
    title: 'Make hard topics click',
    subtitle: 'Plain-English explanations',
    icon: Layers,
  },
] as const;

interface SubjectTileSpec {
  id: SubjectChipId;
  label: string;
  icon: typeof Dna;
  tint: Record<ThemeMode, { icon: string; bg: string }>;
}

const SUBJECT_BENTO: SubjectTileSpec[] = [
  {
    id: 'Biology',
    label: 'Biology',
    icon: Dna,
    tint: {
      paper: { icon: '#059669', bg: 'rgba(5, 150, 105, 0.12)' },
      dark: { icon: '#34D399', bg: 'rgba(52, 211, 153, 0.16)' },
    },
  },
  {
    id: 'Computer Science',
    label: 'Computer Science',
    icon: Code2,
    tint: {
      paper: { icon: '#2563EB', bg: 'rgba(37, 99, 235, 0.12)' },
      dark: { icon: '#60A5FA', bg: 'rgba(96, 165, 250, 0.16)' },
    },
  },
  {
    id: 'Medicine / Nursing',
    label: 'Medicine',
    icon: Stethoscope,
    tint: {
      paper: { icon: '#DC2626', bg: 'rgba(220, 38, 38, 0.11)' },
      dark: { icon: '#F87171', bg: 'rgba(248, 113, 113, 0.16)' },
    },
  },
  {
    id: 'Law',
    label: 'Law',
    icon: Scale,
    tint: {
      paper: { icon: '#B45309', bg: 'rgba(217, 119, 6, 0.13)' },
      dark: { icon: '#FBBF24', bg: 'rgba(251, 191, 36, 0.16)' },
    },
  },
  {
    id: 'Business / Econ',
    label: 'Business',
    icon: TrendingUp,
    tint: {
      paper: { icon: '#0D9488', bg: 'rgba(13, 148, 136, 0.12)' },
      dark: { icon: '#2DD4BF', bg: 'rgba(45, 212, 191, 0.16)' },
    },
  },
  {
    id: 'Engineering',
    label: 'Engineering',
    icon: Cpu,
    tint: {
      paper: { icon: '#C2410C', bg: 'rgba(234, 88, 12, 0.12)' },
      dark: { icon: '#FB923C', bg: 'rgba(251, 146, 60, 0.16)' },
    },
  },
  {
    id: 'Psychology',
    label: 'Psychology',
    icon: Brain,
    tint: {
      paper: { icon: '#7C3AED', bg: 'rgba(124, 58, 237, 0.12)' },
      dark: { icon: '#A78BFA', bg: 'rgba(167, 139, 250, 0.16)' },
    },
  },
  {
    id: 'Other',
    label: 'Other',
    icon: BookOpen,
    tint: {
      paper: { icon: '#475569', bg: 'rgba(71, 85, 105, 0.12)' },
      dark: { icon: '#CBD5E1', bg: 'rgba(203, 213, 225, 0.15)' },
    },
  },
];

const TUTOR_OPTIONS: {
  id: TutorVibe;
  shortName: string;
  title: string;
  tagline: string;
  traits: [string, string, string];
  mascotBody: string;
  mascotInk: string;
}[] = [
  {
    id: 'chill',
    shortName: 'Chill',
    title: 'Chill Study Buddy',
    tagline: 'Calm, patient, step by step',
    traits: ['Patient', 'Clear', 'Low pressure'],
    mascotBody: '#14B882',
    mascotInk: '#0B1F19',
  },
  {
    id: 'savage',
    shortName: 'Savage',
    title: 'Savage Tutor',
    tagline: 'Direct feedback, zero excuses',
    traits: ['Direct', 'Playful roasts', 'Exam focused'],
    mascotBody: '#EF4444',
    mascotInk: '#1F0A0A',
  },
  {
    id: 'brainrot',
    shortName: 'Brainrot',
    title: 'Brainrot / ELI5',
    tagline: 'Fast analogies that actually stick',
    traits: ['Fast paced', 'Analogies', 'Memorable'],
    mascotBody: '#F59E0B',
    mascotInk: '#1E1404',
  },
];

interface TutorExpandableCardProps {
  item: (typeof TUTOR_OPTIONS)[number];
  selected: boolean;
  palette: PersonaPalette;
  mode: ThemeMode;
  canPlaySamples: boolean;
  isPlaying: boolean;
  onSelect: () => void;
  onToggleSample: () => void;
}

/**
 * Equal-size Tutor card with persona avatar; selecting expands it in place
 * with the sample quote, three trait chips, and feature-detected Play pill.
 */
function TutorExpandableCard({
  item,
  selected,
  palette,
  mode,
  canPlaySamples,
  isPlaying,
  onSelect,
  onToggleSample,
}: TutorExpandableCardProps) {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  useEffect(() => {
    if (selected && !reducedMotion) {
      scale.value = withSequence(
        withTiming(0.975, { duration: 55 }),
        withSpring(1.015, { damping: 13, stiffness: 320 }),
        withSpring(1, SPRING_CONFIG)
      );
    }
  }, [selected, reducedMotion, scale]);

  const cardAnim = useAnimatedStyle(() => ({
    transform: [{ scale: reducedMotion ? 1 : scale.value }],
  }));

  const showSavageDarkGlow = item.id === 'savage' && mode === 'dark';

  return (
    <Animated.View style={cardAnim}>
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          onSelect();
        }}
        style={[
          styles.tutorCard,
          {
            backgroundColor: selected ? palette.softBg : colors.surface,
            borderColor: selected ? palette.border : colors.borderStrong,
            borderWidth: selected ? 2 : 1.5,
          },
        ]}
      >
        {showSavageDarkGlow ? (
          <View pointerEvents="none" style={styles.savageGlowLayer}>
            <Svg width="100%" height="100%" viewBox="0 0 340 160" preserveAspectRatio="none">
              <Defs>
                <RadialGradient id="savageEdge" cx="10%" cy="40%" rx="65%" ry="90%">
                  <Stop offset="0%" stopColor="#EF4444" stopOpacity={selected ? 0.24 : 0.12} />
                  <Stop offset="100%" stopColor="#1C1C1E" stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="340" height="160" fill="url(#savageEdge)" />
            </Svg>
          </View>
        ) : null}

        <View style={styles.tutorHeaderRow}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <VekoCompanion mood={item.id as VekoMood} size={48} compact speaking={isPlaying} />
          </View>

          <View style={styles.tutorTextCol}>
            <Text maxFontSizeMultiplier={1.35} style={[styles.tutorTitle, { color: colors.ink }]}>
              {item.title}
            </Text>
            <Text
              maxFontSizeMultiplier={1.35}
              style={[styles.tutorTagline, { color: colors.inkSecondary }]}
            >
              {item.tagline}
            </Text>
          </View>

          <View
            style={[
              styles.tutorRadio,
              {
                backgroundColor: selected ? palette.solid : colors.surface,
                borderColor: selected ? palette.solid : colors.borderStrong,
              },
            ]}
          >
            {selected ? <Check size={13} color={palette.onSolid} strokeWidth={2.8} /> : null}
          </View>
        </View>

        {selected ? (
          <Animated.View
            entering={reducedMotion ? undefined : FadeInDown.duration(180)}
            style={[styles.tutorExpanded, { borderTopColor: colors.border }]}
          >
            <Text maxFontSizeMultiplier={1.35} style={[styles.tutorQuote, { color: colors.ink }]}>
              “{VEKO_VOICE_SAMPLES[item.id].transcript}”
            </Text>

            <View style={styles.tutorBottomRow}>
              <View style={styles.traitRow}>
                {item.traits.map((trait) => (
                  <View
                    key={trait}
                    style={[styles.traitChip, { backgroundColor: colors.surface }]}
                  >
                    <Text
                      maxFontSizeMultiplier={1.2}
                      style={[styles.traitChipText, { color: palette.text }]}
                    >
                      {trait}
                    </Text>
                  </View>
                ))}
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  isPlaying
                    ? `Stop ${item.title} voice sample`
                    : `Play ${item.title} voice sample`
                }
                onPress={(e) => {
                  e.stopPropagation();
                  onToggleSample();
                }}
                style={[
                  styles.playPill,
                  {
                    backgroundColor: isPlaying ? palette.solid : colors.surface,
                    borderColor: palette.border,
                    opacity: canPlaySamples ? 1 : 0.72,
                  },
                ]}
              >
                {isPlaying ? (
                  <>
                    <Square size={11} color={palette.onSolid} fill={palette.onSolid} />
                    <MiniWaveform active color={palette.onSolid} />
                  </>
                ) : (
                  <>
                    <Volume2 size={14} color={palette.text} strokeWidth={2.2} />
                    <Text
                      maxFontSizeMultiplier={1.2}
                      style={[styles.playPillText, { color: palette.text }]}
                    >
                      Play
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          </Animated.View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

export default function OnboardingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ preview?: string }>();
  const isPreviewMode = params.preview === '1';

  const { colors, mode } = useTheme();
  const { fontScale } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const screenReaderEnabled = useScreenReader();
  const { token, user, saveOnboarding, savePendingOnboarding } = useAuth();

  // Steps: 0=Welcome, 1=Age, 2=Name, 3=Goal, 4=Subject, 5=Tutor, 6=Quiz (skipped for Other), 7=Plan Reveal
  const [step, setStep] = useState(0);
  const [ageBlocked, setAgeBlocked] = useState(false);

  // Neutral single-number age state (never sent to backend or analytics)
  const [ageText, setAgeText] = useState('');
  const [ageError, setAgeError] = useState<string | null>(null);

  // Profile choices (Goal, Subject, and Tutor all start unselected)
  const [name, setName] = useState('');
  const [goalId, setGoalId] = useState<string>('');
  const [subjectChip, setSubjectChip] = useState<SubjectChipId | ''>('');
  const [customSubject, setCustomSubject] = useState('');
  const [selectedVibe, setSelectedVibe] = useState<TutorVibe | null>(null);

  // Feature-detected playback-only sample player (zero mic permission; hides Play pill if missing)
  const [playingVibe, setPlayingVibe] = useState<TutorVibe | null>(null);
  const samplePlayer = useVekoSamplePlayer(() => {
    setPlayingVibe(null);
  });

  // 2-question real subject quiz state (only used when a real subject chip was picked)
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizChoice, setQuizChoice] = useState<number | null>(null);
  const [quizCorrectCount, setQuizCorrectCount] = useState(0);
  const [quizAnsweredCount, setQuizAnsweredCount] = useState(0);
  const [quizConfettiKey, setQuizConfettiKey] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const progressAnim = useSharedValue(0);

  const clearAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearAutoAdvance();
  }, [clearAutoAdvance]);

  // Check on-device-only under-13 block flag on mount
  useEffect(() => {
    if (isPreviewMode) return;
    SecureStore.getItemAsync(AGE_BLOCK_KEY)
      .then((val) => {
        if (val === '1') setAgeBlocked(true);
      })
      .catch(() => {});
  }, [isPreviewMode]);

  useEffect(() => {
    trackOnboardingEvent({ name: 'onboarding_welcome_viewed', theme_mode: mode });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Redirect already-onboarded signed-in users unless previewing
  useEffect(() => {
    if (!isPreviewMode && token && user?.onboarding_completed) {
      router.replace('/(tabs)');
    }
  }, [isPreviewMode, router, token, user?.onboarding_completed]);

  // Stop any playing voice sample when leaving Tutor step
  useEffect(() => {
    if (step !== 5 && playingVibe !== null) {
      samplePlayer.stop().catch(() => {});
      setPlayingVibe(null);
    }
  }, [step, playingVibe, samplePlayer]);

  const hasQuiz = subjectChip !== 'Other';
  const totalProgressSteps = hasQuiz ? 7 : 6;
  const displayStepNumber =
    step === 7 ? totalProgressSteps : Math.min(step, totalProgressSteps);

  // Progress bar counts EVERY screen including Plan Reveal and reaches 100% ONLY at Plan Reveal
  useEffect(() => {
    const pct = step <= 0 ? 0 : displayStepNumber / totalProgressSteps;
    if (reducedMotion) {
      progressAnim.value = pct;
    } else {
      progressAnim.value = withSpring(pct, { damping: 22, stiffness: 200 });
    }
  }, [step, displayStepNumber, totalProgressSteps, progressAnim, reducedMotion]);

  const progressBarStyle = useAnimatedStyle(() => ({
    width: `${Math.round(progressAnim.value * 100)}%`,
  }));

  const brand = getBrandAccent(mode);
  const activeAccent: PersonaPalette =
    step >= 5 && selectedVibe ? getPersonaPalette(mode, selectedVibe) : brand;
  const resolvedVibe: TutorVibe = selectedVibe || 'chill';
  const selectedTutorMeta = TUTOR_OPTIONS.find((t) => t.id === selectedVibe) || null;

  const resolvedSubject = useMemo(() => {
    if (subjectChip === 'Other') {
      return customSubject.trim();
    }
    return subjectChip;
  }, [subjectChip, customSubject]);

  const quizQuestions = useMemo(
    () => (isRealSubjectChip(subjectChip) ? getQuizQuestionsForSubject(subjectChip) : []),
    [subjectChip]
  );
  const currentQuiz = quizQuestions[quizIndex] || null;
  const startingLevel = useMemo(
    () => (hasQuiz ? deriveStartingLevel(quizCorrectCount, quizAnsweredCount) : null),
    [hasQuiz, quizCorrectCount, quizAnsweredCount]
  );

  const singleColBento = fontScale > 1.5;
  const growBento = fontScale > 1.25;

  const parsedAge = useMemo(() => {
    const clean = ageText.replace(/[^0-9]/g, '');
    if (!clean) return null;
    const num = Number(clean);
    return Number.isFinite(num) ? num : null;
  }, [ageText]);

  const resetQuizState = useCallback(() => {
    setQuizIndex(0);
    setQuizChoice(null);
    setQuizCorrectCount(0);
    setQuizAnsweredCount(0);
  }, []);

  const handleBack = () => {
    clearAutoAdvance();
    Haptics.selectionAsync().catch(() => {});
    if (step === 7) {
      setStep(hasQuiz ? 6 : 5);
      return;
    }
    if (step === 6 && quizIndex > 0) {
      resetQuizState();
      return;
    }
    if (step > 0) {
      setStep((s) => s - 1);
    }
  };

  const handleContinueFromAge = async () => {
    if (parsedAge === null || parsedAge < 1 || parsedAge > 99) {
      setAgeError('Please enter a valid age.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      return;
    }
    setAgeError(null);
    if (isAgeUnder13(parsedAge)) {
      if (!isPreviewMode) {
        await SecureStore.setItemAsync(AGE_BLOCK_KEY, '1').catch(() => {});
      }
      setAgeText('');
      setName('');
      setGoalId('');
      setSubjectChip('');
      setCustomSubject('');
      setSelectedVibe(null);
      setAgeBlocked(true);
      return;
    }
    setStep(2);
  };

  const handleSelectGoal = (id: string) => {
    clearAutoAdvance();
    setGoalId(id);
    trackOnboardingEvent({ name: 'onboarding_goal_selected', goal_id: id });
    if (!screenReaderEnabled) {
      autoAdvanceTimerRef.current = setTimeout(() => {
        setStep(4);
      }, AUTO_ADVANCE_MS);
    }
  };

  const handleSelectSubject = (id: SubjectChipId) => {
    clearAutoAdvance();
    setSubjectChip(id);
    resetQuizState();
    trackOnboardingEvent({ name: 'onboarding_subject_selected', subject_chip_id: id });
    if (id === 'Other') {
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: !reducedMotion });
      }, 120);
      return;
    }
    if (!screenReaderEnabled) {
      autoAdvanceTimerRef.current = setTimeout(() => {
        setStep(5);
      }, AUTO_ADVANCE_MS);
    }
  };

  const handleToggleSample = async (targetVibe: TutorVibe) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSelectedVibe(targetVibe);
    if (!samplePlayer.canPlaySamples) {
      Alert.alert(
        'Voice preview ready in next build',
        'The audio clips are bundled. Install the new EAS dev build to hear Veko speak here.'
      );
      return;
    }
    if (playingVibe === targetVibe) {
      await samplePlayer.stop().catch(() => {});
      setPlayingVibe(null);
      return;
    }
    setPlayingVibe(targetVibe);
    trackOnboardingEvent({ name: 'onboarding_tutor_sample_played', vibe: targetVibe });
    try {
      await samplePlayer.play(targetVibe);
    } catch {
      setPlayingVibe(null);
    }
  };

  const handleSelectQuizOption = (idx: number) => {
    if (quizChoice !== null || !currentQuiz) return;
    setQuizChoice(idx);
    const correct = idx === currentQuiz.correctIndex;
    setQuizAnsweredCount((c) => c + 1);
    if (correct) {
      setQuizCorrectCount((c) => c + 1);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setQuizConfettiKey((k) => k + 1);
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    trackOnboardingEvent({
      name: 'onboarding_miniquiz_answered',
      subject_chip_id: subjectChip || 'Other',
      vibe: resolvedVibe,
      correct,
    });
  };

  const handleSkipQuiz = () => {
    Haptics.selectionAsync().catch(() => {});
    resetQuizState();
    setStep(7);
  };

  const handleContinue = () => {
    clearAutoAdvance();
    if (step === 1) {
      handleContinueFromAge();
      return;
    }
    if (step === 2) {
      trackOnboardingEvent({ name: 'onboarding_name_completed', step_index: 2 });
      setStep(3);
      return;
    }
    if (step === 3) {
      setStep(4);
      return;
    }
    if (step === 4) {
      setStep(5);
      return;
    }
    if (step === 5 && selectedVibe) {
      samplePlayer.stop().catch(() => {});
      setPlayingVibe(null);
      trackOnboardingEvent({ name: 'onboarding_tutor_selected', vibe: selectedVibe });
      resetQuizState();
      setStep(hasQuiz ? 6 : 7);
      return;
    }
    if (step === 6 && quizChoice !== null) {
      if (quizIndex < quizQuestions.length - 1) {
        setQuizIndex((i) => i + 1);
        setQuizChoice(null);
      } else {
        setStep(7);
      }
    }
  };

  const handleCompleteOnboarding = async (goToUpload: boolean) => {
    if (isPreviewMode) {
      router.replace('/(tabs)');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await samplePlayer.stop().catch(() => {});
      const payload: {
        name: string;
        department: string;
        study_struggle: string;
        education_level?: string;
        default_vibe: TutorVibe;
        theme_preference: ThemeMode;
        onboarding_completed: boolean;
      } = {
        name: name.trim() || 'Student',
        department: resolvedSubject || 'My Studies',
        study_struggle: goalId || GOALS[0].id,
        default_vibe: resolvedVibe,
        theme_preference: mode,
        onboarding_completed: true,
      };
      if (startingLevel) {
        payload.education_level = startingLevel;
      }

      trackOnboardingEvent({
        name: 'onboarding_plan_cta_tapped',
        vibe: resolvedVibe,
        is_authenticated: Boolean(token && user),
      });

      if (token && user) {
        await saveOnboarding(payload);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        router.replace(goToUpload ? '/(tabs)?openUpload=1' : '/(tabs)');
      } else {
        await savePendingOnboarding(payload);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        router.replace(goToUpload ? '/auth?mode=signup&next=upload' : '/auth?mode=signup');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save your profile. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Neutral Under-13 stop screen (nothing sent to backend)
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
              Veko is not available for your age group at this time. Nothing was saved.
            </Text>
          </GroupedCard>
        </View>
      </SafeAreaView>
    );
  }

  // =========================================================================
  // SCREEN 0 — WELCOME (Brand accent CTA, zero persona pills)
  // =========================================================================
  if (step === 0) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View pointerEvents="none" style={styles.heroGlowWrap}>
          <Svg width="100%" height={280} viewBox="0 0 360 280">
            <Defs>
              <RadialGradient id="brandMist" cx="50%" cy="44%" rx="52%" ry="48%">
                <Stop
                  offset="0%"
                  stopColor={brand.solid}
                  stopOpacity={mode === 'dark' ? 0.14 : 0.08}
                />
                <Stop offset="100%" stopColor={colors.bg} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="360" height="280" fill="url(#brandMist)" />
          </Svg>
        </View>

        <ScrollView
          contentContainerStyle={styles.heroContainer}
          showsVerticalScrollIndicator={false}
        >
          <Animated.View
            entering={reducedMotion ? undefined : FadeIn.duration(220)}
            style={styles.heroCenter}
          >
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <VekoCompanion mood="happy" size={146} speaking={false} variant="mascot3d" />
            </View>

            <Text maxFontSizeMultiplier={1.3} style={[styles.heroTitle, { color: colors.ink }]}>
              Turn your notes into{'\n'}a live voice tutor.
            </Text>

            <Text maxFontSizeMultiplier={1.35} style={[styles.heroSub, { color: colors.inkSecondary }]}>
              Upload slides or a PDF. Talk it through and get quizzed out loud.
            </Text>
          </Animated.View>

          <View style={styles.heroFooter}>
            <OnboardingButton
              label="Get Started"
              palette={brand}
              onPress={() => setStep(1)}
              icon={<ArrowRight size={18} color={brand.onSolid} strokeWidth={2.4} />}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                router.push('/auth?mode=login');
              }}
              style={styles.signInBtn}
            >
              <Text maxFontSizeMultiplier={1.35} style={[styles.signInText, { color: colors.inkSecondary }]}>
                Already have an account?{' '}
                <Text style={[styles.signInLink, { color: brand.text }]}>Sign in</Text>
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // Determine whether the pinned footer Continue button should show on the current step
  const showFooterButton =
    step === 1 ||
    step === 2 ||
    (step === 3 && screenReaderEnabled) ||
    (step === 4 && (subjectChip === 'Other' || screenReaderEnabled)) ||
    step === 5 ||
    step === 6;

  const continueDisabled =
    (step === 1 && (parsedAge === null || parsedAge < 1)) ||
    (step === 2 && !name.trim()) ||
    (step === 3 && !goalId) ||
    (step === 4 && (!subjectChip || (subjectChip === 'Other' && !customSubject.trim()))) ||
    (step === 5 && selectedVibe === null) ||
    (step === 6 && quizChoice === null);

  const ctaLabel =
    step === 5
      ? selectedTutorMeta
        ? `Continue with ${selectedTutorMeta.shortName}`
        : 'Continue'
      : step === 6
        ? quizIndex < quizQuestions.length - 1
          ? 'Next Question'
          : 'See My Study Plan'
        : 'Continue';

  const quizCorrect =
    currentQuiz !== null && quizChoice !== null && quizChoice === currentQuiz.correctIndex;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      {/* Confetti #1 strictly on Screen 6 Quiz right answers */}
      {step === 6 ? <ConfettiBurst triggerKey={quizConfettiKey} /> : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Progress Bar — counts EVERY screen including Plan Reveal; reaches 100% ONLY on Plan */}
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={handleBack}
            hitSlop={10}
            style={styles.backBtn}
          >
            <ChevronLeft size={22} color={colors.ink} strokeWidth={2.2} />
          </Pressable>

          <View style={[styles.progressTrack, { backgroundColor: colors.surfaceSubtle }]}>
            <Animated.View
              style={[
                styles.progressFill,
                { backgroundColor: activeAccent.solid },
                progressBarStyle,
              ]}
            />
          </View>

          <Text maxFontSizeMultiplier={1.25} style={[styles.stepCounter, { color: colors.inkSecondary }]}>
            {displayStepNumber}/{totalProgressSteps}
          </Text>
        </View>

        {/* =================================================================
            SCREEN 7 — PLAN REVEAL (Progress bar 100% filled above!)
           ================================================================= */}
        {step === 7 ? (
          <CalibrationView
            name={name.trim()}
            subject={resolvedSubject}
            vibe={resolvedVibe}
            startingLevel={startingLevel}
            submitting={submitting}
            errorMsg={errorMsg}
            onUploadNotes={() => handleCompleteOnboarding(true)}
            onSkipForNow={() => handleCompleteOnboarding(false)}
          />
        ) : (
          <>
            <ScrollView
              ref={scrollRef}
              contentContainerStyle={[
                styles.scrollContent,
                step === 1 || step === 2 ? styles.centeredStep : null,
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* =================================================================
                  SCREEN 1 — AGE (Neutral copy, brand accent focus & CTA)
                 ================================================================= */}
              {step === 1 ? (
                <Animated.View
                  key="step-1"
                  entering={reducedMotion ? undefined : FadeInRight.duration(170)}
                  exiting={reducedMotion ? undefined : FadeOutLeft.duration(110)}
                  style={styles.centeredBlock}
                >
                  <Text maxFontSizeMultiplier={1.35} style={[styles.stepTitleCenter, { color: colors.ink }]}>
                    How old are you?
                  </Text>
                  <Text
                    maxFontSizeMultiplier={1.4}
                    style={[styles.stepSubCenter, { color: colors.inkSecondary }]}
                  >
                    Used to tailor your study experience.
                  </Text>

                  <View
                    style={[
                      styles.ageInputBox,
                      {
                        backgroundColor: parsedAge !== null ? brand.softBg : colors.surface,
                        borderColor: ageError
                          ? colors.danger
                          : parsedAge !== null
                            ? brand.border
                            : colors.borderStrong,
                      },
                    ]}
                  >
                    <TextInput
                      value={ageText}
                      onChangeText={(t) => {
                        setAgeError(null);
                        setAgeText(t.replace(/[^0-9]/g, '').slice(0, 2));
                      }}
                      placeholder="20"
                      placeholderTextColor={colors.inkTertiary}
                      keyboardType="number-pad"
                      maxLength={2}
                      autoFocus
                      returnKeyType="done"
                      accessibilityLabel="Your age in years"
                      accessibilityHint="Enter your age as a number"
                      onSubmitEditing={() => {
                        if (parsedAge !== null) handleContinueFromAge();
                      }}
                      style={[styles.ageInputText, { color: colors.ink }]}
                    />
                  </View>

                  <View style={styles.errorSlot}>
                    {ageError ? (
                      <Text maxFontSizeMultiplier={1.35} style={[styles.errorText, { color: colors.danger }]}>
                        {ageError}
                      </Text>
                    ) : null}
                  </View>
                </Animated.View>
              ) : null}

              {/* =================================================================
                  SCREEN 2 — NAME (Brand accent focus & CTA)
                 ================================================================= */}
              {step === 2 ? (
                <Animated.View
                  key="step-2"
                  entering={reducedMotion ? undefined : FadeInRight.duration(170)}
                  exiting={reducedMotion ? undefined : FadeOutLeft.duration(110)}
                  style={styles.centeredBlock}
                >
                  <Text maxFontSizeMultiplier={1.35} style={[styles.stepTitleCenter, { color: colors.ink }]}>
                    What should Veko call you?
                  </Text>
                  <Text
                    maxFontSizeMultiplier={1.4}
                    style={[styles.stepSubCenter, { color: colors.inkSecondary }]}
                  >
                    First name or nickname works.
                  </Text>

                  <View
                    style={[
                      styles.nameInputBox,
                      {
                        backgroundColor: name.trim() ? brand.softBg : colors.surface,
                        borderColor: name.trim() ? brand.border : colors.borderStrong,
                      },
                    ]}
                  >
                    <TextInput
                      value={name}
                      onChangeText={setName}
                      placeholder="Your first name"
                      placeholderTextColor={colors.inkTertiary}
                      autoFocus
                      autoCapitalize="words"
                      autoCorrect={false}
                      returnKeyType="next"
                      accessibilityLabel="First name"
                      onSubmitEditing={() => {
                        if (name.trim()) handleContinue();
                      }}
                      style={[styles.nameInputText, { color: colors.ink }]}
                    />
                  </View>
                </Animated.View>
              ) : null}

              {/* =================================================================
                  SCREEN 3 — GOAL (Mascot 'focused' + bubble, brand accent, auto-advance 300ms)
                 ================================================================= */}
              {step === 3 ? (
                <Animated.View
                  key="step-3"
                  entering={reducedMotion ? undefined : FadeInRight.duration(170)}
                  exiting={reducedMotion ? undefined : FadeOutLeft.duration(110)}
                >
                  <VekoSpeechHeader
                    mood="focused"
                    message="What are we locking in today?"
                    bubbleBorderColor={brand.border}
                  />

                  <Text maxFontSizeMultiplier={1.35} style={[styles.stepTitle, { color: colors.ink }]}>
                    What is your main goal, {name.trim() || 'friend'}?
                  </Text>
                  <Text maxFontSizeMultiplier={1.4} style={[styles.stepSub, { color: colors.inkSecondary }]}>
                    Veko adapts pacing and quizzes to match.
                  </Text>

                  <View style={styles.goalStack}>
                    {GOALS.map((item, idx) => {
                      const Icon = item.icon;
                      const active = goalId === item.id;
                      return (
                        <OptionRow
                          key={item.id}
                          index={idx}
                          title={item.title}
                          subtitle={item.subtitle}
                          selected={active}
                          accentColor={brand.solid}
                          accentInk={brand.onSolid}
                          accentSoft={brand.softBg}
                          onPress={() => handleSelectGoal(item.id)}
                          icon={
                            <Icon
                              size={20}
                              color={active ? brand.onSolid : brand.text}
                              strokeWidth={2}
                            />
                          }
                        />
                      );
                    })}
                  </View>
                </Animated.View>
              ) : null}

              {/* =================================================================
                  SCREEN 4 — SUBJECT (Mascot 'thinking' + bubble, 8 equal-height tinted tiles)
                 ================================================================= */}
              {step === 4 ? (
                <Animated.View
                  key="step-4"
                  entering={reducedMotion ? undefined : FadeInRight.duration(170)}
                  exiting={reducedMotion ? undefined : FadeOutLeft.duration(110)}
                >
                  <VekoSpeechHeader
                    mood="thinking"
                    message="Pick a subject and let’s go."
                    bubbleBorderColor={brand.border}
                  />

                  <Text maxFontSizeMultiplier={1.35} style={[styles.stepTitle, { color: colors.ink }]}>
                    What are you studying?
                  </Text>
                  <Text maxFontSizeMultiplier={1.4} style={[styles.stepSubCompact, { color: colors.inkSecondary }]}>
                    You can upload any subject later.
                  </Text>

                  <View style={styles.bentoGrid}>
                    {SUBJECT_BENTO.map((item, idx) => {
                      const Icon = item.icon;
                      const active = subjectChip === item.id;
                      const tileTint = item.tint[mode];
                      return (
                        <SubjectBentoTile
                          key={item.id}
                          index={idx}
                          label={item.label}
                          selected={active}
                          accent={brand}
                          iconTintBg={tileTint.bg}
                          fullWidth={singleColBento}
                          allowGrow={growBento}
                          onPress={() => handleSelectSubject(item.id)}
                          icon={<Icon size={21} color={tileTint.icon} strokeWidth={2.1} />}
                        />
                      );
                    })}
                  </View>

                  {subjectChip === 'Other' ? (
                    <Animated.View
                      entering={reducedMotion ? undefined : FadeInDown.duration(170)}
                      style={styles.otherInputWrap}
                    >
                      <View
                        style={[
                          styles.otherInputBox,
                          {
                            backgroundColor: customSubject.trim() ? brand.softBg : colors.surface,
                            borderColor: customSubject.trim() ? brand.border : brand.solid,
                          },
                        ]}
                      >
                        <TextInput
                          value={customSubject}
                          onChangeText={setCustomSubject}
                          placeholder="What are you studying?"
                          placeholderTextColor={colors.inkTertiary}
                          autoFocus
                          autoCapitalize="words"
                          returnKeyType="next"
                          accessibilityLabel="What are you studying?"
                          onSubmitEditing={() => {
                            if (customSubject.trim()) handleContinue();
                          }}
                          style={[styles.otherInputText, { color: colors.ink }]}
                        />
                      </View>
                    </Animated.View>
                  ) : null}
                </Animated.View>
              ) : null}

              {/* =================================================================
                  SCREEN 5 — TUTOR (Nothing preselected; 3 equal cards; expand in place)
                 ================================================================= */}
              {step === 5 ? (
                <Animated.View
                  key="step-5"
                  entering={reducedMotion ? undefined : FadeInRight.duration(170)}
                  exiting={reducedMotion ? undefined : FadeOutLeft.duration(110)}
                >
                  <VekoSpeechHeader
                    mood={(selectedVibe as VekoMood) || 'happy'}
                    message="How should I teach your notes?"
                    bubbleBorderColor={activeAccent.border}
                  />

                  <Text maxFontSizeMultiplier={1.35} style={[styles.stepTitle, { color: colors.ink }]}>
                    Pick your tutor
                  </Text>
                  <Text maxFontSizeMultiplier={1.4} style={[styles.stepSubCompact, { color: colors.inkSecondary }]}>
                    Switch anytime in Settings.
                  </Text>

                  <View style={styles.tutorStack}>
                    {TUTOR_OPTIONS.map((item) => {
                      const pal = getPersonaPalette(mode, item.id);
                      const isSelected = selectedVibe === item.id;
                      return (
                        <TutorExpandableCard
                          key={item.id}
                          item={item}
                          selected={isSelected}
                          palette={pal}
                          mode={mode}
                          canPlaySamples={samplePlayer.canPlaySamples}
                          isPlaying={playingVibe === item.id}
                          onSelect={() => {
                            if (playingVibe && playingVibe !== item.id) {
                              samplePlayer.stop().catch(() => {});
                              setPlayingVibe(null);
                            }
                            setSelectedVibe(item.id);
                          }}
                          onToggleSample={() => handleToggleSample(item.id)}
                        />
                      );
                    })}
                  </View>
                </Animated.View>
              ) : null}

              {/* =================================================================
                  SCREEN 6 — QUIZ (2 real subject questions; mascot 'curious'; skipped on Other)
                 ================================================================= */}
              {step === 6 && currentQuiz ? (
                <Animated.View
                  key={`step-6-${currentQuiz.id}`}
                  entering={reducedMotion ? undefined : FadeInRight.duration(170)}
                  exiting={reducedMotion ? undefined : FadeOutLeft.duration(110)}
                >
                  <VekoSpeechHeader
                    mood="curious"
                    message="Quick check, no pressure here."
                    bodyColorOverride={selectedTutorMeta?.mascotBody}
                    inkColorOverride={selectedTutorMeta?.mascotInk}
                    bubbleBorderColor={activeAccent.border}
                  />

                  <View style={styles.quizMetaRow}>
                    <View style={[styles.quizTopicPill, { backgroundColor: activeAccent.softBg }]}>
                      <Text
                        maxFontSizeMultiplier={1.25}
                        style={[styles.quizTopicText, { color: activeAccent.text }]}
                      >
                        Question {quizIndex + 1} of {quizQuestions.length} · {currentQuiz.topicTag}
                      </Text>
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Skip quiz"
                      onPress={handleSkipQuiz}
                      hitSlop={10}
                      style={styles.quizSkipBtn}
                    >
                      <Text
                        maxFontSizeMultiplier={1.25}
                        style={[styles.quizSkipText, { color: colors.inkSecondary }]}
                      >
                        Skip
                      </Text>
                    </Pressable>
                  </View>

                  <Text maxFontSizeMultiplier={1.35} style={[styles.quizQuestion, { color: colors.ink }]}>
                    {currentQuiz.question}
                  </Text>

                  <View style={styles.quizOptionStack}>
                    {currentQuiz.options.map((opt, idx) => {
                      const answered = quizChoice !== null;
                      const isPicked = quizChoice === idx;
                      const isCorrectOpt = idx === currentQuiz.correctIndex;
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
                              borderWidth: answered && (isCorrectOpt || isPicked) ? 2 : 1.5,
                              opacity: answered && !isCorrectOpt && !isPicked ? 0.55 : 1,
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
                          <Text maxFontSizeMultiplier={1.35} style={[styles.quizOptionText, { color: colors.ink }]}>
                            {opt}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {/* Feedback: Mascot + 1 persona line + 1 short explanation line (max 2 text blocks) */}
                  {quizChoice !== null ? (
                    <Animated.View
                      entering={reducedMotion ? undefined : FadeInDown.duration(180)}
                      style={[
                        styles.reactionCard,
                        {
                          backgroundColor: colors.surface,
                          borderColor: activeAccent.border,
                        },
                      ]}
                    >
                      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                        <VekoCompanion mood={resolvedVibe as VekoMood} size={50} compact speaking />
                      </View>
                      <View style={styles.flex}>
                        <Text
                          maxFontSizeMultiplier={1.3}
                          style={[styles.reactionLine, { color: colors.ink }]}
                        >
                          {quizCorrect
                            ? PERSONA_QUIZ_REACTIONS[resolvedVibe].right
                            : PERSONA_QUIZ_REACTIONS[resolvedVibe].wrong}
                        </Text>
                        <Text
                          maxFontSizeMultiplier={1.3}
                          style={[styles.reactionExplain, { color: colors.inkSecondary }]}
                        >
                          {currentQuiz.explanation}
                        </Text>
                      </View>
                    </Animated.View>
                  ) : null}
                </Animated.View>
              ) : null}
            </ScrollView>

            {/* Pinned Bottom Action Dock */}
            {showFooterButton ? (
              <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.bg }]}>
                <OnboardingButton
                  label={ctaLabel}
                  palette={activeAccent}
                  disabled={continueDisabled}
                  onPress={handleContinue}
                  icon={<ArrowRight size={18} color={activeAccent.onSolid} strokeWidth={2.4} />}
                />
              </View>
            ) : null}
          </>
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
    paddingBottom: 20,
  },
  heroCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 31,
    fontWeight: '800',
    letterSpacing: -0.85,
    textAlign: 'center',
    lineHeight: 37,
    marginTop: 24,
  },
  heroSub: {
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
    marginTop: 12,
    maxWidth: 300,
  },
  heroFooter: {
    gap: 10,
    marginTop: 24,
  },
  signInBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signInText: {
    fontSize: 15,
  },
  signInLink: {
    fontWeight: '700',
    textDecorationLine: 'underline',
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
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 4,
    gap: 12,
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    flex: 1,
    height: 8,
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
    minWidth: 32,
    textAlign: 'right',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 24,
  },
  centeredStep: {
    justifyContent: 'center',
  },
  centeredBlock: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  stepTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.65,
    lineHeight: 32,
  },
  stepTitleCenter: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.7,
    textAlign: 'center',
    lineHeight: 34,
  },
  stepSub: {
    fontSize: 15,
    lineHeight: 21,
    marginTop: 6,
    marginBottom: 22,
  },
  stepSubCompact: {
    fontSize: 14.5,
    lineHeight: 20,
    marginTop: 4,
    marginBottom: 16,
  },
  stepSubCenter: {
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 34,
    textAlign: 'center',
    maxWidth: 280,
  },
  ageInputBox: {
    minWidth: 140,
    minHeight: 76,
    paddingHorizontal: 22,
    borderRadius: RADII.xl,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ageInputText: {
    fontSize: 44,
    fontWeight: '800',
    letterSpacing: -1,
    textAlign: 'center',
    minWidth: 96,
    paddingVertical: 8,
  },
  errorSlot: {
    minHeight: 22,
    marginTop: 12,
    justifyContent: 'center',
  },
  errorText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  nameInputBox: {
    width: '100%',
    minHeight: 60,
    borderRadius: RADII.lg,
    borderWidth: 2,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  nameInputText: {
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
    paddingVertical: 12,
  },
  goalStack: {
    gap: 12,
  },
  bentoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  otherInputWrap: {
    marginTop: 14,
  },
  otherInputBox: {
    minHeight: 54,
    borderRadius: RADII.md,
    borderWidth: 2,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  otherInputText: {
    fontSize: 16,
    fontWeight: '600',
    paddingVertical: 12,
  },
  tutorStack: {
    gap: 12,
  },
  tutorCard: {
    borderRadius: RADII.lg,
    paddingHorizontal: 16,
    paddingVertical: 14,
    overflow: 'hidden',
    position: 'relative',
  },
  savageGlowLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  tutorHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tutorTextCol: {
    flex: 1,
    gap: 2,
  },
  tutorTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  tutorTagline: {
    fontSize: 13.5,
    lineHeight: 18,
  },
  tutorRadio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tutorExpanded: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  tutorQuote: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  tutorBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  traitRow: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  traitChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  traitChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  playPill: {
    minHeight: 38,
    minWidth: 44,
    paddingHorizontal: 13,
    borderRadius: RADII.pill,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  playPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  quizMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  quizTopicPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  quizTopicText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  quizSkipBtn: {
    minHeight: 34,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  quizSkipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  quizQuestion: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.4,
    lineHeight: 27,
    marginBottom: 16,
  },
  quizOptionStack: {
    gap: 10,
  },
  quizOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: RADII.md,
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
    lineHeight: 20,
  },
  reactionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
    padding: 13,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
  },
  reactionLine: {
    fontSize: 14.5,
    fontWeight: '700',
    lineHeight: 20,
  },
  reactionExplain: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 3,
  },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
