import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import {
  Camera,
  Check,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Mic,
  Plus,
  X,
} from 'lucide-react-native';

import { useRouter } from 'expo-router';
import { api, ApiError, StudyDeck } from '@/api/client';
import { SpringButton } from '@/components/ui/SpringButton';
import { VekoCompanion } from '@/components/veko/VekoCompanion';
import { useAuth } from '@/context/AuthContext';
import { scheduleUnstudiedDeckReminder } from '@/services/notifications';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPRING_CONFIG } from '@/theme/tokens';
import { optimizePhotoForUpload } from '@/utils/imageResize';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface PickedFile {
  uri: string;
  name: string;
  mimeType: string;
}

const EXTRACTION_STAGES = [
  { label: 'Uploading material', threshold: 25 },
  { label: 'Reading pages & diagrams', threshold: 52 },
  { label: 'Spotting key concepts & exam traps', threshold: 78 },
  { label: 'Building your voice study deck', threshold: 96 },
];

const STUDY_TIPS = [
  'Saying concepts out loud boosts retention 3× over silent reading.',
  'Veko is organizing your notes into bite-sized teachable beats.',
  'You can interrupt Veko anytime mid-sentence during voice sessions.',
];

function AppleAttachmentRow({
  title,
  subtitle,
  icon,
  tint,
  onPress,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  tint: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const scale = useSharedValue(1);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={() => {
        scale.value = withSpring(0.985, SPRING_CONFIG);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, SPRING_CONFIG);
      }}
      style={[styles.insetRow, anim]}
    >
      <View style={[styles.iosBadge, { backgroundColor: tint }]}>{icon}</View>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: colors.ink }]}>{title}</Text>
        <Text style={[styles.rowSub, { color: colors.inkSecondary }]}>{subtitle}</Text>
      </View>
      <ChevronRight size={17} color={colors.inkTertiary} strokeWidth={2} />
    </AnimatedPressable>
  );
}

interface UploadSheetProps {
  visible: boolean;
  onClose: () => void;
  onUploaded: (deck: StudyDeck) => void;
  initialFile?: PickedFile | null;
  firstSessionFlow?: boolean;
  onStartFirstSession?: (deck: StudyDeck) => void;
}

export function UploadSheet({
  visible,
  onClose,
  onUploaded,
  initialFile = null,
  firstSessionFlow = false,
  onStartFirstSession,
}: UploadSheetProps) {
  const router = useRouter();
  const { colors } = useTheme();
  const { token, user } = useAuth();

  const [photos, setPhotos] = useState<PickedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [readyDeck, setReadyDeck] = useState<StudyDeck | null>(null);
  const [uploadLabel, setUploadLabel] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [tipIdx, setTipIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const barAnim = useSharedValue(0);

  useEffect(() => {
    barAnim.value = withTiming(progressPct, { duration: 240 });
  }, [progressPct, barAnim]);

  const barStyle = useAnimatedStyle(() => ({
    width: `${Math.max(4, Math.min(100, barAnim.value))}%`,
  }));

  // Reset state when sheet closes
  useEffect(() => {
    if (!visible) {
      setPhotos([]);
      setError(null);
      setProgressPct(0);
      setUploading(false);
      setReadyDeck(null);
    }
  }, [visible]);

  // Support launching sheet directly into PDF extraction from Home "Import PDF"
  useEffect(() => {
    if (visible && initialFile && !uploading) {
      runUpload([initialFile], initialFile.name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialFile]);

  // Smooth live progress ticker while Gemini extracts (so the bar never feels stuck)
  useEffect(() => {
    if (!uploading) return;
    const progressTimer = setInterval(() => {
      setProgressPct((prev) => {
        if (prev < 32) return prev + 2;
        if (prev < 65) return prev + 3;
        if (prev < 86) return prev + 1.5;
        if (prev < 95) return prev + 0.5;
        return prev;
      });
    }, 320);

    const tipTimer = setInterval(() => {
      setTipIdx((i) => (i + 1) % STUDY_TIPS.length);
    }, 3200);

    return () => {
      clearInterval(progressTimer);
      clearInterval(tipTimer);
    };
  }, [uploading]);

  // Subtle haptic tick when crossing major stages
  const activeStageIdx = EXTRACTION_STAGES.findIndex((s) => progressPct < s.threshold);
  useEffect(() => {
    if (uploading && activeStageIdx > 0) {
      Haptics.selectionAsync().catch(() => {});
    }
  }, [activeStageIdx, uploading]);

  const runUpload = async (files: PickedFile[], label: string) => {
    if (!token) {
      setError('Not signed in yet. Try again in a moment.');
      return;
    }
    setError(null);
    setUploadLabel(label);
    setProgressPct(8);
    setUploading(true);

    try {
      const onNetProgress = (netPct: number) => {
        // Map real byte upload (0..100%) to 8..35% of overall bar
        const mapped = 8 + Math.round((netPct / 100) * 27);
        setProgressPct((prev) => Math.max(prev, mapped));
      };

      const deck =
        files.length === 1
          ? await api.uploadMaterial(token, files[0], onNetProgress)
          : await api.uploadImages(token, files, onNetProgress);

      setProgressPct(100);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // Schedule a gentle 4-hour nudge in case the student doesn't start a session on this deck
      scheduleUnstudiedDeckReminder({
        deckId: deck.deck_id,
        title: deck.title,
        vibe: user?.default_vibe || 'chill',
        authToken: token,
      }).catch(() => {});
      setTimeout(() => {
        setUploading(false);
        setPhotos([]);
        if (firstSessionFlow && onStartFirstSession) {
          setReadyDeck(deck);
        } else {
          onUploaded(deck);
        }
      }, 360);
    } catch (err) {
      setUploading(false);
      setProgressPct(0);
      if (err instanceof ApiError && err.status === 402) {
        onClose();
        router.push({ pathname: '/paywall', params: { source: 'upload' } });
        return;
      }
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    }
  };

  const pickPdf = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setError(null);
    const result = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    await runUpload(
      [
        {
          uri: asset.uri,
          name: asset.name || 'lecture.pdf',
          mimeType: asset.mimeType || 'application/pdf',
        },
      ],
      asset.name || 'lecture.pdf'
    );
  };

  const snapPhoto = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setError('Camera permission is needed to snap slide photos.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.65,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    const optimized = await optimizePhotoForUpload({
      uri: asset.uri,
      name: asset.fileName || `note_page_${Date.now()}.jpg`,
      mimeType: asset.mimeType || 'image/jpeg',
      width: asset.width,
      height: asset.height,
    });
    setPhotos((prev) => [...prev, optimized]);
  };

  const pickPhotos = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError('Photo library permission is needed to pick slide images.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 15,
      quality: 0.72,
    });
    if (result.canceled || !result.assets?.length) return;
    const added = await Promise.all(
      result.assets.map((asset, idx) =>
        optimizePhotoForUpload({
          uri: asset.uri,
          name: asset.fileName || `note_page_${Date.now()}_${idx + 1}.jpg`,
          mimeType: asset.mimeType || 'image/jpeg',
          width: asset.width,
          height: asset.height,
        })
      )
    );
    setPhotos((prev) => [...prev, ...added].slice(0, 15));
  };

  const removePhoto = (idx: number) => {
    Haptics.selectionAsync().catch(() => {});
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!uploading) onClose();
      }}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!uploading) onClose();
          }}
        />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor:
                colors.mode === 'dark' ? 'rgba(28, 28, 30, 0.92)' : 'rgba(242, 242, 247, 0.95)',
              borderColor:
                colors.mode === 'dark' ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.9)',
            },
          ]}
        >
          <BlurView intensity={95} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
          <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />

          {readyDeck ? (
            /* Post-upload explicit "Start your first session" card (never auto-launches call) */
            <Animated.View entering={FadeIn.duration(220)} style={styles.readyCardWrap}>
              <VekoCompanion mood={user?.default_vibe || 'happy'} size={86} speaking />

              <Text maxFontSizeMultiplier={1.35} style={[styles.readyTitle, { color: colors.ink }]}>
                Your notes are ready!
              </Text>
              <Text
                maxFontSizeMultiplier={1.4}
                style={[styles.readyDeckName, { color: colors.ink }]}
                numberOfLines={2}
              >
                {readyDeck.title}
              </Text>
              <Text maxFontSizeMultiplier={1.4} style={[styles.readyDeckMeta, { color: colors.inkSecondary }]}>
                {readyDeck.source_pages} {readyDeck.source_pages === 1 ? 'page' : 'pages'} ·{' '}
                {readyDeck.sections?.length || 1}{' '}
                {(readyDeck.sections?.length || 1) === 1 ? 'chapter' : 'chapters'} prepared
              </Text>

              <View style={styles.readyActions}>
                <SpringButton
                  label="Start your first session"
                  onPress={() => onStartFirstSession?.(readyDeck)}
                  icon={<Mic size={18} color={colors.bg} strokeWidth={2.2} />}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onUploaded(readyDeck)}
                  style={[styles.readySecondaryBtn, { backgroundColor: colors.surfaceSubtle }]}
                >
                  <Text maxFontSizeMultiplier={1.4} style={[styles.readySecondaryText, { color: colors.ink }]}>
                    View deck overview instead
                  </Text>
                </Pressable>
              </View>
            </Animated.View>
          ) : uploading ? (
            /* Live Interactive Extraction Progress */
            <Animated.View entering={FadeIn.duration(220)} style={styles.loadingWrap}>
              <VekoCompanion mood="thinking" size={108} speaking variant="mascot3d" />

              <View style={[styles.fileBadge, { backgroundColor: colors.surfaceSubtle }]}>
                <FileText size={13} color={colors.accent} strokeWidth={2.1} />
                <Text style={[styles.fileBadgeText, { color: colors.ink }]} numberOfLines={1}>
                  {uploadLabel}
                </Text>
              </View>

              <View style={styles.pctHeader}>
                <Text style={[styles.loadingTitle, { color: colors.ink }]}>
                  {progressPct >= 100 ? 'Study deck ready!' : 'Analyzing your notes'}
                </Text>
                <Text style={[styles.pctNum, { color: colors.accent }]}>
                  {Math.round(progressPct)}%
                </Text>
              </View>

              {/* Smooth Animated Emerald Progress Bar */}
              <View style={[styles.barTrack, { backgroundColor: colors.surfaceSubtle }]}>
                <Animated.View
                  style={[styles.barFill, { backgroundColor: colors.accent }, barStyle]}
                />
              </View>

              {/* Live Ticking Checklist */}
              <View style={styles.checkList}>
                {EXTRACTION_STAGES.map((stage, idx) => {
                  const done = progressPct >= stage.threshold;
                  const active =
                    !done && (idx === 0 || progressPct >= EXTRACTION_STAGES[idx - 1].threshold);
                  return (
                    <View key={stage.label} style={styles.checkRow}>
                      <View
                        style={[
                          styles.checkBadge,
                          {
                            backgroundColor: done ? colors.accent : colors.surfaceSubtle,
                            borderColor: done || active ? colors.accent : colors.borderStrong,
                          },
                        ]}
                      >
                        {done ? (
                          <Check size={12} color={colors.accentInk} strokeWidth={2.8} />
                        ) : active ? (
                          <ActivityIndicator size={11} color={colors.accent} />
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.checkLabel,
                          {
                            color: done || active ? colors.ink : colors.inkTertiary,
                            fontWeight: active ? '600' : '400',
                          },
                        ]}
                      >
                        {stage.label}
                      </Text>
                    </View>
                  );
                })}
              </View>

              <Animated.Text
                key={tipIdx}
                entering={FadeIn.duration(280)}
                style={[styles.tipText, { color: colors.inkTertiary }]}
              >
                {STUDY_TIPS[tipIdx]}
              </Animated.Text>
            </Animated.View>
          ) : photos.length > 0 ? (
            /* Multi-Photo Staging Tray (for snapping multiple pages of notes!) */
            <Animated.View entering={FadeIn.duration(200)}>
              <View style={styles.header}>
                <View style={styles.headerSpacer} />
                <Text style={[styles.title, { color: colors.ink }]}>
                  {photos.length} {photos.length === 1 ? 'Note Page' : 'Note Pages'}
                </Text>
                <Pressable
                  onPress={() => setPhotos([])}
                  hitSlop={12}
                  style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
                >
                  <X size={15} color={colors.inkSecondary} strokeWidth={2.4} />
                </Pressable>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.thumbStrip}
              >
                {photos.map((p, idx) => (
                  <View key={`${p.uri}-${idx}`} style={styles.thumbCard}>
                    <Image source={{ uri: p.uri }} style={styles.thumbImg} />
                    <View style={styles.thumbPageBadge}>
                      <Text style={styles.thumbPageText}>p.{idx + 1}</Text>
                    </View>
                    <Pressable
                      onPress={() => removePhoto(idx)}
                      style={styles.thumbRemove}
                      hitSlop={8}
                    >
                      <X size={12} color="#FFFFFF" strokeWidth={2.6} />
                    </Pressable>
                  </View>
                ))}

                {photos.length < 15 ? (
                  <Pressable
                    onPress={snapPhoto}
                    style={[
                      styles.addMoreTile,
                      { backgroundColor: colors.surface, borderColor: colors.borderStrong },
                    ]}
                  >
                    <Plus size={22} color={colors.accent} strokeWidth={2.2} />
                    <Text style={[styles.addMoreText, { color: colors.inkSecondary }]}>
                      Add Page
                    </Text>
                  </Pressable>
                ) : null}
              </ScrollView>

              <View style={styles.trayActions}>
                <SpringButton
                  label={`Build Study Deck (${photos.length} ${photos.length === 1 ? 'page' : 'pages'})`}
                  onPress={() =>
                    runUpload(
                      photos,
                      photos.length === 1 ? photos[0].name : `${photos.length} note pages`
                    )
                  }
                />
                <View style={styles.secondaryTrayRow}>
                  <Pressable
                    onPress={snapPhoto}
                    style={[styles.miniPill, { backgroundColor: colors.surface }]}
                  >
                    <Camera size={14} color={colors.accent} strokeWidth={2.1} />
                    <Text style={[styles.miniPillText, { color: colors.ink }]}>Snap Another</Text>
                  </Pressable>
                  <Pressable
                    onPress={pickPhotos}
                    style={[styles.miniPill, { backgroundColor: colors.surface }]}
                  >
                    <ImageIcon size={14} color={colors.accent} strokeWidth={2.1} />
                    <Text style={[styles.miniPillText, { color: colors.ink }]}>From Library</Text>
                  </Pressable>
                </View>
              </View>

              {error ? <Text style={[styles.err, { color: colors.danger }]}>{error}</Text> : null}
            </Animated.View>
          ) : (
            /* Apple Notes Inset Grouped Attachment Sheet */
            <>
              <View style={styles.header}>
                <View style={styles.headerSpacer} />
                <Text style={[styles.title, { color: colors.ink }]}>Add Material</Text>
                <Pressable
                  onPress={onClose}
                  hitSlop={12}
                  style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
                >
                  <X size={15} color={colors.inkSecondary} strokeWidth={2.4} />
                </Pressable>
              </View>

              <View
                style={[
                  styles.insetGroup,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <AppleAttachmentRow
                  title="Choose PDF"
                  subtitle="Lecture slides, chapters & guides"
                  tint="#0FA974"
                  icon={<FileText size={17} color="#FFFFFF" strokeWidth={2.1} />}
                  onPress={pickPdf}
                />
                <View style={[styles.insetDivider, { backgroundColor: colors.border }]} />
                <AppleAttachmentRow
                  title="Take Photos"
                  subtitle="Snap one or multiple pages of notes"
                  tint="#007AFF"
                  icon={<Camera size={17} color="#FFFFFF" strokeWidth={2.1} />}
                  onPress={snapPhoto}
                />
                <View style={[styles.insetDivider, { backgroundColor: colors.border }]} />
                <AppleAttachmentRow
                  title="Photo Library"
                  subtitle="Select multiple slides or note photos"
                  tint="#AF52DE"
                  icon={<ImageIcon size={17} color="#FFFFFF" strokeWidth={2.1} />}
                  onPress={pickPhotos}
                />
              </View>

              {error ? <Text style={[styles.err, { color: colors.danger }]}>{error}</Text> : null}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.52)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 34,
    overflow: 'hidden',
  },
  handle: {
    width: 36,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
    paddingHorizontal: 2,
  },
  headerSpacer: {
    width: 30,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insetGroup: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  insetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 14,
    gap: 14,
  },
  iosBadge: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.25,
  },
  rowSub: {
    fontSize: 12.5,
    marginTop: 1,
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 63,
  },
  err: {
    marginTop: 14,
    fontSize: 13.5,
    textAlign: 'center',
  },

  // Multi-photo tray
  thumbStrip: {
    gap: 10,
    paddingBottom: 18,
    paddingHorizontal: 2,
  },
  thumbCard: {
    width: 84,
    height: 112,
    borderRadius: 14,
    overflow: 'hidden',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  thumbPageBadge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  thumbPageText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  thumbRemove: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addMoreTile: {
    width: 84,
    height: 112,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addMoreText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  trayActions: {
    gap: 10,
  },
  secondaryTrayRow: {
    flexDirection: 'row',
    gap: 10,
  },
  miniPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 44,
    borderRadius: RADII.pill,
  },
  miniPillText: {
    fontSize: 13.5,
    fontWeight: '600',
  },

  // Interactive Extraction Progress
  loadingWrap: {
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  readyCardWrap: {
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 6,
    gap: 8,
  },
  readyTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 6,
    textAlign: 'center',
  },
  readyDeckName: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  readyDeckMeta: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 12,
  },
  readyActions: {
    width: '100%',
    gap: 10,
    marginTop: 4,
  },
  readySecondaryBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  readySecondaryText: {
    fontSize: 15,
    fontWeight: '600',
  },
  fileBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    maxWidth: '85%',
    marginTop: 4,
    marginBottom: 14,
  },
  fileBadgeText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  pctHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  loadingTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  pctNum: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  barTrack: {
    width: '100%',
    height: 8,
    borderRadius: RADII.pill,
    overflow: 'hidden',
    marginBottom: 18,
  },
  barFill: {
    height: '100%',
    borderRadius: RADII.pill,
  },
  checkList: {
    width: '100%',
    gap: 12,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  checkBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkLabel: {
    fontSize: 14,
    letterSpacing: -0.15,
  },
  tipText: {
    fontSize: 12.5,
    textAlign: 'center',
    marginTop: 18,
    lineHeight: 18,
    paddingHorizontal: 10,
  },
});
