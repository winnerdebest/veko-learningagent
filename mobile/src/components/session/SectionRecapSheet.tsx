import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-react-native';

import { SectionSessionReport } from '@/api/client';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

interface SectionRecapContentProps {
  report: SectionSessionReport;
}

export function SectionRecapContent({ report }: SectionRecapContentProps) {
  const { colors } = useTheme();
  const [tab, setTab] = useState<'summary' | 'quiz'>('summary');

  const mins = Math.max(1, Math.round((report.duration_seconds || 0) / 60));
  const quizLog = report.quiz_log || [];
  const quizCorrect = quizLog.filter((q) => q.correct).length;
  const quizPct = quizLog.length > 0 ? Math.round((quizCorrect / quizLog.length) * 100) : null;

  const hasCoachInsights = Boolean(
    report.overview ||
      report.what_went_right.length > 0 ||
      report.what_went_wrong.length > 0 ||
      report.patterns_noticed.length > 0 ||
      report.focus_next.length > 0
  );

  // Keep summary breathable: surface top 2–3 crisp points without walls of text
  const topFixes = report.what_went_wrong.slice(0, 3);
  const topWins = report.what_went_right.slice(0, 3);
  const primaryFocus = report.focus_next[0] || null;
  const topHabit = report.patterns_noticed[0] || null;

  return (
    <View style={styles.container}>
      {/* Tier 1: Clean Hero Verdict + Compact 3-Stat Strip */}
      <Animated.View entering={FadeIn.duration(220)} style={styles.headerBlock}>
        <Text style={[styles.eyebrow, { color: colors.accent }]}>
          CHAPTER {report.section_index} · {hasCoachInsights ? 'COACH RECAP' : 'QUIZ RESULTS'}
        </Text>
        <Text style={[styles.sectionTitle, { color: colors.ink }]} numberOfLines={2}>
          {report.section_title}
        </Text>
        {report.overview ? (
          <Text style={[styles.overviewText, { color: colors.inkSecondary }]}>
            {report.overview}
          </Text>
        ) : null}
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(30).duration(220)} style={styles.statStrip}>
        {quizPct !== null ? (
          <View
            style={[
              styles.statTile,
              {
                backgroundColor: quizPct >= 60 ? colors.accentSoft : colors.surface,
                borderColor: quizPct >= 60 ? colors.accent : colors.border,
              },
            ]}
          >
            <Sparkles
              size={14}
              color={quizPct >= 60 ? colors.accent : colors.warning}
              strokeWidth={2.2}
            />
            <Text
              style={[
                styles.statValue,
                { color: quizPct >= 60 ? colors.accent : colors.warning },
              ]}
            >
              {quizPct}%
            </Text>
            <Text style={[styles.statLabel, { color: colors.inkSecondary }]}>
              {quizCorrect}/{quizLog.length} Quiz
            </Text>
          </View>
        ) : (
          <View
            style={[
              styles.statTile,
              { backgroundColor: colors.accentSoft, borderColor: colors.accent },
            ]}
          >
            <CheckCircle2 size={14} color={colors.accent} strokeWidth={2.2} />
            <Text style={[styles.statValue, { color: colors.accent }]}>
              {report.what_went_right.length}
            </Text>
            <Text style={[styles.statLabel, { color: colors.inkSecondary }]}>Nailed</Text>
          </View>
        )}

        <View style={[styles.statTile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Clock size={14} color={colors.inkSecondary} strokeWidth={2.1} />
          <Text style={[styles.statValue, { color: colors.ink }]}>{mins}m</Text>
          <Text style={[styles.statLabel, { color: colors.inkSecondary }]}>Time</Text>
        </View>

        <View
          style={[
            styles.statTile,
            {
              backgroundColor: colors.surface,
              borderColor: report.what_went_wrong.length > 0 ? colors.warning : colors.border,
            },
          ]}
        >
          <AlertTriangle
            size={14}
            color={report.what_went_wrong.length > 0 ? colors.warning : colors.inkTertiary}
            strokeWidth={2.2}
          />
          <Text
            style={[
              styles.statValue,
              {
                color:
                  report.what_went_wrong.length > 0 ? colors.warning : colors.inkSecondary,
              },
            ]}
          >
            {report.what_went_wrong.length}
          </Text>
          <Text style={[styles.statLabel, { color: colors.inkSecondary }]}>To Review</Text>
        </View>
      </Animated.View>

      {/* Tier 2: Single Actionable #1 Focus Spotlight */}
      {primaryFocus ? (
        <Animated.View
          entering={FadeInDown.delay(60).duration(220)}
          style={[
            styles.focusBanner,
            { backgroundColor: colors.accentSoft, borderColor: colors.accent },
          ]}
        >
          <View style={[styles.focusIconBox, { backgroundColor: colors.accent }]}>
            <Target size={14} color={colors.accentInk} strokeWidth={2.4} />
          </View>
          <View style={styles.focusBody}>
            <Text style={[styles.focusEyebrow, { color: colors.accent }]}>NEXT FOCUS</Text>
            <Text style={[styles.focusText, { color: colors.ink }]}>{primaryFocus}</Text>
          </View>
        </Animated.View>
      ) : null}

      {/* Tier 3: Segmented Toggle (Summary vs. Quiz Breakdown) so details never clog the page */}
      {hasCoachInsights && quizLog.length > 0 ? (
        <View style={[styles.segmentBar, { backgroundColor: colors.surfaceSubtle }]}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setTab('summary');
            }}
            style={[
              styles.segmentBtn,
              tab === 'summary' ? [styles.segmentActive, { backgroundColor: colors.surface }] : null,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                {
                  color: tab === 'summary' ? colors.ink : colors.inkSecondary,
                  fontWeight: tab === 'summary' ? '700' : '600',
                },
              ]}
            >
              Takeaways
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setTab('quiz');
            }}
            style={[
              styles.segmentBtn,
              tab === 'quiz' ? [styles.segmentActive, { backgroundColor: colors.surface }] : null,
            ]}
          >
            <ClipboardCheck
              size={13}
              color={tab === 'quiz' ? colors.accent : colors.inkSecondary}
              strokeWidth={2.2}
            />
            <Text
              style={[
                styles.segmentText,
                {
                  color: tab === 'quiz' ? colors.ink : colors.inkSecondary,
                  fontWeight: tab === 'quiz' ? '700' : '600',
                },
              ]}
            >
              Quiz ({quizCorrect}/{quizLog.length})
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Summary Tab (Unified Clean Card — Zero Wall of Text) */}
      {(tab === 'summary' && hasCoachInsights) || quizLog.length === 0 ? (
        <Animated.View entering={FadeIn.duration(180)} style={styles.tabStack}>
          {topFixes.length > 0 || topWins.length > 0 ? (
            <GroupedCard style={styles.unifiedCard}>
              {topFixes.length > 0 ? (
                <View style={styles.groupBlock}>
                  <View style={styles.groupHead}>
                    <AlertTriangle size={14} color={colors.warning} strokeWidth={2.3} />
                    <Text style={[styles.groupTitle, { color: colors.ink }]}>To Tighten Up</Text>
                  </View>
                  {topFixes.map((item, i) => (
                    <View key={`fix-${i}`} style={styles.bulletRow}>
                      <View style={[styles.dot, { backgroundColor: colors.warning }]} />
                      <Text style={[styles.bulletText, { color: colors.ink }]}>{item}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {topFixes.length > 0 && topWins.length > 0 ? (
                <View style={[styles.divider, { backgroundColor: colors.border }]} />
              ) : null}

              {topWins.length > 0 ? (
                <View style={styles.groupBlock}>
                  <View style={styles.groupHead}>
                    <CheckCircle2 size={14} color={colors.accent} strokeWidth={2.3} />
                    <Text style={[styles.groupTitle, { color: colors.ink }]}>What Clicked</Text>
                  </View>
                  {topWins.map((item, i) => (
                    <View key={`win-${i}`} style={styles.bulletRow}>
                      <View style={[styles.dot, { backgroundColor: colors.accent }]} />
                      <Text style={[styles.bulletText, { color: colors.inkSecondary }]}>{item}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </GroupedCard>
          ) : null}

          {topHabit ? (
            <View
              style={[
                styles.habitStrip,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Brain size={15} color={colors.accent} strokeWidth={2.2} />
              <Text style={[styles.habitText, { color: colors.inkSecondary }]}>
                <Text style={{ color: colors.ink, fontWeight: '600' }}>Coach note: </Text>
                {topHabit}
              </Text>
            </View>
          ) : null}
        </Animated.View>
      ) : null}

      {/* Quiz Breakdown Tab (On-Demand Itemized Q&A) */}
      {(tab === 'quiz' || !hasCoachInsights) && quizLog.length > 0 ? (
        <Animated.View entering={FadeIn.duration(180)}>
          <GroupedCard style={styles.quizCard}>
            <View style={styles.quizLogList}>
              {quizLog.map((item, idx) => {
                const secs = Math.max(1, Math.round((item.time_taken_ms || 0) / 1000));
                return (
                  <View
                    key={`${item.question_id}_${idx}`}
                    style={[
                      styles.quizLogRow,
                      {
                        backgroundColor: colors.surfaceSubtle,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.quizLogTop}>
                      {item.correct ? (
                        <CheckCircle2 size={15} color={colors.accent} strokeWidth={2.3} />
                      ) : (
                        <XCircle size={15} color={colors.danger} strokeWidth={2.3} />
                      )}
                      <Text style={[styles.quizLogQ, { color: colors.ink }]}>
                        {item.question}
                      </Text>
                    </View>
                    <Text style={[styles.quizLogMeta, { color: colors.inkSecondary }]}>
                      Picked ({secs}s):{' '}
                      <Text
                        style={{
                          color: item.correct ? colors.accent : colors.danger,
                          fontWeight: '600',
                        }}
                      >
                        {item.student_answer}
                      </Text>
                    </Text>
                    {!item.correct && item.correct_answer ? (
                      <Text style={[styles.quizLogMeta, { color: colors.inkSecondary }]}>
                        Answer:{' '}
                        <Text style={{ color: colors.accent, fontWeight: '600' }}>
                          {item.correct_answer}
                        </Text>
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </GroupedCard>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  headerBlock: {
    marginBottom: 2,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginTop: 4,
  },
  overviewText: {
    fontSize: 14.5,
    lineHeight: 20.5,
    marginTop: 6,
  },
  statStrip: {
    flexDirection: 'row',
    gap: 8,
  },
  statTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 11,
    paddingHorizontal: 8,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  statLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  focusBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    padding: 13,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  focusIconBox: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  focusBody: {
    flex: 1,
    gap: 2,
  },
  focusEyebrow: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  focusText: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 19.5,
  },
  segmentBar: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: RADII.md,
    gap: 3,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: RADII.md - 2,
  },
  segmentActive: {
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentText: {
    fontSize: 13,
    letterSpacing: -0.1,
  },
  tabStack: {
    gap: 10,
  },
  unifiedCard: {
    gap: 12,
  },
  groupBlock: {
    gap: 7,
  },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 1,
  },
  groupTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 7,
  },
  bulletText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19.5,
  },
  habitStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  habitText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18.5,
  },
  quizCard: {
    gap: 8,
  },
  quizLogList: {
    gap: 8,
  },
  quizLogRow: {
    padding: 10,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  quizLogTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  quizLogQ: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 18.5,
  },
  quizLogMeta: {
    fontSize: 12.5,
    lineHeight: 17,
    paddingLeft: 22,
  },
});
