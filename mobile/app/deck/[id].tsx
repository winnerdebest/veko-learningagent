import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import {
  AlertTriangle,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Flame,
  Mic,
  Pencil,
  RotateCcw,
  X,
  Zap,
} from 'lucide-react-native';

import { api, DeckProgress, SectionSessionReport, StudyDeck, TutorVibe } from '@/api/client';
import { RenameDeckModal } from '@/components/library/RenameDeckModal';
import { SectionRecapContent } from '@/components/session/SectionRecapSheet';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { SpringButton } from '@/components/ui/SpringButton';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

const VIBE_OPTIONS: { id: TutorVibe; label: string; icon: typeof Coffee }[] = [
  { id: 'chill', label: 'Chill', icon: Coffee },
  { id: 'savage', label: 'Savage', icon: Flame },
  { id: 'brainrot', label: 'Brainrot', icon: Zap },
];

export default function DeckDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { token, user } = useAuth();

  const [deck, setDeck] = useState<StudyDeck | null>(null);
  const [progress, setProgress] = useState<DeckProgress | null>(null);
  const [reports, setReports] = useState<SectionSessionReport[]>([]);
  const [selectedReport, setSelectedReport] = useState<SectionSessionReport | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [vibe, setVibe] = useState<TutorVibe>(user?.default_vibe || 'chill');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setError(null);
    try {
      const [d, p, s] = await Promise.all([
        api.getDeck(token, id),
        api.getDeckProgress(token, id),
        api.listDeckSessions(token, id).catch(() => [] as SectionSessionReport[]),
      ]);
      setDeck(d);
      setProgress(p);
      setReports(s);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load study deck.');
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const handleResetProgress = async () => {
    if (!token || !id) return;
    Haptics.selectionAsync().catch(() => {});
    try {
      const fresh = await api.resetDeckProgress(token, id);
      setProgress(fresh);
    } catch {
      // ignore
    }
  };

  const handleRenameDeck = async (newTitle: string) => {
    if (!token || !id) return;
    const updated = await api.renameDeck(token, id, newTitle);
    setDeck(updated);
  };

  const handleStartSession = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (!id) return;
    router.push({
      pathname: '/session/[id]',
      params: { id, vibe, title: deck?.title || 'Study Session' },
    });
  };

  const hasCoachReview = (r: SectionSessionReport) =>
    Boolean(r.overview || r.what_went_right.length > 0 || r.what_went_wrong.length > 0);
  const coachReports = reports.filter(hasCoachReview);
  const statusByIndex = new Map(
    (progress?.sections || []).map((s) => [s.index, s.status])
  );
  const reportBySection = new Map(reports.map((r) => [r.section_index, r]));
  const latestReport = coachReports.length > 0 ? coachReports[coachReports.length - 1] : null;
  const topStrength = coachReports.flatMap((r) => r.what_went_right)[0] || null;
  const topWeakSpot = coachReports.flatMap((r) => r.what_went_wrong)[0] || null;
  const topPattern = coachReports.flatMap((r) => r.patterns_noticed)[0] || null;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      {/* iOS Top Navigation */}
      <View style={styles.navBar}>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            router.back();
          }}
          hitSlop={12}
          style={[styles.navBtn, { backgroundColor: colors.surface }]}
        >
          <ChevronLeft size={21} color={colors.ink} strokeWidth={2} />
        </Pressable>

        <Text style={[styles.navTitle, { color: colors.ink }]} numberOfLines={1}>
          {deck?.title || 'Study Deck'}
        </Text>

        <Pressable
          onPress={handleResetProgress}
          hitSlop={12}
          style={[styles.navBtn, { backgroundColor: colors.surface }]}
        >
          <RotateCcw size={17} color={colors.inkSecondary} strokeWidth={2} />
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} size="large" />
        </View>
      ) : error || !deck ? (
        <View style={styles.center}>
          <Text style={[styles.errText, { color: colors.inkSecondary }]}>
            {error || 'Study deck not found.'}
          </Text>
          <SpringButton label="Go Back" onPress={() => router.back()} style={{ marginTop: 16 }} />
        </View>
      ) : (
        <>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Unified Voice Session Card */}
            <GroupedCard style={styles.sessionCard}>
              <View style={styles.sessionTop}>
                <VekoCompanion mood={vibe as VekoMood} size={66} speaking />
                <View style={styles.flex}>
                  <Text style={[styles.eyebrow, { color: colors.accent }]}>
                    {deck.source_pages} {deck.source_pages === 1 ? 'PAGE' : 'PAGES'} ·{' '}
                    {deck.sections.length} SECTIONS
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Rename study deck"
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setRenameOpen(true);
                    }}
                    style={styles.headlineRow}
                  >
                    <Text style={[styles.deckHeadline, styles.flex, { color: colors.ink }]}>
                      {deck.title}
                    </Text>
                    <View style={[styles.editTitleBtn, { backgroundColor: colors.surfaceSubtle }]}>
                      <Pencil size={14} color={colors.inkSecondary} strokeWidth={2.2} />
                    </View>
                  </Pressable>
                </View>
              </View>

              {/* Progress Bar */}
              <View style={styles.progressRow}>
                <View style={[styles.progressTrack, { backgroundColor: colors.surfaceSubtle }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: colors.accent,
                        width: `${progress?.completion_pct || 0}%`,
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.progressPct, { color: colors.inkSecondary }]}>
                  {progress?.completion_pct || 0}%
                </Text>
              </View>

              {/* Inline Vibe Picker */}
              <View style={styles.vibeRow}>
                {VIBE_OPTIONS.map((item) => {
                  const Icon = item.icon;
                  const active = vibe === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setVibe(item.id);
                      }}
                      style={[
                        styles.vibeChip,
                        {
                          backgroundColor: active ? colors.accentSoft : colors.surfaceSubtle,
                          borderColor: active ? colors.accent : 'transparent',
                        },
                      ]}
                    >
                      <Icon
                        size={14}
                        color={active ? colors.accent : colors.inkSecondary}
                        strokeWidth={2}
                      />
                      <Text
                        style={[
                          styles.vibeChipText,
                          { color: active ? colors.accent : colors.inkSecondary },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </GroupedCard>

            {/* Glanceable Top-Level Veko Coach Review Card */}
            {latestReport ? (
              <>
                <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>
                  VEKO COACH REVIEW
                </Text>
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setSelectedReport(latestReport);
                  }}
                >
                  <GroupedCard style={styles.coachOverviewCard}>
                    <View style={styles.coachTopHeader}>
                      <View style={styles.flex}>
                        <Text style={[styles.coachCardEyebrow, { color: colors.accent }]}>
                          LAST REVIEWED · SECTION {latestReport.section_index}
                        </Text>
                        <Text style={[styles.coachCardTitle, { color: colors.ink }]} numberOfLines={1}>
                          {latestReport.section_title}
                        </Text>
                      </View>
                      <ChevronRight size={18} color={colors.inkTertiary} strokeWidth={2.2} />
                    </View>

                    <View style={styles.glanceGrid}>
                      <View
                        style={[
                          styles.glanceCol,
                          { backgroundColor: colors.accentSoft },
                        ]}
                      >
                        <View style={styles.glanceColHead}>
                          <CheckCircle2 size={13} color={colors.accent} strokeWidth={2.3} />
                          <Text style={[styles.glanceColLabel, { color: colors.accent }]}>
                            STRONG ON
                          </Text>
                        </View>
                        <Text
                          style={[styles.glanceColText, { color: colors.ink }]}
                          numberOfLines={3}
                        >
                          {topStrength || 'Showing up and talking through the material.'}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.glanceCol,
                          { backgroundColor: colors.surfaceSubtle },
                        ]}
                      >
                        <View style={styles.glanceColHead}>
                          <AlertTriangle size={13} color={colors.warning} strokeWidth={2.3} />
                          <Text style={[styles.glanceColLabel, { color: colors.warning }]}>
                            NEEDS WORK
                          </Text>
                        </View>
                        <Text
                          style={[styles.glanceColText, { color: colors.ink }]}
                          numberOfLines={3}
                        >
                          {topWeakSpot || 'No major gaps flagged yet.'}
                        </Text>
                      </View>
                    </View>

                    {topPattern ? (
                      <View style={[styles.habitBanner, { backgroundColor: colors.surfaceSubtle }]}>
                        <Brain size={14} color={colors.accent} strokeWidth={2.2} />
                        <Text style={[styles.habitText, { color: colors.inkSecondary }]} numberOfLines={2}>
                          <Text style={{ color: colors.ink, fontWeight: '600' }}>Veko noticed: </Text>
                          {topPattern}
                        </Text>
                      </View>
                    ) : null}
                  </GroupedCard>
                </Pressable>
              </>
            ) : null}

            {/* Key Takeaways */}
            {deck.summary.length > 0 ? (
              <>
                <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>
                  KEY TAKEAWAYS
                </Text>
                <GroupedCard>
                  <View style={styles.takeawayList}>
                    {deck.summary.map((point, idx) => (
                      <View key={idx} style={styles.takeawayRow}>
                        <View style={[styles.bullet, { backgroundColor: colors.accent }]} />
                        <Text style={[styles.takeawayText, { color: colors.ink }]}>{point}</Text>
                      </View>
                    ))}
                  </View>
                </GroupedCard>
              </>
            ) : null}

            {/* Teachable Sections */}
            {deck.sections.length > 0 ? (
              <>
                <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>
                  STUDY PATH
                </Text>
                <View style={styles.sectionStack}>
                  {deck.sections.map((sec, idx) => {
                    const num = idx + 1;
                    const st = statusByIndex.get(num) || 'not_started';
                    const done = st === 'covered' || st === 'mastered';
                    const secReport = reportBySection.get(num);
                    return (
                      <GroupedCard key={num} style={styles.secCard}>
                        <View style={styles.secHeader}>
                          <View
                            style={[
                              styles.secBadge,
                              {
                                backgroundColor: done ? colors.accent : colors.surfaceSubtle,
                              },
                            ]}
                          >
                            {done ? (
                              <Check size={13} color={colors.accentInk} strokeWidth={2.6} />
                            ) : (
                              <Text style={[styles.secNum, { color: colors.ink }]}>{num}</Text>
                            )}
                          </View>
                          <View style={styles.flex}>
                            <Text style={[styles.secTitle, { color: colors.ink }]}>
                              {sec.title}
                            </Text>
                            {sec.page_start > 0 ? (
                              <Text style={[styles.secPages, { color: colors.inkTertiary }]}>
                                pp. {sec.page_start}
                                {sec.page_end > sec.page_start ? `–${sec.page_end}` : ''}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                        <Text style={[styles.secExplain, { color: colors.inkSecondary }]}>
                          {sec.explanation}
                        </Text>
                        {secReport && (hasCoachReview(secReport) || (secReport.quiz_log?.length || 0) > 0) ? (
                          <Pressable
                            onPress={() => {
                              Haptics.selectionAsync().catch(() => {});
                              setSelectedReport(secReport);
                            }}
                            style={[
                              styles.sectionCoachBar,
                              {
                                backgroundColor: colors.surfaceSubtle,
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <View style={styles.sectionCoachLeft}>
                              <Text style={[styles.sectionCoachTitle, { color: colors.ink }]}>
                                {hasCoachReview(secReport) ? 'Coach Review' : 'Quiz Results'}
                              </Text>
                              <View style={styles.sectionCoachStats}>
                                {hasCoachReview(secReport) ? (
                                  <>
                                    <View style={[styles.miniDot, { backgroundColor: colors.accent }]} />
                                    <Text style={[styles.sectionCoachStatText, { color: colors.inkSecondary }]}>
                                      {secReport.what_went_right.length} nailed
                                    </Text>
                                    {secReport.what_went_wrong.length > 0 ? (
                                      <>
                                        <View style={[styles.miniDot, { backgroundColor: colors.warning }]} />
                                        <Text style={[styles.sectionCoachStatText, { color: colors.warning }]}>
                                          {secReport.what_went_wrong.length} needs work
                                        </Text>
                                      </>
                                    ) : null}
                                  </>
                                ) : (
                                  <>
                                    <View style={[styles.miniDot, { backgroundColor: colors.accent }]} />
                                    <Text style={[styles.sectionCoachStatText, { color: colors.inkSecondary }]}>
                                      {(secReport.quiz_log || []).filter((q) => q.correct).length}/
                                      {(secReport.quiz_log || []).length} right
                                    </Text>
                                  </>
                                )}
                              </View>
                            </View>
                            <ChevronRight size={16} color={colors.inkTertiary} strokeWidth={2.2} />
                          </Pressable>
                        ) : null}
                      </GroupedCard>
                    );
                  })}
                </View>
              </>
            ) : null}

            {/* Key Concepts */}
            {deck.key_concepts.length > 0 ? (
              <>
                <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>
                  HIGH-YIELD TERMS
                </Text>
                <GroupedCard padded={false}>
                  {deck.key_concepts.map((c, idx) => (
                    <View key={c.term}>
                      <View style={styles.conceptRow}>
                        <View style={styles.conceptHeader}>
                          <BookOpen size={14} color={colors.accent} strokeWidth={2} />
                          <Text style={[styles.conceptTerm, { color: colors.ink }]}>
                            {c.term}
                          </Text>
                        </View>
                        <Text style={[styles.conceptDef, { color: colors.inkSecondary }]}>
                          {c.definition}
                        </Text>
                      </View>
                      {idx < deck.key_concepts.length - 1 ? (
                        <View style={[styles.divider, { backgroundColor: colors.border }]} />
                      ) : null}
                    </View>
                  ))}
                </GroupedCard>
              </>
            ) : null}
          </ScrollView>

          {/* Sticky Bottom Unified Start Session Bar */}
          <View style={[styles.footer, { backgroundColor: colors.bg, borderTopColor: colors.border }]}>
            <SpringButton
              label="Start Session"
              onPress={handleStartSession}
              icon={<Mic size={18} color={colors.bg} strokeWidth={2.1} />}
            />
          </View>
        </>
      )}

      <RenameDeckModal
        visible={renameOpen}
        initialTitle={deck?.title || ''}
        onClose={() => setRenameOpen(false)}
        onSave={handleRenameDeck}
      />

      {/* Section-Scoped AI Coach Report & Manuscript Sheet */}
      <Modal
        visible={Boolean(selectedReport)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedReport(null)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelectedReport(null)} />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor:
                  colors.mode === 'dark' ? 'rgba(28, 28, 30, 0.96)' : 'rgba(242, 242, 247, 0.97)',
                borderColor: colors.borderStrong,
              },
            ]}
          >
            <BlurView intensity={90} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
            <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
            <View style={styles.sheetTopBar}>
              <Text style={[styles.sheetHeading, { color: colors.ink }]}>Coach Report</Text>
              <Pressable
                onPress={() => setSelectedReport(null)}
                hitSlop={10}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
              >
                <X size={16} color={colors.inkSecondary} strokeWidth={2.3} />
              </Pressable>
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.sheetScroll}
            >
              {selectedReport ? <SectionRecapContent report={selectedReport} /> : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  errText: {
    fontSize: 15,
    textAlign: 'center',
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    gap: 12,
  },
  navBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 30,
  },
  sessionCard: {
    padding: 18,
  },
  sessionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 4,
  },
  deckHeadline: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.45,
    lineHeight: 25,
  },
  headlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editTitleBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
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
  progressPct: {
    fontSize: 12,
    fontWeight: '700',
    minWidth: 32,
    textAlign: 'right',
  },
  vibeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
  },
  vibeChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    borderWidth: 1.5,
  },
  vibeChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 22,
    marginBottom: 10,
    marginLeft: 4,
  },
  takeawayList: {
    gap: 10,
  },
  takeawayRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  bullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 7,
  },
  takeawayText: {
    flex: 1,
    fontSize: 14.5,
    lineHeight: 20,
  },
  sectionStack: {
    gap: 11,
  },
  secCard: {
    padding: 16,
  },
  secHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 8,
  },
  secBadge: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secNum: {
    fontSize: 13,
    fontWeight: '700',
  },
  secTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  secPages: {
    fontSize: 12,
    marginTop: 1,
  },
  secExplain: {
    fontSize: 14,
    lineHeight: 20,
  },
  conceptRow: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  conceptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 4,
  },
  conceptTerm: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  conceptDef: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  coachOverviewCard: {
    gap: 12,
  },
  coachTopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  coachCardEyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  coachCardTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.25,
    marginTop: 2,
  },
  glanceGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  glanceCol: {
    flex: 1,
    borderRadius: RADII.md,
    padding: 11,
    gap: 6,
  },
  glanceColHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  glanceColLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  glanceColText: {
    fontSize: 12.5,
    lineHeight: 17.5,
  },
  habitBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: RADII.md,
  },
  habitText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  sectionCoachBar: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sectionCoachLeft: {
    flex: 1,
    gap: 3,
  },
  sectionCoachTitle: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.15,
  },
  sectionCoachStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  sectionCoachStatText: {
    fontSize: 12,
    fontWeight: '600',
    marginRight: 4,
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
  },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
    overflow: 'hidden',
  },
  handle: {
    width: 38,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sheetHeading: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetScroll: {
    paddingBottom: 22,
  },
});
