import React, { useEffect, useState } from 'react';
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
import { useRouter } from 'expo-router';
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
  BookOpen,
  Brain,
  Check,
  ChevronLeft,
  Clock,
  Coffee,
  EyeOff,
  FileText,
  Flame,
  Globe,
  GraduationCap,
  Layers,
  Moon,
  School,
  Sun,
  Zap,
} from 'lucide-react-native';

import { TutorVibe } from '@/api/client';
import { CalibrationView } from '@/components/onboarding/CalibrationView';
import { MiniWaveform } from '@/components/onboarding/MiniWaveform';
import { OptionRow } from '@/components/onboarding/OptionRow';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { SelectionChip } from '@/components/ui/SelectionChip';
import { SpringButton } from '@/components/ui/SpringButton';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/theme/ThemeProvider';
import { DARK_THEME, PAPER_THEME, RADII, ThemeMode } from '@/theme/tokens';

const QUESTION_STEPS = 6;

const HERO_MOMENTS = [
  { slide: 'Bio 102 · Cellular Respiration', line: '“Quick check — where does glycolysis actually happen?”' },
  { slide: 'Psych 101 · Memory Systems', line: '“Wait, you nailed that! Ready for the exam trap?”' },
  { slide: 'CS 201 · Big-O Notation', line: '“Skip the textbook. Think of it like searching a playlist.”' },
];

const EXAM_SYSTEMS = [
  { label: 'US College', sub: 'University & undergrad courses', country: 'United States', system: 'US University', icon: GraduationCap, reply: 'Got it — US college exam pace.' },
  { label: 'High School / AP', sub: 'AP, SAT, ACT & finals', country: 'United States', system: 'High School / AP', icon: School, reply: 'AP & finals style — locked in.' },
  { label: 'UK Uni / A-Level', sub: 'GCSE, A-Level & Russell Group', country: 'United Kingdom', system: 'UK / A-Level', icon: BookOpen, reply: 'UK mark-scheme precision. Love it.' },
  { label: 'Nigeria Uni / WAEC', sub: 'University exams, JAMB & WAEC', country: 'Nigeria', system: 'WAEC / University', icon: GraduationCap, reply: 'We’re clearing every past question.' },
  { label: 'International / Other', sub: 'Med, law, certifications & self-study', country: 'Global', system: 'General', icon: Globe, reply: 'Flexible & tailored to your exact notes.' },
];

const EDUCATION_LEVELS = ['High School', 'Undergraduate', 'Postgrad', 'Med / Law', 'Self-Study'];

const STRUGGLES = [
  {
    id: 'Cramming last minute',
    label: 'Cramming the night before',
    sub: 'Too many slides, not enough hours',
    icon: Clock,
    reply: 'Been there. We’ll hit the high-yield exam traps first.',
    mood: 'focused' as VekoMood,
  },
  {
    id: 'Zoning out reading PDFs',
    label: 'Zoning out reading long PDFs',
    sub: 'Eyes moving, nothing sticking',
    icon: EyeOff,
    reply: 'Silent reading puts everyone to sleep. Talking fixes that.',
    mood: 'happy' as VekoMood,
  },
  {
    id: 'Blanking during exams',
    label: 'Blanking when exam questions hit',
    sub: 'Felt ready, then froze on the test',
    icon: Brain,
    reply: 'We’ll drill active recall so answers come out on autopilot.',
    mood: 'thinking' as VekoMood,
  },
  {
    id: 'Dense complex concepts',
    label: 'Breaking down dense concepts',
    sub: 'Need someone to explain it like a human',
    icon: Layers,
    reply: 'Zero textbook jargon. Plain English and real analogies.',
    mood: 'chill' as VekoMood,
  },
];

const VIBES: {
  id: TutorVibe;
  title: string;
  subtitle: string;
  sample: string;
  icon: typeof Coffee;
}[] = [
  {
    id: 'chill',
    title: 'Chill Study Buddy',
    subtitle: 'Calm late-night library partner who keeps you locked in.',
    sample: '“Okay so this part looks scary, but it’s honestly kinda simple.”',
    icon: Coffee,
  },
  {
    id: 'savage',
    title: 'Savage Tutor',
    subtitle: 'Playful roasts on lazy guesses, refuses to let you fail.',
    sample: '“Did you actually read this or just look at the title?”',
    icon: Flame,
  },
  {
    id: 'brainrot',
    title: 'Brainrot / ELI5',
    subtitle: 'Chaotic analogies that make hard lectures unforgettable.',
    sample: '“Lowkey cooked on that one, but here’s the trick.”',
    icon: Zap,
  },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const { colors, mode, setMode } = useTheme();
  const { token, user, saveOnboarding, savePendingOnboarding } = useAuth();

  const [step, setStep] = useState(0);
  const [heroIdx, setHeroIdx] = useState(0);
  const [name, setName] = useState(user?.name || '');
  const [selectedSystem, setSelectedSystem] = useState<string>(EXAM_SYSTEMS[0].label);
  const [educationLevel, setEducationLevel] = useState(user?.education_level || 'Undergraduate');
  const [department, setDepartment] = useState(user?.department || '');
  const [struggle, setStruggle] = useState<string>(user?.study_struggle || STRUGGLES[0].id);
  const [vibe, setVibe] = useState<TutorVibe>(user?.default_vibe || 'chill');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const progressAnim = useSharedValue(0);

  // Onboarding is strictly first-time setup; redirect already-onboarded users back to Study Desk
  useEffect(() => {
    if (token && user?.onboarding_completed) {
      router.replace('/(tabs)');
    }
  }, [router, token, user?.onboarding_completed]);

  // Cycle live study preview moments on the Welcome Hero
  useEffect(() => {
    if (step !== 0) return;
    const t = setInterval(() => {
      setHeroIdx((i) => (i + 1) % HERO_MOMENTS.length);
    }, 3200);
    return () => clearInterval(t);
  }, [step]);

  useEffect(() => {
    const pct = step >= 1 && step <= QUESTION_STEPS ? step / QUESTION_STEPS : step > QUESTION_STEPS ? 1 : 0;
    progressAnim.value = withSpring(pct, { damping: 22, stiffness: 200 });
  }, [step, progressAnim]);

  const progressBarStyle = useAnimatedStyle(() => ({
    width: `${Math.round(progressAnim.value * 100)}%`,
  }));

  const handleBack = () => {
    if (step > 0) {
      Haptics.selectionAsync().catch(() => {});
      setStep((s) => s - 1);
    }
  };

  const handleFinish = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const sysMeta = EXAM_SYSTEMS.find((item) => item.label === selectedSystem) || EXAM_SYSTEMS[0];
      const payload = {
        name: name.trim() || 'Student',
        country: sysMeta.country,
        exam_system: sysMeta.system,
        education_level: educationLevel,
        department: department.trim() || 'General Studies',
        study_struggle: struggle,
        default_vibe: vibe,
        theme_preference: mode,
        onboarding_completed: true,
      };
      if (token && user) {
        await saveOnboarding(payload);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        router.replace('/(tabs)');
      } else {
        await savePendingOnboarding(payload);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        router.replace('/auth?mode=signup');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save your profile. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectTheme = (next: ThemeMode) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setMode(next);
  };

  const activeSystemObj = EXAM_SYSTEMS.find((s) => s.label === selectedSystem) || EXAM_SYSTEMS[0];
  const activeStruggleObj = STRUGGLES.find((s) => s.id === struggle) || STRUGGLES[0];
  const activeVibeObj = VIBES.find((v) => v.id === vibe) || VIBES[0];

  // Screen 0: Alive, Interactive Welcome Hero
  if (step === 0) {
    const moment = HERO_MOMENTS[heroIdx];
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={styles.heroContainer}>
          <Animated.View entering={FadeIn.duration(360)} style={styles.heroCenter}>
            <VekoCompanion mood="happy" size={146} speaking variant="mascot3d" />

            {/* Live cycling Slide -> Voice exchange preview */}
            <Animated.View
              key={`moment-${heroIdx}`}
              entering={FadeInDown.duration(300)}
              style={[
                styles.livePreviewCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.previewSlideRow}>
                <FileText size={13} color={colors.accent} strokeWidth={2} />
                <Text style={[styles.previewSlideText, { color: colors.inkTertiary }]}>
                  {moment.slide}
                </Text>
              </View>
              <View style={styles.previewVoiceRow}>
                <MiniWaveform active color={colors.accent} />
                <Text style={[styles.previewVoiceText, { color: colors.ink }]}>
                  {moment.line}
                </Text>
              </View>
            </Animated.View>

            <Text style={[styles.heroTitle, { color: colors.ink }]}>
              Hear it. Say it.{'\n'}Ace the exam.
            </Text>

            <Text style={[styles.heroSub, { color: colors.inkSecondary }]}>
              Drop your slides or PDF. Veko breaks it down out loud and quizzes you back until it actually clicks.
            </Text>
          </Animated.View>

          <View style={styles.heroFooter}>
            <SpringButton
              label="Get Started"
              onPress={() => setStep(1)}
              icon={<ArrowRight size={18} color={colors.bg} strokeWidth={2.1} />}
            />
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                router.push('/auth?mode=login');
              }}
              style={styles.signInBtn}
            >
              <Text style={[styles.signInText, { color: colors.inkSecondary }]}>
                Already have an account?{' '}
                <Text style={{ color: colors.accent, fontWeight: '600' }}>Sign in</Text>
              </Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  // Screen 7: Calibration -> Personalized Study Desk Card
  if (step === 7) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <CalibrationView
          name={name.trim()}
          department={department.trim()}
          educationLevel={educationLevel}
          struggle={struggle}
          vibe={vibe}
          submitting={submitting}
          errorMsg={errorMsg}
          ctaLabel={token && user ? 'Save Study Profile' : 'Save My Study Plan'}
          onComplete={handleFinish}
        />
      </SafeAreaView>
    );
  }

  // Screens 1..6: Explicit Continue on EVERY screen + live Veko reactions
  const continueDisabled = step === 1 && !name.trim();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Bar with continuous spring progress bar */}
        <View style={styles.topBar}>
          <Pressable onPress={handleBack} hitSlop={12} style={styles.backBtn}>
            <ChevronLeft size={23} color={colors.ink} strokeWidth={2} />
          </Pressable>

          <View style={[styles.progressTrack, { backgroundColor: colors.surfaceSubtle }]}>
            <Animated.View
              style={[
                styles.progressFill,
                { backgroundColor: colors.accent },
                progressBarStyle,
              ]}
            />
          </View>

          <Text style={[styles.stepCounter, { color: colors.inkTertiary }]}>
            {step}/{QUESTION_STEPS}
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            step === 1 ? styles.centeredStep : null,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Screen 1: Name with live reacting Veko bubble */}
          {step === 1 ? (
            <Animated.View
              key="step-1"
              entering={FadeInRight.duration(220)}
              exiting={FadeOutLeft.duration(140)}
              style={styles.nameWrap}
            >
              <VekoCompanion mood="happy" size={72} speaking={Boolean(name.trim())} />
              <View
                style={[
                  styles.speechBubble,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.speechText, { color: colors.ink }]}>
                  {name.trim()
                    ? `Nice to meet you, ${name.trim()}.`
                    : 'Hey! What should I call you?'}
                </Text>
              </View>

              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Type your first name"
                placeholderTextColor={colors.inkTertiary}
                autoFocus
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="next"
                onSubmitEditing={() => {
                  if (name.trim()) setStep(2);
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

          {/* Screen 2: Where You Study (Explicit Continue + Live Veko Reaction) */}
          {step === 2 ? (
            <Animated.View
              key="step-2"
              entering={FadeInRight.duration(220)}
              exiting={FadeOutLeft.duration(140)}
            >
              <View style={styles.companionRow}>
                <VekoCompanion mood="happy" size={50} speaking={false} />
                <View
                  style={[
                    styles.inlineBubble,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.inlineBubbleText, { color: colors.inkSecondary }]}>
                    {activeSystemObj.reply}
                  </Text>
                </View>
              </View>

              <Text style={[styles.stepTitle, { color: colors.ink }]}>
                Where are you studying, {name.trim() || 'friend'}?
              </Text>

              <View style={styles.optionStack}>
                {EXAM_SYSTEMS.map((item, idx) => {
                  const Icon = item.icon;
                  const active = selectedSystem === item.label;
                  return (
                    <OptionRow
                      key={item.label}
                      index={idx}
                      title={item.label}
                      subtitle={item.sub}
                      selected={active}
                      onPress={() => setSelectedSystem(item.label)}
                      icon={
                        <Icon
                          size={19}
                          color={active ? colors.accentInk : colors.ink}
                          strokeWidth={1.85}
                        />
                      }
                    />
                  );
                })}
              </View>
            </Animated.View>
          ) : null}

          {/* Screen 3: Level & Major */}
          {step === 3 ? (
            <Animated.View
              key="step-3"
              entering={FadeInRight.duration(220)}
              exiting={FadeOutLeft.duration(140)}
            >
              <Text style={[styles.stepTitle, { color: colors.ink }]}>
                What’s your focus?
              </Text>
              <Text style={[styles.stepSub, { color: colors.inkSecondary }]}>
                Veko uses this to build examples from your actual field.
              </Text>

              <Text style={[styles.fieldLabel, { color: colors.inkTertiary }]}>LEVEL</Text>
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

              <Text style={[styles.fieldLabel, { color: colors.inkTertiary, marginTop: 26 }]}>
                MAJOR OR DEPARTMENT (OPTIONAL)
              </Text>
              <GroupedCard padded={false}>
                <TextInput
                  value={department}
                  onChangeText={setDepartment}
                  placeholder="e.g. Computer Science, Biology, Law"
                  placeholderTextColor={colors.inkTertiary}
                  autoCapitalize="words"
                  returnKeyType="next"
                  onSubmitEditing={() => setStep(4)}
                  style={[styles.groupedInput, { color: colors.ink }]}
                />
              </GroupedCard>
            </Animated.View>
          ) : null}

          {/* Screen 4: Biggest Struggle (Explicit Continue + Live Veko Mood Reaction) */}
          {step === 4 ? (
            <Animated.View
              key="step-4"
              entering={FadeInRight.duration(220)}
              exiting={FadeOutLeft.duration(140)}
            >
              <View style={styles.companionRow}>
                <VekoCompanion mood={activeStruggleObj.mood} size={50} speaking />
                <View
                  style={[
                    styles.inlineBubble,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.inlineBubbleText, { color: colors.ink }]}>
                    {activeStruggleObj.reply}
                  </Text>
                </View>
              </View>

              <Text style={[styles.stepTitle, { color: colors.ink }]}>
                What usually gets in your way?
              </Text>

              <View style={styles.optionStack}>
                {STRUGGLES.map((item, idx) => {
                  const Icon = item.icon;
                  const active = struggle === item.id;
                  return (
                    <OptionRow
                      key={item.id}
                      index={idx}
                      title={item.label}
                      subtitle={item.sub}
                      selected={active}
                      onPress={() => setStruggle(item.id)}
                      icon={
                        <Icon
                          size={19}
                          color={active ? colors.accentInk : colors.ink}
                          strokeWidth={1.85}
                        />
                      }
                    />
                  );
                })}
              </View>
            </Animated.View>
          ) : null}

          {/* Screen 5: Tutor Vibe (Live Character Transformation!) */}
          {step === 5 ? (
            <Animated.View
              key="step-5"
              entering={FadeInRight.duration(220)}
              exiting={FadeOutLeft.duration(140)}
            >
              {/* Live morphing Veko Companion Stage */}
              <View style={styles.vibeStage}>
                <VekoCompanion mood={vibe as VekoMood} size={78} speaking />
                <View
                  style={[
                    styles.vibeQuoteStage,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <MiniWaveform active color={colors.accent} />
                  <Text style={[styles.vibeStageText, { color: colors.ink }]}>
                    {activeVibeObj.sample}
                  </Text>
                </View>
              </View>

              <Text style={[styles.stepTitle, { color: colors.ink, marginBottom: 14 }]}>
                Pick your tutor’s vibe.
              </Text>

              <View style={styles.optionStack}>
                {VIBES.map((item, idx) => {
                  const Icon = item.icon;
                  const active = vibe === item.id;
                  return (
                    <OptionRow
                      key={item.id}
                      index={idx}
                      title={item.title}
                      subtitle={item.subtitle}
                      selected={active}
                      onPress={() => setVibe(item.id)}
                      icon={
                        <Icon
                          size={19}
                          color={active ? colors.accentInk : colors.ink}
                          strokeWidth={1.85}
                        />
                      }
                    />
                  );
                })}
              </View>
            </Animated.View>
          ) : null}

          {/* Screen 6: Study Space (Warm Paper vs Ink Dark with live Veko preview) */}
          {step === 6 ? (
            <Animated.View
              key="step-6"
              entering={FadeInRight.duration(220)}
              exiting={FadeOutLeft.duration(140)}
            >
              <Text style={[styles.stepTitle, { color: colors.ink }]}>
                Pick your study space.
              </Text>
              <Text style={[styles.stepSub, { color: colors.inkSecondary }]}>
                Tap either card to preview the whole app live.
              </Text>

              <View style={styles.themeGrid}>
                {(
                  [
                    {
                      id: 'paper' as const,
                      label: 'Daylight',
                      sub: 'Crisp & bright',
                      palette: PAPER_THEME,
                      Icon: Sun,
                    },
                    {
                      id: 'dark' as const,
                      label: 'Midnight',
                      sub: '2am cram mode',
                      palette: DARK_THEME,
                      Icon: Moon,
                    },
                  ]
                ).map(({ id, label, sub, palette, Icon }) => {
                  const active = mode === id;
                  return (
                    <Pressable
                      key={id}
                      onPress={() => handleSelectTheme(id)}
                      style={[
                        styles.themeCard,
                        {
                          backgroundColor: palette.bg,
                          borderColor: active ? colors.accent : colors.borderStrong,
                          borderWidth: active ? 2 : 1,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.phoneMock,
                          { backgroundColor: palette.surface, borderColor: palette.border },
                        ]}
                      >
                        <View
                          style={[
                            styles.phoneNotch,
                            { backgroundColor: palette.ink, opacity: 0.16 },
                          ]}
                        />
                        <View style={[styles.mockOrb, { backgroundColor: palette.accent }]} />
                        <View
                          style={[styles.mockLine, { backgroundColor: palette.ink, width: '68%' }]}
                        />
                        <View
                          style={[
                            styles.mockLine,
                            { backgroundColor: palette.inkTertiary, width: '46%', opacity: 0.5 },
                          ]}
                        />
                      </View>

                      <View style={styles.themeRow}>
                        <Icon size={16} color={palette.ink} strokeWidth={1.9} />
                        <Text style={[styles.themeTitle, { color: palette.ink }]}>{label}</Text>
                        {active ? (
                          <View style={[styles.themeCheck, { backgroundColor: colors.accent }]}>
                            <Check size={11} color={colors.accentInk} strokeWidth={2.8} />
                          </View>
                        ) : null}
                      </View>
                      <Text style={[styles.themeSub, { color: palette.inkSecondary }]}>{sub}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </Animated.View>
          ) : null}
        </ScrollView>

        {/* Explicit Continue Button on EVERY Question Screen */}
        <View style={[styles.footer, { borderTopColor: colors.border }]}>
          <SpringButton
            label={step === 6 ? 'Finish Setup' : 'Continue'}
            onPress={() => setStep((s) => s + 1)}
            disabled={continueDisabled}
            icon={<ArrowRight size={18} color={colors.bg} strokeWidth={2.1} />}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },

  // Welcome Hero
  heroContainer: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 18,
    paddingBottom: 18,
  },
  heroCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  livePreviewCard: {
    width: '100%',
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 15,
    paddingVertical: 12,
    gap: 7,
    marginTop: 4,
    marginBottom: 26,
  },
  previewSlideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  previewSlideText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  previewVoiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewVoiceText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 19,
    letterSpacing: -0.15,
  },
  heroTitle: {
    fontSize: 33,
    fontWeight: '700',
    letterSpacing: -0.9,
    lineHeight: 39,
    textAlign: 'center',
    marginBottom: 12,
  },
  heroSub: {
    fontSize: 15.5,
    lineHeight: 22,
    letterSpacing: -0.1,
    textAlign: 'center',
    maxWidth: 310,
  },
  heroFooter: {
    gap: 10,
  },
  signInBtn: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  signInText: {
    fontSize: 14,
  },

  // Top Bar
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    flex: 1,
    height: 5,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: RADII.pill,
  },
  stepCounter: {
    fontSize: 12,
    fontWeight: '600',
    minWidth: 28,
    textAlign: 'right',
  },

  // Step Content
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 28,
  },
  centeredStep: {
    justifyContent: 'center',
    paddingBottom: 70,
  },
  nameWrap: {
    alignItems: 'center',
  },
  speechBubble: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
    marginBottom: 32,
  },
  speechText: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.25,
    textAlign: 'center',
  },
  heroInput: {
    width: '86%',
    fontSize: 28,
    fontWeight: '600',
    letterSpacing: -0.5,
    textAlign: 'center',
    paddingVertical: 12,
    borderBottomWidth: 2,
  },

  // Inline companion reaction header
  companionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 14,
  },
  inlineBubble: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  inlineBubbleText: {
    fontSize: 13.5,
    fontWeight: '500',
    lineHeight: 18,
  },

  stepTitle: {
    fontSize: 27,
    fontWeight: '700',
    letterSpacing: -0.7,
    lineHeight: 33,
    marginBottom: 18,
  },
  stepSub: {
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: -0.1,
    marginTop: -10,
    marginBottom: 24,
  },
  optionStack: {
    gap: 11,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  groupedInput: {
    height: 54,
    paddingHorizontal: 16,
    fontSize: 16,
    fontWeight: '500',
  },

  // Vibe Stage (Screen 5)
  vibeStage: {
    alignItems: 'center',
    marginBottom: 14,
  },
  vibeQuoteStage: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 2,
  },
  vibeStageText: {
    flex: 1,
    fontSize: 13.5,
    fontStyle: 'italic',
    lineHeight: 19,
  },

  // Theme cards
  themeGrid: {
    flexDirection: 'row',
    gap: 14,
  },
  themeCard: {
    flex: 1,
    borderRadius: RADII.xl,
    padding: 14,
    gap: 10,
  },
  phoneMock: {
    height: 136,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
    gap: 9,
  },
  phoneNotch: {
    position: 'absolute',
    top: 8,
    width: 34,
    height: 5,
    borderRadius: 3,
  },
  mockOrb: {
    width: 36,
    height: 36,
    borderRadius: 12,
    marginTop: 8,
  },
  mockLine: {
    height: 7,
    borderRadius: 4,
  },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  themeTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  themeCheck: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeSub: {
    fontSize: 12,
  },

  footer: {
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
