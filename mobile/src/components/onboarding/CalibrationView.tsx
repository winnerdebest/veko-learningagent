import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Upload } from 'lucide-react-native';

import { TutorVibe } from '@/api/client';
import { ConfettiBurst } from '@/components/ui/ConfettiBurst';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { buildPersonalizedPlan } from '@/data/onboardingQuiz';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/theme/ThemeProvider';
import { getPersonaPalette, RADII } from '@/theme/tokens';
import { MiniWaveform } from './MiniWaveform';
import { OnboardingButton } from './OnboardingButton';

interface CalibrationViewProps {
  name: string;
  subject: string;
  vibe: TutorVibe;
  startingLevel: 'Exam-Ready' | 'Intermediate' | 'Fundamentals' | null;
  submitting: boolean;
  errorMsg: string | null;
  onUploadNotes: () => void;
  onSkipForNow: () => void;
}

/**
 * Plan Reveal screen:
 * - Single hero card with 3 short rows: Tutor, Focus (student's subject), First session (3 steps, max 5 words each)
 * - No "10-minute voice rounds", no "General Studies" filler, no unverified quiz claims
 * - Tactile Upload CTA + quiet "Skip for now" link
 */
export function CalibrationView({
  name,
  subject,
  vibe,
  startingLevel,
  submitting,
  errorMsg,
  onUploadNotes,
  onSkipForNow,
}: CalibrationViewProps) {
  const { colors, mode } = useTheme();
  const reducedMotion = useReducedMotion();
  const persona = getPersonaPalette(mode, vibe);
  const [confettiKey, setConfettiKey] = useState(0);

  const plan = useMemo(
    () =>
      buildPersonalizedPlan({
        name,
        subject,
        vibe,
        startingLevel,
      }),
    [name, subject, vibe, startingLevel]
  );

  useEffect(() => {
    if (!reducedMotion) {
      setConfettiKey(1);
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [reducedMotion]);

  return (
    <View style={styles.flex}>
      <ConfettiBurst triggerKey={confettiKey} />

      <ScrollView
        contentContainerStyle={styles.readyScroll}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          entering={reducedMotion ? undefined : FadeInDown.duration(240)}
          style={styles.readyWrap}
        >
          <View style={styles.readyHeader}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <VekoCompanion mood={vibe as VekoMood} size={64} compact speaking />
            </View>
            <View style={styles.readyHeaderText}>
              <Text
                maxFontSizeMultiplier={1.3}
                style={[styles.eyebrow, { color: persona.text }]}
              >
                STUDY PLAN READY
              </Text>
              <Text
                maxFontSizeMultiplier={1.3}
                style={[styles.readyTitle, { color: colors.ink }]}
              >
                {plan.headline}
              </Text>
            </View>
          </View>

          <GroupedCard
            style={[
              styles.heroCard,
              {
                borderColor: persona.border,
                backgroundColor: colors.surface,
              },
            ]}
          >
            {/* Row 1: Tutor */}
            <View style={styles.rowTop}>
              <View style={styles.flex}>
                <Text
                  maxFontSizeMultiplier={1.3}
                  style={[styles.rowLabel, { color: colors.inkSecondary }]}
                >
                  TUTOR
                </Text>
                <Text
                  maxFontSizeMultiplier={1.35}
                  style={[styles.rowValueLg, { color: colors.ink }]}
                >
                  {plan.tutorName}
                </Text>
              </View>
              <View style={[styles.waveBadge, { backgroundColor: persona.softBg }]}>
                <MiniWaveform active color={persona.text} />
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            {/* Row 2: Focus */}
            <View style={styles.rowBlock}>
              <Text
                maxFontSizeMultiplier={1.3}
                style={[styles.rowLabel, { color: colors.inkSecondary }]}
              >
                FOCUS
              </Text>
              <Text
                maxFontSizeMultiplier={1.35}
                style={[styles.rowValue, { color: colors.ink }]}
              >
                {plan.focusLine}
              </Text>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            {/* Row 3: First session (3 steps, max 5 words each) */}
            <View style={styles.rowBlock}>
              <Text
                maxFontSizeMultiplier={1.3}
                style={[styles.rowLabel, { color: colors.inkSecondary }]}
              >
                FIRST SESSION
              </Text>
              <View style={styles.stepList}>
                {plan.steps.map((item) => (
                  <View key={item.stepNumber} style={styles.stepRow}>
                    <View style={[styles.stepNumBadge, { backgroundColor: persona.solid }]}>
                      <Text
                        maxFontSizeMultiplier={1.2}
                        style={[styles.stepNumText, { color: persona.onSolid }]}
                      >
                        {item.stepNumber}
                      </Text>
                    </View>
                    <Text
                      maxFontSizeMultiplier={1.35}
                      style={[styles.stepText, { color: colors.ink }]}
                    >
                      {item.title}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </GroupedCard>

          {errorMsg ? (
            <Text maxFontSizeMultiplier={1.35} style={[styles.err, { color: colors.danger }]}>
              {errorMsg}
            </Text>
          ) : null}
        </Animated.View>
      </ScrollView>

      <View style={[styles.ctaFooter, { borderTopColor: colors.border, backgroundColor: colors.bg }]}>
        <OnboardingButton
          label="Upload your first notes"
          palette={persona}
          onPress={onUploadNotes}
          loading={submitting}
          icon={<Upload size={18} color={persona.onSolid} strokeWidth={2.2} />}
        />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Skip for now"
          disabled={submitting}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            onSkipForNow();
          }}
          style={({ pressed }) => [styles.skipBtn, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text
            maxFontSizeMultiplier={1.35}
            style={[styles.skipText, { color: colors.inkSecondary }]}
          >
            Skip for now
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  readyScroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 18,
    paddingBottom: 24,
  },
  readyWrap: {
    gap: 20,
  },
  readyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  readyHeaderText: {
    flex: 1,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  readyTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 2,
  },
  heroCard: {
    padding: 20,
    borderWidth: 1.5,
    borderRadius: RADII.xl,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowBlock: {
    gap: 6,
  },
  rowLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  rowValueLg: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginTop: 2,
  },
  rowValue: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  waveBadge: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 16,
  },
  stepList: {
    marginTop: 6,
    gap: 12,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepNumBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  stepText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  err: {
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  ctaFooter: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  skipBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
