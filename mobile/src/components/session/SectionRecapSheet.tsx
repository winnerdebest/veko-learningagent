import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ClipboardCheck,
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
  const mins = Math.max(1, Math.round((report.duration_seconds || 0) / 60));

  return (
    <View style={styles.container}>
      {/* Section Header + Verdict */}
      <Animated.View entering={FadeIn.duration(220)} style={styles.headerBlock}>
        <Text style={[styles.eyebrow, { color: colors.accent }]}>
          SECTION {report.section_index} COACH REVIEW · {mins} MIN
        </Text>
        <Text style={[styles.sectionTitle, { color: colors.ink }]}>
          {report.section_title}
        </Text>
        {report.overview ? (
          <Text style={[styles.overviewText, { color: colors.inkSecondary }]}>
            {report.overview}
          </Text>
        ) : null}
      </Animated.View>

      {/* At-a-Glance Scorecard Pill Row */}
      <Animated.View entering={FadeInDown.delay(30).duration(220)} style={styles.scoreGrid}>
        <View
          style={[
            styles.scoreTile,
            { backgroundColor: colors.accentSoft, borderColor: colors.accent },
          ]}
        >
          <CheckCircle2 size={16} color={colors.accent} strokeWidth={2.3} />
          <Text style={[styles.scoreNum, { color: colors.accent }]}>
            {report.what_went_right.length}
          </Text>
          <Text style={[styles.scoreLabel, { color: colors.ink }]}>Nailed</Text>
        </View>

        <View
          style={[
            styles.scoreTile,
            {
              backgroundColor: colors.surface,
              borderColor: report.what_went_wrong.length > 0 ? colors.warning : colors.border,
            },
          ]}
        >
          <AlertTriangle
            size={16}
            color={report.what_went_wrong.length > 0 ? colors.warning : colors.inkTertiary}
            strokeWidth={2.3}
          />
          <Text
            style={[
              styles.scoreNum,
              {
                color: report.what_went_wrong.length > 0 ? colors.warning : colors.inkSecondary,
              },
            ]}
          >
            {report.what_went_wrong.length}
          </Text>
          <Text style={[styles.scoreLabel, { color: colors.ink }]}>Needs Work</Text>
        </View>
      </Animated.View>

      {/* Where You're Slipping (Put Right Up Front So You Know Immediately What To Fix) */}
      {report.what_went_wrong.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(60).duration(240)}>
          <GroupedCard style={styles.card}>
            <View style={styles.cardHeader}>
              <AlertTriangle size={16} color={colors.warning} strokeWidth={2.2} />
              <Text style={[styles.cardTitle, { color: colors.ink }]}>Where You’re Slipping</Text>
            </View>
            <View style={styles.bulletList}>
              {report.what_went_wrong.map((item, i) => (
                <View key={i} style={styles.bulletRow}>
                  <View style={[styles.dot, { backgroundColor: colors.warning }]} />
                  <Text style={[styles.bulletText, { color: colors.ink }]}>{item}</Text>
                </View>
              ))}
            </View>
          </GroupedCard>
        </Animated.View>
      ) : null}

      {/* What You Nailed */}
      {report.what_went_right.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(100).duration(240)}>
          <GroupedCard style={styles.card}>
            <View style={styles.cardHeader}>
              <CheckCircle2 size={16} color={colors.accent} strokeWidth={2.2} />
              <Text style={[styles.cardTitle, { color: colors.ink }]}>What You Nailed</Text>
            </View>
            <View style={styles.bulletList}>
              {report.what_went_right.map((item, i) => (
                <View key={i} style={styles.bulletRow}>
                  <View style={[styles.dot, { backgroundColor: colors.accent }]} />
                  <Text style={[styles.bulletText, { color: colors.inkSecondary }]}>{item}</Text>
                </View>
              ))}
            </View>
          </GroupedCard>
        </Animated.View>
      ) : null}

      {/* Habits & Patterns Veko Noticed */}
      {report.patterns_noticed.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(140).duration(240)}>
          <GroupedCard style={styles.card}>
            <View style={styles.cardHeader}>
              <Brain size={16} color={colors.accent} strokeWidth={2.2} />
              <Text style={[styles.cardTitle, { color: colors.ink }]}>
                What Veko Noticed About You
              </Text>
            </View>
            <View style={styles.bulletList}>
              {report.patterns_noticed.map((item, i) => (
                <View key={i} style={styles.bulletRow}>
                  <View style={[styles.dot, { backgroundColor: colors.inkTertiary }]} />
                  <Text style={[styles.bulletText, { color: colors.ink }]}>{item}</Text>
                </View>
              ))}
            </View>
          </GroupedCard>
        </Animated.View>
      ) : null}

      {/* Focus On Next */}
      {report.focus_next.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(180).duration(240)}>
          <GroupedCard style={styles.card}>
            <View style={styles.cardHeader}>
              <Target size={16} color={colors.accent} strokeWidth={2.2} />
              <Text style={[styles.cardTitle, { color: colors.ink }]}>Focus On Next</Text>
            </View>
            <View style={styles.bulletList}>
              {report.focus_next.map((item, i) => (
                <View key={i} style={styles.bulletRow}>
                  <View style={[styles.dot, { backgroundColor: colors.accent }]} />
                  <Text style={[styles.bulletText, { color: colors.inkSecondary }]}>{item}</Text>
                </View>
              ))}
            </View>
          </GroupedCard>
        </Animated.View>
      ) : null}

      {/* Objective Quiz Question Log */}
      {report.quiz_log && report.quiz_log.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(220).duration(240)}>
          <GroupedCard style={styles.card}>
            <View style={styles.cardHeader}>
              <ClipboardCheck size={16} color={colors.accent} strokeWidth={2.2} />
              <Text style={[styles.cardTitle, { color: colors.ink }]}>
                Quiz Breakdown ({report.quiz_log.filter((q) => q.correct).length}/
                {report.quiz_log.length})
              </Text>
            </View>
            <View style={styles.quizLogList}>
              {report.quiz_log.map((item, idx) => {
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
                      Your answer ({item.via}, {secs}s):{' '}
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
                        Correct:{' '}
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
    fontSize: 11.5,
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
    lineHeight: 21,
    marginTop: 6,
  },
  scoreGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  scoreTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  scoreNum: {
    fontSize: 17,
    fontWeight: '800',
  },
  scoreLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  card: {
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  bulletList: {
    gap: 8,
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
    fontSize: 14,
    lineHeight: 20,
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
