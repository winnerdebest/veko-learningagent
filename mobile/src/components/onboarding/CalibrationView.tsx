import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Check } from 'lucide-react-native';

import { TutorVibe } from '@/api/client';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { SpringButton } from '@/components/ui/SpringButton';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';
import { MiniWaveform } from './MiniWaveform';

const VIBE_NAMES: Record<TutorVibe, string> = {
  chill: 'Chill Study Buddy',
  savage: 'Savage Tutor',
  brainrot: 'Brainrot / ELI5',
};

interface CalibrationViewProps {
  name: string;
  department: string;
  educationLevel: string;
  struggle: string;
  vibe: TutorVibe;
  submitting: boolean;
  errorMsg: string | null;
  ctaLabel?: string;
  onComplete: () => void;
}

export function CalibrationView({
  name,
  department,
  educationLevel,
  struggle,
  vibe,
  submitting,
  errorMsg,
  ctaLabel = 'Open My Study Desk',
  onComplete,
}: CalibrationViewProps) {
  const { colors } = useTheme();
  const [pct, setPct] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [ready, setReady] = useState(false);

  const steps = [
    `Tuning your ${VIBE_NAMES[vibe]} voice`,
    `Adapting examples for ${department || educationLevel || 'your classes'}`,
    'Building your adaptive teach + recall loop',
  ];

  useEffect(() => {
    const interval = setInterval(() => {
      setPct((prev) => (prev < 100 ? Math.min(100, prev + 4) : 100));
    }, 85);

    const timers = [
      setTimeout(() => {
        setCompletedCount(1);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }, 650),
      setTimeout(() => {
        setCompletedCount(2);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }, 1350),
      setTimeout(() => {
        setCompletedCount(3);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }, 2050),
      setTimeout(() => {
        setReady(true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }, 2500),
    ];

    return () => {
      clearInterval(interval);
      timers.forEach(clearTimeout);
    };
  }, []);

  if (!ready) {
    return (
      <Animated.View entering={FadeIn.duration(260)} style={styles.calibratingWrap}>
        <VekoCompanion mood="thinking" size={88} speaking />

        <Text style={[styles.pctText, { color: colors.accent }]}>{pct}%</Text>
        <Text style={[styles.calTitle, { color: colors.ink }]}>
          Setting up Veko for {name || 'you'}...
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
                      backgroundColor: done ? colors.accent : colors.surfaceSubtle,
                      borderColor: done ? colors.accent : colors.borderStrong,
                    },
                  ]}
                >
                  {done ? <Check size={12} color={colors.accentInk} strokeWidth={2.8} /> : null}
                </View>
                <Text
                  style={[
                    styles.checkText,
                    {
                      color: done ? colors.ink : colors.inkTertiary,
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
    <Animated.View entering={FadeInDown.duration(320)} style={styles.readyWrap}>
      {/* Live Companion Header — zero AI sparkle/star icons */}
      <View style={styles.readyHeader}>
        <VekoCompanion mood={vibe as VekoMood} size={64} speaking />
        <View style={styles.readyHeaderText}>
          <Text style={[styles.eyebrow, { color: colors.accent }]}>READY FOR {name.toUpperCase() || 'YOU'}</Text>
          <Text style={[styles.readyTitle, { color: colors.ink }]}>
            Your study desk is set.
          </Text>
        </View>
      </View>

      <GroupedCard style={styles.summaryCard}>
        <View style={styles.summaryTop}>
          <View>
            <Text style={[styles.cardEyebrow, { color: colors.inkTertiary }]}>ACTIVE TUTOR</Text>
            <Text style={[styles.cardHeadline, { color: colors.ink }]}>{VIBE_NAMES[vibe]}</Text>
          </View>
          <View style={[styles.waveBadge, { backgroundColor: colors.accentSoft }]}>
            <MiniWaveform active color={colors.accent} />
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        <View style={styles.metaGrid}>
          <View style={styles.metaItem}>
            <Text style={[styles.cardEyebrow, { color: colors.inkTertiary }]}>FOCUS</Text>
            <Text style={[styles.metaVal, { color: colors.ink }]} numberOfLines={1}>
              {department || educationLevel}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={[styles.cardEyebrow, { color: colors.inkTertiary }]}>TACKLING</Text>
            <Text style={[styles.metaVal, { color: colors.ink }]} numberOfLines={1}>
              {struggle}
            </Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* Clean Retention Trajectory Curve (Apple Health / Cal AI style) */}
        <View style={styles.chartHeader}>
          <Text style={[styles.cardEyebrow, { color: colors.inkTertiary }]}>MEMORY RETENTION</Text>
          <Text style={[styles.chartTag, { color: colors.accent }]}>3× Active Recall</Text>
        </View>

        <View style={styles.chartWrap}>
          <Svg width="100%" height={86} viewBox="0 0 280 86">
            {/* Passive re-reading drop-off curve */}
            <Path
              d="M 8 24 C 70 46, 150 64, 272 74"
              stroke={colors.inkTertiary}
              strokeWidth="2.5"
              strokeDasharray="5 5"
              fill="none"
              opacity={0.5}
            />
            {/* Veko active voice recall curve */}
            <Path
              d="M 8 68 C 72 58, 156 30, 272 14"
              stroke={colors.accent}
              strokeWidth="3.5"
              strokeLinecap="round"
              fill="none"
            />
            <Circle cx="272" cy="14" r="5" fill={colors.accent} />
            <Circle cx="272" cy="74" r="3.5" fill={colors.inkTertiary} opacity={0.55} />
          </Svg>
          <View style={styles.chartLegend}>
            <Text style={[styles.legendText, { color: colors.inkTertiary }]}>Day 1</Text>
            <Text style={[styles.legendText, { color: colors.inkSecondary }]}>Exam Day</Text>
          </View>
        </View>
      </GroupedCard>

      {errorMsg ? <Text style={[styles.err, { color: colors.danger }]}>{errorMsg}</Text> : null}

      <View style={styles.ctaWrap}>
        <SpringButton
          label={ctaLabel}
          onPress={onComplete}
          loading={submitting}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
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
    marginTop: 6,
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
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: {
    fontSize: 15,
    letterSpacing: -0.15,
  },
  readyWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  readyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 18,
  },
  readyHeaderText: {
    flex: 1,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
    marginBottom: 3,
  },
  readyTitle: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.7,
    lineHeight: 31,
  },
  summaryCard: {
    padding: 20,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 4,
  },
  cardHeadline: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  waveBadge: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADII.pill,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 15,
  },
  metaGrid: {
    flexDirection: 'row',
    gap: 14,
  },
  metaItem: {
    flex: 1,
  },
  metaVal: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  chartTag: {
    fontSize: 12,
    fontWeight: '700',
  },
  chartWrap: {
    marginTop: 2,
  },
  chartLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
  },
  err: {
    marginTop: 14,
    fontSize: 14,
    textAlign: 'center',
  },
  ctaWrap: {
    marginTop: 22,
  },
});
