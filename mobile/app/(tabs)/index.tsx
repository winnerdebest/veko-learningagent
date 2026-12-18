import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOutUp,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import {
  Camera,
  ChevronRight,
  Coffee,
  FileText,
  Flame,
  Mic,
  Search,
  X,
  Zap,
} from 'lucide-react-native';

import { api, DeckProgress, DeckSummary, StudyDeck, TutorVibe } from '@/api/client';
import { RenameDeckModal } from '@/components/library/RenameDeckModal';
import { UploadSheet } from '@/components/library/UploadSheet';
import { MiniWaveform } from '@/components/onboarding/MiniWaveform';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { useAuth } from '@/context/AuthContext';
import { useSubscription } from '@/context/SubscriptionContext';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPRING_CONFIG } from '@/theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const SPRING_LAYOUT = LinearTransition.springify().damping(20).stiffness(220);

const VIBES: { id: TutorVibe; label: string; icon: typeof Coffee; quotes: string[] }[] = [
  {
    id: 'chill',
    label: 'Chill',
    icon: Coffee,
    quotes: [
      '“Drop a lecture and we’ll walk through it.”',
      '“No rush. We can start right from page 1.”',
      '“Let’s turn those slides into easy points.”',
    ],
  },
  {
    id: 'savage',
    label: 'Savage',
    icon: Flame,
    quotes: [
      '“Drop the slides. Let’s see what you actually know.”',
      '“Staring at a blank desk won’t pass this exam.”',
      '“Upload your notes. I’m not letting you fail.”',
    ],
  },
  {
    id: 'brainrot',
    label: 'Brainrot',
    icon: Zap,
    quotes: [
      '“Drop the PDF before you’re lowkey cooked.”',
      '“Let’s lock in and farm exam aura right now.”',
      '“Slide the notes over. No cap, we got this.”',
    ],
  },
];

function ActionPill({
  label,
  icon,
  primary,
  onPress,
}: {
  label: string;
  icon: React.ReactNode;
  primary?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const scale = useSharedValue(1);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      onPressIn={() => {
        scale.value = withSpring(0.96, SPRING_CONFIG);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, SPRING_CONFIG);
      }}
      style={[
        styles.pillBtn,
        {
          backgroundColor: primary ? colors.ink : colors.surface,
          borderColor: primary ? 'transparent' : colors.borderStrong,
          borderWidth: primary ? 0 : StyleSheet.hairlineWidth,
        },
        anim,
      ]}
    >
      {icon}
      <Text
        style={[
          styles.pillBtnText,
          { color: primary ? colors.bg : colors.ink },
        ]}
      >
        {label}
      </Text>
    </AnimatedPressable>
  );
}

function DeckRowItem({
  deck,
  pct,
  onPress,
  onLongPress,
}: {
  deck: DeckSummary;
  pct: number;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { colors } = useTheme();
  const scale = useSharedValue(1);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => {
        scale.value = withSpring(0.98, SPRING_CONFIG);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, SPRING_CONFIG);
      }}
      style={[styles.insetRow, anim]}
    >
      <ProgressRing progress={pct} size={38} strokeWidth={3.5} showLabel={pct > 0} />
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
          {deck.title}
        </Text>
        <Text style={[styles.rowSub, { color: colors.inkSecondary }]}>
          {deck.source_pages} {deck.source_pages === 1 ? 'page' : 'pages'} · {deck.section_count}{' '}
          sections
        </Text>
      </View>
      <ChevronRight size={17} color={colors.inkTertiary} strokeWidth={2} />
    </AnimatedPressable>
  );
}

export default function LibraryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ openUpload?: string }>();
  const { colors } = useTheme();
  const { token, user, saveOnboarding } = useAuth();
  const { entitlement, publicConfig, refreshEntitlement } = useSubscription();

  const [decks, setDecks] = useState<DeckSummary[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, DeckProgress>>({});
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [firstUploadFlow, setFirstUploadFlow] = useState(false);
  const [renamingDeck, setRenamingDeck] = useState<DeckSummary | null>(null);
  const [pendingPdf, setPendingPdf] = useState<{ uri: string; name: string; mimeType: string } | null>(null);
  const [showVibeBar, setShowVibeBar] = useState(false);
  const [quoteIdx, setQuoteIdx] = useState(0);
  const handledOpenUploadRef = useRef(false);

  // Open UploadSheet automatically when arriving from onboarding "Upload your first notes" CTA
  useEffect(() => {
    if (params.openUpload === '1' && !handledOpenUploadRef.current) {
      handledOpenUploadRef.current = true;
      setFirstUploadFlow(true);
      setSheetOpen(true);
    }
  }, [params.openUpload]);

  const upNextScale = useSharedValue(1);
  const upNextAnim = useAnimatedStyle(() => ({
    transform: [{ scale: upNextScale.value }],
  }));

  const activeVibe: TutorVibe = user?.default_vibe || 'chill';
  const activeVibeObj = VIBES.find((v) => v.id === activeVibe) || VIBES[0];

  useEffect(() => {
    const t = setInterval(() => {
      setQuoteIdx((i) => (i + 1) % activeVibeObj.quotes.length);
    }, 3800);
    return () => clearInterval(t);
  }, [activeVibeObj.quotes.length]);

  const loadDecks = useCallback(async () => {
    if (!token) return;
    try {
      const list = await api.listDecks(token);
      setDecks(list);
      // Backend embeds completion_pct directly in GET /api/decks (eliminates N+1 requests).
      // Only fall back to per-deck progress fetches if talking to an older backend.
      const hasEmbedded = list.every((d) => typeof d.completion_pct === 'number');
      if (hasEmbedded) {
        const nextMap: Record<string, DeckProgress> = {};
        for (const d of list) {
          nextMap[d.deck_id] = {
            deck_id: d.deck_id,
            current_section: d.current_section || 0,
            total_sections: d.section_count || 0,
            completion_pct: d.completion_pct || 0,
            sections: [],
            updated_at: d.created_at,
          };
        }
        setProgressMap(nextMap);
        return;
      }
      const entries = await Promise.all(
        list.slice(0, 10).map(async (d) => {
          try {
            const p = await api.getDeckProgress(token, d.deck_id);
            return [d.deck_id, p] as const;
          } catch {
            return null;
          }
        })
      );
      const nextMap: Record<string, DeckProgress> = {};
      for (const e of entries) {
        if (e) nextMap[e[0]] = e[1];
      }
      setProgressMap(nextMap);
    } catch {
      // handled gracefully
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      loadDecks();
      refreshEntitlement();
    }, [loadDecks, refreshEntitlement])
  );

  const freeMinutesLeft = Math.max(
    0,
    Math.ceil(
      (entitlement?.remaining_seconds ?? publicConfig?.free_daily_voice_seconds ?? 300) / 60
    )
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadDecks();
    setRefreshing(false);
  };

  const handleUploaded = (deck: StudyDeck) => {
    setSheetOpen(false);
    setPendingPdf(null);
    loadDecks();
    router.push({ pathname: '/deck/[id]', params: { id: deck.deck_id } });
  };

  const handleQuickPdf = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setPendingPdf({
      uri: asset.uri,
      name: asset.name || 'lecture.pdf',
      mimeType: asset.mimeType || 'application/pdf',
    });
    setSheetOpen(true);
  };

  const handleSwitchVibe = async (next: TutorVibe) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setQuoteIdx(0);
    setShowVibeBar(false);
    try {
      await saveOnboarding({ default_vibe: next });
    } catch {
      // ignore
    }
  };

  const confirmDelete = (deck: DeckSummary) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    Alert.alert('Delete Lecture?', `Remove "${deck.title}" and its saved progress?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (!token) return;
          try {
            await api.deleteDeck(token, deck.deck_id);
            setDecks((prev) => prev.filter((d) => d.deck_id !== deck.deck_id));
          } catch {
            // ignore
          }
        },
      },
    ]);
  };

  const openDeckActions = (deck: DeckSummary) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    Alert.alert(deck.title, 'Choose an action for this study deck.', [
      {
        text: 'Rename',
        onPress: () => setRenamingDeck(deck),
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => confirmDelete(deck),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleRenameDeck = async (newTitle: string) => {
    if (!token || !renamingDeck) return;
    const updated = await api.renameDeck(token, renamingDeck.deck_id, newTitle);
    setDecks((prev) =>
      prev.map((d) => (d.deck_id === updated.deck_id ? { ...d, title: updated.title } : d))
    );
  };

  const filteredDecks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return decks;
    return decks.filter(
      (d) =>
        d.title.toLowerCase().includes(q) || d.filename.toLowerCase().includes(q)
    );
  }, [decks, query]);

  const latestDeck = !query.trim() ? decks[0] || null : null;
  const latestPct = latestDeck ? progressMap[latestDeck.deck_id]?.completion_pct || 0 : 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          decks.length === 0 ? styles.emptyScroll : null,
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
        }
      >
        {/* Native iOS Large-Title Header */}
        <Animated.View entering={FadeIn.duration(240)} style={styles.header}>
          <View style={styles.titleCluster}>
            <Text style={[styles.largeTitle, { color: colors.ink }]}>Library</Text>
            {entitlement?.entitled ? (
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  router.push('/(tabs)/profile');
                }}
                accessibilityRole="button"
                accessibilityLabel="Veko Pro active. View membership"
                style={[styles.proPill, { backgroundColor: colors.accentSoft }]}
              >
                <Text style={[styles.proPillText, { color: colors.accent }]}>PRO</Text>
              </Pressable>
            ) : entitlement ? (
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  router.push({
                    pathname: '/paywall',
                    params: { source: 'settings', vibe: activeVibe },
                  });
                }}
                accessibilityRole="button"
                accessibilityLabel={`${freeMinutesLeft} minutes of free voice left this week. Tap to upgrade to Veko Pro`}
                style={[styles.freePill, { backgroundColor: colors.surfaceSubtle }]}
              >
                <Text style={[styles.freePillText, { color: colors.inkSecondary }]}>
                  {freeMinutesLeft > 0 ? `${freeMinutesLeft}m free` : 'Upgrade'}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setShowVibeBar((v) => !v);
            }}
            style={[
              styles.vibeChip,
              {
                backgroundColor: colors.surface,
                borderColor: showVibeBar ? colors.accent : colors.border,
              },
            ]}
          >
            <View style={styles.miniCompanionSlot}>
              <VekoCompanion mood={activeVibe as VekoMood} size={22} speaking={false} />
            </View>
            <Text style={[styles.vibeChipText, { color: colors.ink }]}>
              {activeVibeObj.label}
            </Text>
          </Pressable>
        </Animated.View>

        {/* Native iOS Search Bar */}
        <View style={[styles.searchBar, { backgroundColor: colors.surfaceSubtle }]}>
          <Search size={16} color={colors.inkTertiary} strokeWidth={2} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search lectures & topics"
            placeholderTextColor={colors.inkTertiary}
            returnKeyType="search"
            style={[styles.searchInput, { color: colors.ink }]}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} hitSlop={10}>
              <X size={16} color={colors.inkTertiary} strokeWidth={2.2} />
            </Pressable>
          ) : null}
        </View>

        {/* Inline iOS Segmented Vibe Switcher */}
        {showVibeBar ? (
          <Animated.View
            entering={FadeInDown.duration(180)}
            exiting={FadeOutUp.duration(140)}
            layout={SPRING_LAYOUT}
            style={[
              styles.segmentedBar,
              { backgroundColor: colors.surfaceSubtle },
            ]}
          >
            {VIBES.map((item) => {
              const Icon = item.icon;
              const selected = activeVibe === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => handleSwitchVibe(item.id)}
                  style={[
                    styles.segmentItem,
                    selected ? { backgroundColor: colors.surface } : null,
                  ]}
                >
                  <Icon
                    size={14}
                    color={selected ? colors.accent : colors.inkSecondary}
                    strokeWidth={2}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: selected ? colors.ink : colors.inkSecondary,
                        fontWeight: selected ? '600' : '500',
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </Animated.View>
        ) : null}

        {/* Main Content */}
        {decks.length === 0 ? (
          /* Open-Canvas Hero — ZERO card box trapping Veko! */
          <Animated.View
            entering={FadeInDown.delay(60).duration(300)}
            layout={SPRING_LAYOUT}
            style={styles.openCanvasHero}
          >
            <VekoCompanion mood={activeVibe as VekoMood} size={138} speaking variant="mascot3d" />

            <Text style={[styles.openTitle, { color: colors.ink }]}>
              Ready when you are, {user?.name || 'friend'}.
            </Text>

            <Animated.View
              key={`${activeVibe}-${quoteIdx}`}
              entering={FadeIn.duration(260)}
              style={styles.openQuoteRow}
            >
              <MiniWaveform active color={colors.accent} />
              <Text style={[styles.openQuoteText, { color: colors.inkSecondary }]}>
                {activeVibeObj.quotes[quoteIdx % activeVibeObj.quotes.length]}
              </Text>
            </Animated.View>

            <View style={styles.pillRow}>
              <ActionPill
                primary
                label="Import PDF"
                icon={<FileText size={16} color={colors.bg} strokeWidth={2.1} />}
                onPress={handleQuickPdf}
              />
              <ActionPill
                label="Snap Slide"
                icon={<Camera size={16} color={colors.ink} strokeWidth={2} />}
                onPress={() => setSheetOpen(true)}
              />
            </View>
          </Animated.View>
        ) : (
          <>
            {/* Apple Books–style Up Next Card */}
            {latestDeck ? (
              <Animated.View
                entering={FadeInDown.delay(60).duration(280)}
                layout={SPRING_LAYOUT}
                style={styles.upNextWrap}
              >
                <Text style={[styles.sectionHeader, { color: colors.inkTertiary }]}>UP NEXT</Text>
                <AnimatedPressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    router.push({ pathname: '/deck/[id]', params: { id: latestDeck.deck_id } });
                  }}
                  onLongPress={() => openDeckActions(latestDeck)}
                  onPressIn={() => {
                    upNextScale.value = withSpring(0.975, SPRING_CONFIG);
                  }}
                  onPressOut={() => {
                    upNextScale.value = withSpring(1, SPRING_CONFIG);
                  }}
                  style={upNextAnim}
                >
                  <View
                    style={[
                      styles.notebookCard,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <View style={[styles.notebookSpine, { backgroundColor: colors.accent }]} />
                    <View style={styles.notebookBody}>
                      <View style={styles.notebookTop}>
                        <View style={styles.flex}>
                          <Text
                            style={[styles.notebookTitle, { color: colors.ink }]}
                            numberOfLines={2}
                          >
                            {latestDeck.title}
                          </Text>
                          <Text style={[styles.notebookMeta, { color: colors.inkSecondary }]}>
                            {latestDeck.source_pages}{' '}
                            {latestDeck.source_pages === 1 ? 'page' : 'pages'} ·{' '}
                            {latestDeck.section_count} sections
                          </Text>
                        </View>
                        <ProgressRing progress={latestPct} size={52} strokeWidth={4.5} />
                      </View>

                      <View style={styles.notebookFooter}>
                        <View style={[styles.studyTag, { backgroundColor: colors.accent }]}>
                          <Mic size={13} color={colors.accentInk} strokeWidth={2.3} />
                          <Text style={[styles.studyTagText, { color: colors.accentInk }]}>
                            Study Now
                          </Text>
                        </View>
                        <Text style={[styles.vibeFootnote, { color: colors.inkTertiary }]}>
                          {activeVibeObj.label} mode
                        </Text>
                      </View>
                    </View>
                  </View>
                </AnimatedPressable>
              </Animated.View>
            ) : null}

            {/* Apple Notes–Style Inset Grouped Deck List */}
            <Animated.View entering={FadeInDown.delay(120).duration(280)} layout={SPRING_LAYOUT}>
              <View style={styles.listHeaderRow}>
                <Text
                  style={[
                    styles.sectionHeader,
                    { color: colors.inkTertiary, marginTop: 0, marginBottom: 0 },
                  ]}
                >
                  {query.trim() ? 'SEARCH RESULTS' : 'ALL LECTURES'}
                </Text>
                <Text style={[styles.listCount, { color: colors.inkTertiary }]}>
                  {filteredDecks.length}
                </Text>
              </View>

              {filteredDecks.length === 0 ? (
                <Text style={[styles.noMatch, { color: colors.inkSecondary }]}>
                  No lectures matching “{query}”.
                </Text>
              ) : (
                <GroupedCard padded={false} style={styles.groupedList}>
                  {filteredDecks.map((deck, idx) => {
                    const pct = progressMap[deck.deck_id]?.completion_pct || 0;
                    return (
                      <Animated.View key={deck.deck_id} layout={SPRING_LAYOUT}>
                        <DeckRowItem
                          deck={deck}
                          pct={pct}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            router.push({ pathname: '/deck/[id]', params: { id: deck.deck_id } });
                          }}
                          onLongPress={() => openDeckActions(deck)}
                        />
                        {idx < filteredDecks.length - 1 ? (
                          <View style={[styles.insetDivider, { backgroundColor: colors.border }]} />
                        ) : null}
                      </Animated.View>
                    );
                  })}
                </GroupedCard>
              )}

              <Text style={[styles.listFootnote, { color: colors.inkTertiary }]}>
                Long-press any lecture to rename or delete it.
              </Text>
            </Animated.View>
          </>
        )}
      </ScrollView>

      <RenameDeckModal
        visible={Boolean(renamingDeck)}
        initialTitle={renamingDeck?.title || ''}
        onClose={() => setRenamingDeck(null)}
        onSave={handleRenameDeck}
      />

      <UploadSheet
        visible={sheetOpen}
        initialFile={pendingPdf}
        firstSessionFlow={firstUploadFlow}
        onClose={() => {
          setSheetOpen(false);
          setFirstUploadFlow(false);
          setPendingPdf(null);
        }}
        onUploaded={(deck) => {
          setFirstUploadFlow(false);
          handleUploaded(deck);
        }}
        onStartFirstSession={(deck) => {
          setSheetOpen(false);
          setFirstUploadFlow(false);
          setPendingPdf(null);
          loadDecks();
          router.push({
            pathname: '/session/[id]',
            params: {
              id: deck.deck_id,
              vibe: activeVibe,
              title: deck.title,
            },
          });
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 130,
  },
  emptyScroll: {
    flexGrow: 1,
  },

  // Native iOS Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  titleCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  largeTitle: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.9,
  },
  proPill: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: RADII.pill,
  },
  proPillText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  freePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  freePillText: {
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  vibeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 8,
    paddingRight: 13,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  miniCompanionSlot: {
    width: 28,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  vibeChipText: {
    fontSize: 13,
    fontWeight: '600',
  },

  // Native iOS Search Bar
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
    borderRadius: 12,
    paddingHorizontal: 12,
    gap: 8,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },

  // Segmented Vibe Bar
  segmentedBar: {
    flexDirection: 'row',
    padding: 3.5,
    borderRadius: 12,
    marginBottom: 18,
    gap: 3,
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 9.5,
  },
  segmentText: {
    fontSize: 13,
  },

  // Open-Canvas Hero (zero box!)
  openCanvasHero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    paddingHorizontal: 12,
  },
  openTitle: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.6,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 10,
  },
  openSub: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 21,
  },
  openQuoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 28,
    paddingHorizontal: 8,
  },
  openQuoteText: {
    fontSize: 14,
    fontWeight: '500',
    flexShrink: 1,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 11,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    paddingHorizontal: 20,
    borderRadius: RADII.pill,
    gap: 8,
  },
  pillBtnText: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },

  // Apple Books–style Up Next Notebook Card
  upNextWrap: {
    marginTop: 6,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    marginBottom: 9,
    marginLeft: 4,
  },
  notebookCard: {
    flexDirection: 'row',
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  notebookSpine: {
    width: 6,
  },
  notebookBody: {
    flex: 1,
    padding: 17,
    gap: 14,
  },
  notebookTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  notebookTitle: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.4,
    lineHeight: 24,
    marginBottom: 4,
  },
  notebookMeta: {
    fontSize: 13,
  },
  notebookFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  studyTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  studyTagText: {
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: -0.15,
  },
  vibeFootnote: {
    fontSize: 12.5,
    fontWeight: '500',
  },

  // Apple Notes–style Inset Grouped List
  listHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
    marginBottom: 9,
    paddingHorizontal: 4,
  },
  listCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  groupedList: {
    borderRadius: 20,
  },
  insetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 13,
    gap: 13,
  },
  rowTitle: {
    fontSize: 15.5,
    fontWeight: '600',
    letterSpacing: -0.25,
    marginBottom: 2,
  },
  rowSub: {
    fontSize: 12.5,
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 66,
  },
  noMatch: {
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 24,
  },
  listFootnote: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 10,
  },
});
