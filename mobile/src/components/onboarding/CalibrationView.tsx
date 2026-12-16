import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Calendar, Check, Upload } from 'lucide-react-native';

import { TutorVibe } from '@/api/client';
import { ConfettiBurst } from '@/components/ui/ConfettiBurst';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { SpringButton } from '@/components/ui/SpringButton';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { buildPersonalizedPlan } from '@/data/onboardingQuiz';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/theme/ThemeProvider';
import { getPersonaPalette, RADII } from '@/theme/tokens';
import { MiniWaveform } from './MiniWaveform';

interface CalibrationViewProps {
  name: string;
  subject: string;
  educationLevel: string;
  vibe: TutorVibe;
  country?: string;
  examDate?: string;
  miniQuizRight: boolean | null;
  submitting: boolean;
  errorMsg: string | null;
  ctaLabel?: string;
  onComplete: () => void;
}

export function CalibrationView({
  name,
  subject,
  educationLevel,
  vibe,
  country,
  examDate,
  miniQuizRight,
  submitting,
  errorMsg,
  ctaLabel = 'Upload your first notes',
  onComplete,
}: CalibrationViewProps) {
  const { colors, mode } = useTheme();
  const reducedMotion = useReducedMotion();
  const persona = getPersonaPalette(mode, vibe);

  const [pct, setPct] = useState(reducedMotion ? 100 : 0);
  const [completedCount, setCompletedCount] = useState(reducedMotion ? 3 : 0);
  const [ready, setReady] = useState(reducedMotion);
  const [confettiKey, setConfettiKey] = useState(0);

  const plan = useMemo(
    () =>
      buildPersonalizedPlan({
        name,
        subject,
        educationLevel,
        vibe,
        country,
        examDate,
        miniQuizRight,
      }),
    [name, subject, educationLevel, vibe, country, examDate, miniQuizRight]
  );

  const steps = useMemo(
    () => [
      `Locking in ${plan.tutorName}`,
      `Tailoring checks for ${subject || educationLevel || 'your courses'}`,
      'Preparing your first study session plan',
    ],
    [plan.tutorName, subject, educationLevel]
  );

  useEffect(() => {
    if (reducedMotion) {
      setPct(100);
      setCompletedCount(3);
      setReady(true);
      return;
    }

    const interval = setInterval(() => {
      setPct((prev) => (prev < 100 ? Math.min(100, prev + 5) : 100));
    }, 80);

    const timers = [
      setTimeout(() => {
        setCompletedCount(1);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }, 500),
      setTimeout(() => {
        setCompletedCount(2);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }, 1050),
      setTimeout(() => {
        setCompletedCount(3);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }, 1600),
      setTimeout(() => {
        setReady(true);
        setConfettiKey((k) => k + 1);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }, 1950),
    ];

    return () => {
      clearInterval(interval);
      timers.forEach(clearTimeout);
    };
  }, [reducedMotion]);

  if (!ready) {
    return (
      <Animated.View
        entering={reducedMotion ? undefined : FadeIn.duration(220)}
        style={styles.calibratingWrap}
      >
        <VekoCompanion mood={vibe as VekoMood} size={84} speaking />

        <Text maxFontSizeMultiplier={1.35} style={[styles.pctText, { color: persona.text }]}>
          {pct}%
        </Text>
        <Text maxFontSizeMultiplier={1.4} style={[styles.calTitle, { color: colors.ink }]}>
          Building your study plan, {name || 'friend'}...
        </Text>

        <View style={styles.checkList}>
          {steps.map((label, idx) => {
            const done = idx < completedCount;
            return (
              <View key={label} style={styles.checkRow}>
                <View
                  style={[
                    styles.checkDot,
                    {
                      backgroundColor: done ? persona.solid : colors.surfaceSubtle,
                      borderColor: done ? persona.solid : colors.borderStrong,
                    },
                  ]}
                >
                  {done ? <Check size={12} color={persona.onSolid} strokeWidth={2.8} /> : null}
                </View>
                <Text
                  maxFontSizeMultiplier={1.4}
                  style={[
                    styles.checkText,
                    {
                      color: done ? colors.ink : colors.inkSecondary,
                      fontWeight: done ? '600' : '400',
                    },
                  ]}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      </Animated.View>
    );
  }

  return (
    <View style={styles.flex}>
      <ConfettiBurst triggerKey={confettiKey} />

      <ScrollView
        contentContainerStyle={styles.readyScroll}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          entering={reducedMotion ? undefined : FadeInDown.duration(280)}
          style={styles.readyWrap}
        >
          {/* Celebration #2: Mascot + Personalized Headline */}
          <View style={styles.readyHeader}>
            <VekoCompanion mood={vibe as VekoMood} size={68} speaking />
            <View style={styles.readyHeaderText}>
              <Text
                maxFontSizeMultiplier={1.35}
                style={[styles.eyebrow, { color: persona.text }]}
              >
                STUDY PLAN READY
              </Text>
              <Text
                maxFontSizeMultiplier={1.35}
                style={[styles.readyTitle, { color: colors.ink }]}
              >
                {plan.headline}
              </Text>
            </View>
          </View>

          {/* Student's Real Profile Summary Card */}
          <GroupedCard style={[styles.summaryCard, { borderColor: persona.border }]}>
            <View style={styles.summaryTop}>
              <View style={styles.flex}>
                <Text maxFontSizeMultiplier={1.35} style={[styles.cardEyebrow, { color: colors.inkSecondary }]}>
                  YOUR TUTOR
                </Text>
                <Text maxFontSizeMultiplier={1.35} style={[styles.cardHeadline, { color: colors.ink }]}>
                  {plan.tutorName}
                </Text>
              </View>
              <View style={[styles.waveBadge, { backgroundColor: persona.softBg }]}>
                <MiniWaveform active color={persona.text} />
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <View style={styles.metaStack}>
              <View style={styles.metaBlock}>
                <Text maxFontSizeMultiplier={1.35} style={[styles.cardEyebrow, { color: colors.inkSecondary }]}>
                  FOCUS
                </Text>
                <Text maxFontSizeMultiplier={1.4} style={[styles.metaVal, { color: colors.ink }]}>
                  {plan.focusLine}
                </Text>
              </View>

              <View style={styles.scheduleRow}>
                <Calendar size={15} color={persona.text} strokeWidth={2.1} />
                <Text
                  maxFontSizeMultiplier={1.4}
                  style={[styles.scheduleText, { color: persona.text }]}
                >
                  {plan.scheduleLine}
                </Text>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <Text
              maxFontSizeMultiplier={1.4}
              style={[styles.quizNoteText, { color: colors.inkSecondary }]}
            >
              {plan.quizNote}
            </Text>
          </GroupedCard>

          {/* Student's Tailored 3-Step First Session Roadmap */}
          <GroupedCard style={styles.roadmapCard}>
            <Text maxFontSizeMultiplier={1.35} style={[styles.cardEyebrow, { color: colors.inkSecondary }]}>
              YOUR FIRST SESSION
            </Text>
            <View style={styles.stepList}>
              {plan.steps.map((item) => (
                <View key={item.stepNumber} style={styles.roadmapRow}>
                  <View style={[styles.stepNumBadge, { backgroundColor: persona.solid }]}>
                    <Text
                      maxFontSizeMultiplier={1.2}
                      style={[styles.stepNumText, { color: persona.onSolid }]}
                    >
                      {item.stepNumber}
                    </Text>
                  </View>
                  <View style={styles.flex}>
                    <Text
                      maxFontSizeMultiplier={1.4}
                      style={[styles.roadmapTitle, { color: colors.ink }]}
                    >
                      {item.title}
                    </Text>
                    <Text
                      maxFontSizeMultiplier={1.4}
                      style={[styles.roadmapDetail, { color: colors.inkSecondary }]}
                    >
                      {item.detail}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </GroupedCard>

          {errorMsg ? (
            <Text maxFontSizeMultiplier={1.4} style={[styles.err, { color: colors.danger }]}>
              {errorMsg}
            </Text>
          ) : null}
        </Animated.View>
      </ScrollView>

      <View style={[styles.ctaFooter, { borderTopColor: colors.border, backgroundColor: colors.bg }]}>
        <SpringButton
          label={ctaLabel}
          onPress={onComplete}
          loading={submitting}
          icon={<Upload size={18} color={colors.bg} strokeWidth={2.2} />}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  calibratingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  pctText: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -1,
    marginTop: 8,
  },
  calTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.4,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 28,
  },
  checkList: {
    width: '100%',
    gap: 16,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  checkDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
  },
  readyScroll: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 24,
  },
  readyWrap: {
    gap: 14,
  },
  readyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 4,
  },
  readyHeaderText: {
    flex: 1,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
  readyTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 2,
  },
  summaryCard: {
    padding: 18,
    borderWidth: 1.5,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  cardEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  cardHeadline: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginTop: 2,
  },
  waveBadge: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 14,
  },
  metaStack: {
    gap: 10,
  },
  metaBlock: {
    gap: 3,
  },
  metaVal: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  scheduleText: {
    fontSize: 14,
    fontWeight: '700',
  },
  quizNoteText: {
    fontSize: 14,
    lineHeight: 20,
  },
  roadmapCard: {
    padding: 18,
  },
  stepList: {
    marginTop: 12,
    gap: 14,
  },
  roadmapRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  stepNumBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumText: {
    fontSize: 13,
    fontWeight: '800',
  },
  roadmapTitle: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  roadmapDetail: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  err: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
  },
  ctaFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
