import React, { useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { BlurView } from 'expo-blur';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  BookOpen,
  ChevronRight,
  Coffee,
  Flame,
  LogOut,
  Moon,
  RotateCcw,
  ShieldCheck,
  Target,
  X,
  Zap,
} from 'lucide-react-native';

import { api, TutorVibe } from '@/api/client';
import { MiniWaveform } from '@/components/onboarding/MiniWaveform';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { SpringButton } from '@/components/ui/SpringButton';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

const VIBES: {
  id: TutorVibe;
  label: string;
  quote: string;
  icon: typeof Coffee;
}[] = [
  {
    id: 'chill',
    label: 'Chill',
    quote: '“Calm pace, zero judgment. We’ll get through this.”',
    icon: Coffee,
  },
  {
    id: 'savage',
    label: 'Savage',
    quote: '“Playful roasts, zero excuses. You’re passing this.”',
    icon: Flame,
  },
  {
    id: 'brainrot',
    label: 'Brainrot',
    quote: '“Wild analogies, maximum aura, zero boredom.”',
    icon: Zap,
  },
];

export default function ProfileScreen() {
  const router = useRouter();
  const { colors, mode, toggleMode } = useTheme();
  const { token, user, register, saveOnboarding, signOut } = useAuth();

  const [deckCount, setDeckCount] = useState(0);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api
        .listDecks(token)
        .then((list) => setDeckCount(list.length))
        .catch(() => {});
    }, [token])
  );

  const activeVibe: TutorVibe = user?.default_vibe || 'chill';
  const activeVibeObj = VIBES.find((v) => v.id === activeVibe) || VIBES[0];

  const handleToggleDark = () => {
    Haptics.selectionAsync().catch(() => {});
    const next = mode === 'paper' ? 'dark' : 'paper';
    toggleMode();
    saveOnboarding({ theme_preference: next }).catch(() => {});
  };

  const handleSwitchVibe = (next: TutorVibe) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    saveOnboarding({ default_vibe: next }).catch(() => {});
  };

  const handleUpgrade = async () => {
    setErrMsg(null);
    setSaving(true);
    try {
      await register(email.trim(), password, user?.name || '');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setEmail('');
      setPassword('');
      setSyncModalOpen(false);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Could not save account.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Open-Canvas Character Identity Header (Duolingo + Gentler Streak style) */}
        <Animated.View entering={FadeIn.duration(260)} style={styles.heroHeader}>
          <VekoCompanion mood={activeVibe as VekoMood} size={94} speaking />

          <Text style={[styles.nameTitle, { color: colors.ink }]}>
            {user?.name || 'Student'}
          </Text>

          <Text style={[styles.schoolSub, { color: colors.inkSecondary }]}>
            {[user?.department, user?.education_level].filter(Boolean).join(' · ') || 'Veko Learner'}
          </Text>

          {user?.is_guest ? (
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setSyncModalOpen(true);
              }}
              style={[
                styles.backupPill,
                { backgroundColor: colors.accentSoft, borderColor: colors.accent },
              ]}
            >
              <ShieldCheck size={14} color={colors.accent} strokeWidth={2.2} />
              <Text style={[styles.backupPillText, { color: colors.accent }]}>
                Back Up Account
              </Text>
              <ChevronRight size={14} color={colors.accent} strokeWidth={2.2} />
            </Pressable>
          ) : (
            <View style={[styles.syncedPill, { backgroundColor: colors.surface }]}>
              <ShieldCheck size={13} color={colors.accent} strokeWidth={2.2} />
              <Text style={[styles.syncedPillText, { color: colors.inkSecondary }]}>
                {user?.email}
              </Text>
            </View>
          )}
        </Animated.View>

        {/* Live Tutor Vibe Card — morphs the top Veko character live */}
        <Animated.View entering={FadeInDown.delay(60).duration(260)}>
          <GroupedCard style={styles.vibeCard}>
            <View style={[styles.segmentedBar, { backgroundColor: colors.surfaceSubtle }]}>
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
            </View>

            <Animated.View key={activeVibe} entering={FadeIn.duration(220)} style={styles.quoteRow}>
              <MiniWaveform active color={colors.accent} />
              <Text style={[styles.quoteText, { color: colors.inkSecondary }]}>
                {activeVibeObj.quote}
              </Text>
            </Animated.View>
          </GroupedCard>
        </Animated.View>

        {/* 2-Column Study Identity Cards (reusing onboarding context) */}
        <Animated.View entering={FadeInDown.delay(110).duration(260)} style={styles.identityGrid}>
          <GroupedCard style={styles.identityTile}>
            <View style={[styles.tileBadge, { backgroundColor: colors.accentSoft }]}>
              <BookOpen size={16} color={colors.accent} strokeWidth={2} />
            </View>
            <Text style={[styles.tileBigVal, { color: colors.ink }]}>{deckCount}</Text>
            <Text style={[styles.tileLabel, { color: colors.inkSecondary }]}>
              {deckCount === 1 ? 'Saved Lecture' : 'Saved Lectures'}
            </Text>
          </GroupedCard>

          <GroupedCard style={styles.identityTile}>
            <View style={[styles.tileBadge, { backgroundColor: colors.accentSoft }]}>
              <Target size={16} color={colors.accent} strokeWidth={2} />
            </View>
            <Text style={[styles.tileFocusVal, { color: colors.ink }]} numberOfLines={2}>
              {user?.study_struggle || 'Active Recall'}
            </Text>
            <Text style={[styles.tileLabel, { color: colors.inkSecondary }]}>Current Focus</Text>
          </GroupedCard>
        </Animated.View>

        {/* Minimal Native iOS Preferences */}
        <Animated.View entering={FadeInDown.delay(160).duration(260)}>
          <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>PREFERENCES</Text>
          <GroupedCard padded={false} style={styles.settingsCard}>
            <View style={styles.settingRow}>
              <View style={[styles.iosIcon, { backgroundColor: '#5856D6' }]}>
                <Moon size={15} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <Text style={[styles.settingTitle, { color: colors.ink }]}>Midnight Mode</Text>
              <Switch
                value={mode === 'dark'}
                onValueChange={handleToggleDark}
                trackColor={{ false: colors.surfaceSubtle, true: colors.accent }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                router.push('/onboarding');
              }}
              style={styles.settingRow}
            >
              <View style={[styles.iosIcon, { backgroundColor: '#0FA974' }]}>
                <RotateCcw size={15} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <Text style={[styles.settingTitle, { color: colors.ink }]}>Edit Study Profile</Text>
              <ChevronRight size={17} color={colors.inkTertiary} strokeWidth={2} />
            </Pressable>

            {!user?.is_guest ? (
              <>
                <View style={[styles.divider, { backgroundColor: colors.border }]} />
                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    signOut();
                  }}
                  style={styles.settingRow}
                >
                  <View style={[styles.iosIcon, { backgroundColor: colors.danger }]}>
                    <LogOut size={15} color="#FFFFFF" strokeWidth={2.2} />
                  </View>
                  <Text style={[styles.settingTitle, { color: colors.danger }]}>Sign Out</Text>
                </Pressable>
              </>
            ) : null}
          </GroupedCard>
        </Animated.View>
      </ScrollView>

      {/* Frosted Liquid Glass Modal Sheet for Account Backup */}
      <Modal
        visible={syncModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSyncModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSyncModalOpen(false)} />
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor:
                  colors.mode === 'dark' ? 'rgba(28, 28, 30, 0.92)' : 'rgba(242, 242, 247, 0.94)',
                borderColor: colors.borderStrong,
              },
            ]}
          >
            <BlurView intensity={90} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
            <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />

            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>Back Up Account</Text>
              <Pressable
                onPress={() => setSyncModalOpen(false)}
                hitSlop={10}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
              >
                <X size={16} color={colors.inkSecondary} strokeWidth={2.2} />
              </Pressable>
            </View>
            <Text style={[styles.modalSub, { color: colors.inkSecondary }]}>
              Save your lectures and progress so they follow you to any device.
            </Text>

            <GroupedCard padded={false} style={{ backgroundColor: colors.surface }}>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="Email address"
                placeholderTextColor={colors.inkTertiary}
                keyboardType="email-address"
                autoCapitalize="none"
                style={[styles.modalInput, { color: colors.ink }]}
              />
              <View style={[styles.modalDivider, { backgroundColor: colors.border }]} />
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Create a password (6+ chars)"
                placeholderTextColor={colors.inkTertiary}
                secureTextEntry
                style={[styles.modalInput, { color: colors.ink }]}
              />
            </GroupedCard>

            {errMsg ? <Text style={[styles.errMsg, { color: colors.danger }]}>{errMsg}</Text> : null}

            <SpringButton
              label="Save Account"
              onPress={handleUpgrade}
              loading={saving}
              disabled={!email.trim() || password.length < 6}
              style={styles.modalBtn}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 130,
  },

  // Character Identity Header
  heroHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  nameTitle: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.7,
    marginTop: 2,
  },
  schoolSub: {
    fontSize: 14,
    marginTop: 3,
    marginBottom: 14,
  },
  backupPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  backupPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  syncedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  syncedPillText: {
    fontSize: 13,
    fontWeight: '500',
  },

  // Live Vibe Card
  vibeCard: {
    borderRadius: 22,
    padding: 14,
    gap: 12,
    marginBottom: 12,
  },
  segmentedBar: {
    flexDirection: 'row',
    padding: 3.5,
    borderRadius: 12,
    gap: 3,
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8.5,
    borderRadius: 9.5,
  },
  segmentText: {
    fontSize: 13,
  },
  quoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
  },
  quoteText: {
    flex: 1,
    fontSize: 13.5,
    fontStyle: 'italic',
    lineHeight: 18,
  },

  // 2-Column Identity Cards
  identityGrid: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 8,
  },
  identityTile: {
    flex: 1,
    borderRadius: 20,
    padding: 16,
    justifyContent: 'space-between',
    minHeight: 122,
  },
  tileBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  tileBigVal: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.7,
    marginBottom: 2,
  },
  tileFocusVal: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.25,
    lineHeight: 20,
    marginBottom: 4,
  },
  tileLabel: {
    fontSize: 12,
    fontWeight: '500',
  },

  // Minimal Settings
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    marginTop: 18,
    marginBottom: 9,
    marginLeft: 4,
  },
  settingsCard: {
    borderRadius: 20,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 13,
    gap: 13,
  },
  iosIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingTitle: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 58,
  },

  // Liquid Glass Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.52)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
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
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  modalTitle: {
    fontSize: 19,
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
  modalSub: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  modalInput: {
    height: 50,
    paddingHorizontal: 15,
    fontSize: 15.5,
  },
  modalDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 15,
  },
  errMsg: {
    marginTop: 10,
    fontSize: 13.5,
  },
  modalBtn: {
    marginTop: 18,
  },
});
