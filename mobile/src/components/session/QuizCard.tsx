import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, { FadeIn, FadeInUp, FadeOutDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Check, X } from 'lucide-react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

const LETTERS = ['A', 'B', 'C', 'D'] as const;

export interface QuizRevealState {
  selected_index: number | null;
  correct_index: number;
  correct: boolean;
  explanation: string;
  via: string;
}

export interface ActiveQuizCard {
  round_id: string;
  scope: 'section' | 'deck' | 'missed' | string;
  section_index: number;
  question_id: string;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
  question_number: number;
  total_in_round: number;
  round_correct: number;
  locked?: boolean;
  reveal?: QuizRevealState | null;
}

interface QuizCardProps {
  card: ActiveQuizCard;
  onSelectOption: (questionId: string, optionIndex: number) => void;
}

export function QuizCard({ card, onSelectOption }: QuizCardProps) {
  const { colors } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const isDark = colors.mode === 'dark';
  const isCompact = windowHeight < 760;
  const maxCardHeight = Math.max(250, Math.min(490, Math.round(windowHeight * (isCompact ? 0.56 : 0.55))));

  const [localSelected, setLocalSelected] = useState<number | null>(
    card.reveal?.selected_index ?? null
  );
  const lockedQuestionRef = useRef<string | null>(card.locked ? card.question_id : null);

  // Reset local selection & lock whenever backend pushes a new question,
  // or sync reveal state when restored / answered by voice.
  useEffect(() => {
    if (card.locked || card.reveal) {
      lockedQuestionRef.current = card.question_id;
      if (card.reveal && card.reveal.selected_index !== undefined) {
        setLocalSelected(card.reveal.selected_index);
      }
    } else if (lockedQuestionRef.current !== card.question_id) {
      lockedQuestionRef.current = null;
      setLocalSelected(null);
    }
  }, [card.question_id, card.locked, card.reveal]);

  const isLocked =
    Boolean(card.locked) ||
    Boolean(card.reveal) ||
    lockedQuestionRef.current === card.question_id ||
    localSelected !== null;

  const chosenIndex = card.reveal?.selected_index ?? localSelected;
  const correctIndex = card.reveal?.correct_index ?? card.correct_index;
  const explanationText = card.reveal?.explanation || card.explanation;

  const handlePressOption = (idx: number) => {
    // Hard double-tap / post-lock guard
    if (isLocked || lockedQuestionRef.current === card.question_id) return;
    lockedQuestionRef.current = card.question_id;
    setLocalSelected(idx);

    const isRight = idx === card.correct_index;
    Haptics.impactAsync(
      isRight ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Heavy
    ).catch(() => {});

    onSelectOption(card.question_id, idx);
  };

  const scopeLabel =
    card.scope === 'deck'
      ? 'EXAM QUIZ'
      : card.scope === 'missed'
      ? 'RE-QUIZ MISSED'
      : 'QUICK CHECK';

  const dangerBg = isDark ? 'rgba(255, 69, 58, 0.16)' : 'rgba(255, 59, 48, 0.10)';

  return (
    <Animated.View
      key={card.question_id}
      entering={FadeInUp.duration(240)}
      exiting={FadeOutDown.duration(180)}
      style={[
        styles.card,
        isCompact ? styles.cardCompact : null,
        {
          maxHeight: maxCardHeight,
          backgroundColor: isDark ? 'rgba(28, 28, 30, 0.96)' : 'rgba(255, 255, 255, 0.96)',
          borderColor: colors.borderStrong,
        },
      ]}
    >
      <BlurView intensity={85} tint={colors.blurTint} style={StyleSheet.absoluteFill} />

      <View style={[styles.header, isCompact ? styles.headerCompact : null]}>
        <View style={styles.headerLeft}>
          <Text style={[styles.eyebrow, { color: colors.accent }]} numberOfLines={1}>
            {scopeLabel} · QUESTION {card.question_number} OF {card.total_in_round}
          </Text>
        </View>
        <View style={[styles.hintPill, { backgroundColor: colors.surfaceSubtle }]}>
          <Text style={[styles.hintPillText, { color: colors.inkSecondary }]}>
            {isLocked
              ? card.reveal?.via === 'voice'
                ? 'Voice'
                : 'Locked'
              : 'Tap or say A–D'}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.bodyScroll}
        contentContainerStyle={styles.bodyContent}
        showsVerticalScrollIndicator
        nestedScrollEnabled
      >
        <Text
          style={[
            styles.questionText,
            isCompact ? styles.questionTextCompact : null,
            { color: colors.ink },
          ]}
        >
          {card.question}
        </Text>

        <View style={[styles.optionsList, isCompact ? styles.optionsListCompact : null]}>
          {card.options.slice(0, 4).map((opt, idx) => {
            const letter = LETTERS[idx] || String(idx + 1);
            const isChosen = chosenIndex === idx;
            const isCorrectOpt = idx === correctIndex;

            let bg = colors.surfaceSubtle;
            let borderColor = colors.border;
            let badgeBg = colors.surface;
            let badgeText = colors.ink;
            let labelColor = colors.ink;
            let statusIcon: 'check' | 'x' | null = null;

            if (isLocked) {
              if (isCorrectOpt) {
                bg = colors.accentSoft;
                borderColor = colors.accent;
                badgeBg = colors.accent;
                badgeText = colors.accentInk;
                statusIcon = 'check';
              } else if (isChosen && !isCorrectOpt) {
                bg = dangerBg;
                borderColor = colors.danger;
                badgeBg = colors.danger;
                badgeText = '#FFFFFF';
                statusIcon = 'x';
              } else {
                labelColor = colors.inkTertiary;
                badgeText = colors.inkTertiary;
              }
            }

            return (
              <Pressable
                key={`${card.question_id}_${idx}`}
                disabled={isLocked}
                onPress={() => handlePressOption(idx)}
                style={({ pressed }) => [
                  styles.optionBtn,
                  isCompact ? styles.optionBtnCompact : null,
                  {
                    backgroundColor: bg,
                    borderColor,
                    opacity: !isLocked && pressed ? 0.82 : 1,
                  },
                ]}
              >
                <View style={[styles.letterBadge, { backgroundColor: badgeBg }]}>
                  {statusIcon === 'check' ? (
                    <Check size={13} color={badgeText} strokeWidth={2.8} />
                  ) : statusIcon === 'x' ? (
                    <X size={13} color={badgeText} strokeWidth={2.8} />
                  ) : (
                    <Text style={[styles.letterText, { color: badgeText }]}>{letter}</Text>
                  )}
                </View>
                <Text
                  style={[
                    styles.optionText,
                    isCompact ? styles.optionTextCompact : null,
                    { color: labelColor },
                  ]}
                >
                  {opt}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {isLocked && explanationText ? (
          <Animated.View
            entering={FadeIn.duration(180)}
            style={[
              styles.explainBox,
              {
                backgroundColor: colors.surfaceSubtle,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.explainText, { color: colors.inkSecondary }]}>
              {explanationText}
            </Text>
          </Animated.View>
        ) : null}
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 14,
    marginBottom: 6,
    borderRadius: RADII.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    padding: 14,
    flexShrink: 1,
  },
  cardCompact: {
    marginHorizontal: 12,
    padding: 11,
    marginBottom: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  headerCompact: {
    marginBottom: 6,
  },
  headerLeft: {
    flex: 1,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.75,
  },
  hintPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  hintPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  bodyScroll: {
    flexGrow: 0,
  },
  bodyContent: {
    paddingBottom: 2,
  },
  questionText: {
    fontSize: 15.5,
    fontWeight: '600',
    lineHeight: 21,
    letterSpacing: -0.2,
    marginBottom: 11,
  },
  questionTextCompact: {
    fontSize: 14.5,
    lineHeight: 19.5,
    marginBottom: 8,
  },
  optionsList: {
    gap: 8,
  },
  optionsListCompact: {
    gap: 6,
  },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  optionBtnCompact: {
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  letterBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  optionText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
  },
  optionTextCompact: {
    fontSize: 13.5,
    lineHeight: 18,
  },
  explainBox: {
    marginTop: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  explainText: {
    fontSize: 12.5,
    lineHeight: 17.5,
  },
});
