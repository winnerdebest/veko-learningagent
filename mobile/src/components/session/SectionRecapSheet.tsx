import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Target,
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
  const [showManuscript, setShowManuscript] = useState(false);

  const mins = Math.max(1, Math.round((report.duration_seconds || 0) / 60));

  return (
    <View style={styles.container}>
      {/* Section Header Pill */}
      <Animated.View entering={FadeIn.duration(220)} style={styles.headerBlock}>
        <Text style={[styles.eyebrow, { color: colors.accent }]}>
          SECTION {report.section_index} OVERVIEW · {mins} MIN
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

      {/* What You Nailed */}
      {report.what_went_right.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(40).duration(240)}>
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

      {/* Where You Slipped */}
      {report.what_went_wrong.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(80).duration(240)}>
          <GroupedCard style={styles.card}>
            <View style={styles.cardHeader}>
              <AlertTriangle size={16} color={colors.warning} strokeWidth={2.2} />
              <Text style={[styles.cardTitle, { color: colors.ink }]}>What Needs Work</Text>
            </View>
            <View style={styles.bulletList}>
              {report.what_went_wrong.map((item, i) => (
                <View key={i} style={styles.bulletRow}>
                  <View style={[styles.dot, { backgroundColor: colors.warning }]} />
                  <Text style={[styles.bulletText, { color: colors.inkSecondary }]}>{item}</Text>
                </View>
              ))}
            </View>
          </GroupedCard>
        </Animated.View>
      ) : null}

      {/* Patterns Veko Noticed */}
      {report.patterns_noticed.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(120).duration(240)}>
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

      {/* Focus Next */}
      {report.focus_next.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(160).duration(240)}>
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

      {/* Expandable Full Session Manuscript */}
      {report.transcript.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(200).duration(240)}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setShowManuscript((v) => !v);
            }}
            style={[
              styles.manuscriptToggle,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.manuscriptLeft}>
              <FileText size={15} color={colors.accent} strokeWidth={2} />
              <Text style={[styles.manuscriptToggleText, { color: colors.ink }]}>
                Session Manuscript ({report.transcript.length} turns)
              </Text>
            </View>
            {showManuscript ? (
              <ChevronUp size={17} color={colors.inkTertiary} strokeWidth={2} />
            ) : (
              <ChevronDown size={17} color={colors.inkTertiary} strokeWidth={2} />
            )}
          </Pressable>

          {showManuscript ? (
            <GroupedCard style={styles.manuscriptCard}>
              <ScrollView nestedScrollEnabled style={{ maxHeight: 280 }}>
                <View style={styles.turnList}>
                  {report.transcript.map((turn, idx) => {
                    const isUser = turn.role === 'user';
                    return (
                      <View key={idx} style={styles.turnItem}>
                        <Text
                          style={[
                            styles.turnRole,
                            { color: isUser ? colors.inkTertiary : colors.accent },
                          ]}
                        >
                          {isUser ? 'YOU' : 'VEKO'}
                        </Text>
                        <Text style={[styles.turnText, { color: colors.ink }]}>{turn.text}</Text>
                      </View>
                    );
                  })}
                </View>
              </ScrollView>
            </GroupedCard>
          ) : null}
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
  manuscriptToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  manuscriptLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  manuscriptToggleText: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  manuscriptCard: {
    marginTop: 8,
  },
  turnList: {
    gap: 12,
  },
  turnItem: {
    gap: 2,
  },
  turnRole: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  turnText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
});
