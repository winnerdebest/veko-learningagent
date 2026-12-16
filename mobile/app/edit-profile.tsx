import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { Check, ChevronRight } from 'lucide-react-native';

import { TutorVibe } from '@/api/client';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/theme/ThemeProvider';
import { getPersonaPalette, RADII, SPACING } from '@/theme/tokens';

const GOALS = [
  {
    id: 'Cramming last minute',
    label: 'Ace an upcoming exam',
    sub: 'Focus on high-yield exam traps',
  },
  {
    id: 'Zoning out reading PDFs',
    label: 'Stop zoning out on PDFs',
    sub: 'Turn long slides into voice talks',
  },
  {
    id: 'Blanking during exams',
    label: 'Stop blanking on tests',
    sub: 'Drill active recall out loud',
  },
  {
    id: 'Dense complex concepts',
    label: 'Make hard topics click',
    sub: 'Plain-English explanations',
  },
] as const;

const STARTING_LEVELS = [
  { id: 'Fundamentals', label: 'Fundamentals', sub: 'Build core concepts step by step' },
  { id: 'Intermediate', label: 'Intermediate', sub: 'Mix clear breakdowns with recall drills' },
  { id: 'Exam-Ready', label: 'Exam-Ready', sub: 'Fast pacing and tougher exam traps' },
  { id: '', label: 'Not set', sub: 'Let Veko adapt live during sessions' },
] as const;

const TUTOR_VIBES: { id: TutorVibe; label: string; sub: string }[] = [
  { id: 'chill', label: 'Chill Study Buddy', sub: 'Calm, patient, step by step' },
  { id: 'savage', label: 'Savage Tutor', sub: 'Direct feedback, zero excuses' },
  { id: 'brainrot', label: 'Brainrot / ELI5', sub: 'Fast analogies that actually stick' },
];

const QUICK_SUBJECTS = [
  'Biology',
  'Computer Science',
  'Medicine / Nursing',
  'Law',
  'Business / Econ',
  'Engineering',
  'Psychology',
] as const;

type PickerKind = 'goal' | 'level' | 'vibe' | null;

export default function EditProfileScreen() {
  const router = useRouter();
  const { colors, mode } = useTheme();
  const { user, saveOnboarding } = useAuth();

  const initialName = user?.name || '';
  const initialSubject =
    user?.department && user.department !== 'General Studies' ? user.department : '';
  const initialGoal = user?.study_struggle || GOALS[0].id;
  const initialLevel = user?.education_level || '';
  const initialVibe: TutorVibe = user?.default_vibe || 'chill';
  const initialExamDate = user?.next_exam_date || '';
  const initialCountry = user?.country || '';

  const [name, setName] = useState(initialName);
  const [subject, setSubject] = useState(initialSubject);
  const [goalId, setGoalId] = useState<string>(initialGoal);
  const [startingLevel, setStartingLevel] = useState<string>(initialLevel);
  const [vibe, setVibe] = useState<TutorVibe>(initialVibe);
  const [examDate, setExamDate] = useState(initialExamDate);
  const [country, setCountry] = useState(initialCountry);
  const [activePicker, setActivePicker] = useState<PickerKind>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isDirty =
    name.trim() !== initialName.trim() ||
    subject.trim() !== initialSubject.trim() ||
    goalId !== initialGoal ||
    startingLevel !== initialLevel ||
    vibe !== initialVibe ||
    examDate.trim() !== initialExamDate.trim() ||
    country.trim() !== initialCountry.trim();

  const persona = getPersonaPalette(mode, vibe);
  const activeGoalObj = GOALS.find((g) => g.id === goalId) || GOALS[0];
  const activeVibeObj = TUTOR_VIBES.find((v) => v.id === vibe) || TUTOR_VIBES[0];
  const activeLevelLabel =
    STARTING_LEVELS.find((l) => l.id === startingLevel)?.label || startingLevel || 'Not set';

  const handleClose = () => {
    Haptics.selectionAsync().catch(() => {});
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/profile');
    }
  };

  const handleSave = async () => {
    if (saving || !isDirty) return;
    setErrorMsg(null);
    setSaving(true);
    try {
      await saveOnboarding({
        name: name.trim() || 'Student',
        department: subject.trim() || 'My Studies',
        study_struggle: goalId,
        education_level: startingLevel,
        default_vibe: vibe,
        next_exam_date: examDate.trim(),
        country: country.trim(),
        onboarding_completed: true,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      handleClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save changes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const openPicker = (kind: PickerKind) => {
    Haptics.selectionAsync().catch(() => {});
    setActivePicker(kind);
  };

  const pickerMeta = useMemo(() => {
    if (activePicker === 'goal') {
      return {
        title: 'Main Goal',
        options: GOALS.map((g) => ({ id: g.id, label: g.label, sub: g.sub })),
        selectedId: goalId,
        onPick: (id: string) => setGoalId(id),
      };
    }
    if (activePicker === 'level') {
      return {
        title: 'Starting Level',
        options: STARTING_LEVELS.map((l) => ({ id: l.id, label: l.label, sub: l.sub })),
        selectedId: startingLevel,
        onPick: (id: string) => setStartingLevel(id),
      };
    }
    if (activePicker === 'vibe') {
      return {
        title: 'Tutor Vibe',
        options: TUTOR_VIBES.map((v) => ({ id: v.id, label: v.label, sub: v.sub })),
        selectedId: vibe,
        onPick: (id: string) => setVibe(id as TutorVibe),
      };
    }
    return null;
  }, [activePicker, goalId, startingLevel, vibe]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      {/* Native iOS Modal Navigation Bar: Cancel · Study Profile · Save */}
      <View style={[styles.navBar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={handleClose}
          accessibilityRole="button"
          accessibilityLabel="Cancel editing study profile"
          style={styles.navActionBtn}
        >
          <Text style={[styles.navCancelText, { color: colors.inkSecondary }]}>Cancel</Text>
        </Pressable>

        <Text style={[styles.navTitle, { color: colors.ink }]} accessibilityRole="header">
          Study Profile
        </Text>

        <Pressable
          onPress={handleSave}
          disabled={!isDirty || saving}
          accessibilityRole="button"
          accessibilityLabel="Save study profile changes"
          accessibilityState={{ disabled: !isDirty || saving }}
          style={[styles.navActionBtn, { alignItems: 'flex-end' }]}
        >
          {saving ? (
            <ActivityIndicator size="small" color={persona.text} />
          ) : (
            <Text
              style={[
                styles.navSaveText,
                {
                  color: persona.text,
                  opacity: isDirty ? 1 : 0.35,
                },
              ]}
            >
              Save
            </Text>
          )}
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Compact Live Identity Preview */}
          <View style={styles.previewHeader}>
            <VekoCompanion mood={vibe as VekoMood} size={62} compact speaking={false} />
            <Text style={[styles.previewName, { color: colors.ink }]} numberOfLines={1}>
              {name.trim() || 'Student'}
            </Text>
            <Text style={[styles.previewSub, { color: colors.inkSecondary }]} numberOfLines={1}>
              {[subject.trim(), startingLevel].filter(Boolean).join(' · ') || activeVibeObj.label}
            </Text>
          </View>

          {/* Identity: Name & Subject */}
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>IDENTITY</Text>
            <GroupedCard padded={false} style={styles.card}>
              <View style={styles.inlineRow}>
                <Text style={[styles.inlineLabel, { color: colors.ink }]}>Name</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="Your name"
                  placeholderTextColor={colors.inkTertiary}
                  autoCapitalize="words"
                  returnKeyType="next"
                  textAlign="right"
                  accessibilityLabel="Your name"
                  style={[styles.inlineInput, { color: colors.inkSecondary }]}
                />
              </View>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <View style={styles.inlineRow}>
                <Text style={[styles.inlineLabel, { color: colors.ink }]}>Subject</Text>
                <TextInput
                  value={subject}
                  onChangeText={setSubject}
                  placeholder="What are you studying?"
                  placeholderTextColor={colors.inkTertiary}
                  autoCapitalize="words"
                  returnKeyType="done"
                  textAlign="right"
                  accessibilityLabel="Subject"
                  style={[styles.inlineInput, { color: colors.inkSecondary }]}
                />
              </View>
            </GroupedCard>

            {/* Quick subject chips matching onboarding */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quickChipRow}
            >
              {QUICK_SUBJECTS.map((item) => {
                const active = subject.trim().toLowerCase() === item.toLowerCase();
                return (
                  <Pressable
                    key={item}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setSubject(item);
                    }}
                    style={[
                      styles.quickChip,
                      {
                        backgroundColor: active ? persona.softBg : colors.surface,
                        borderColor: active ? persona.border : colors.borderStrong,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.quickChipText,
                        { color: active ? persona.text : colors.inkSecondary },
                      ]}
                    >
                      {item}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Study Plan: Main Goal, Starting Level, Tutor Vibe */}
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>STUDY PLAN</Text>
            <GroupedCard padded={false} style={styles.card}>
              <Pressable
                onPress={() => openPicker('goal')}
                accessibilityRole="button"
                accessibilityLabel={`Main Goal, currently ${activeGoalObj.label}`}
                style={({ pressed }) => [styles.disclosureRow, { opacity: pressed ? 0.65 : 1 }]}
              >
                <Text style={[styles.inlineLabel, { color: colors.ink }]}>Main Goal</Text>
                <View style={styles.disclosureRight}>
                  <Text
                    style={[styles.disclosureValue, { color: colors.inkSecondary }]}
                    numberOfLines={1}
                  >
                    {activeGoalObj.label}
                  </Text>
                  <ChevronRight size={16} color={colors.inkTertiary} strokeWidth={2} />
                </View>
              </Pressable>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              <Pressable
                onPress={() => openPicker('level')}
                accessibilityRole="button"
                accessibilityLabel={`Starting Level, currently ${activeLevelLabel}`}
                style={({ pressed }) => [styles.disclosureRow, { opacity: pressed ? 0.65 : 1 }]}
              >
                <Text style={[styles.inlineLabel, { color: colors.ink }]}>Starting Level</Text>
                <View style={styles.disclosureRight}>
                  <Text
                    style={[styles.disclosureValue, { color: colors.inkSecondary }]}
                    numberOfLines={1}
                  >
                    {activeLevelLabel}
                  </Text>
                  <ChevronRight size={16} color={colors.inkTertiary} strokeWidth={2} />
                </View>
              </Pressable>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              <Pressable
                onPress={() => openPicker('vibe')}
                accessibilityRole="button"
                accessibilityLabel={`Tutor Vibe, currently ${activeVibeObj.label}`}
                style={({ pressed }) => [styles.disclosureRow, { opacity: pressed ? 0.65 : 1 }]}
              >
                <Text style={[styles.inlineLabel, { color: colors.ink }]}>Tutor Vibe</Text>
                <View style={styles.disclosureRight}>
                  <Text
                    style={[styles.disclosureValue, { color: colors.inkSecondary }]}
                    numberOfLines={1}
                  >
                    {activeVibeObj.label}
                  </Text>
                  <ChevronRight size={16} color={colors.inkTertiary} strokeWidth={2} />
                </View>
              </Pressable>
            </GroupedCard>
          </View>

          {/* Optional Exam Details (collected in first call or edited here) */}
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>
              EXAM DETAILS (OPTIONAL)
            </Text>
            <GroupedCard padded={false} style={styles.card}>
              <View style={styles.inlineRow}>
                <Text style={[styles.inlineLabel, { color: colors.ink }]}>Next Exam Date</Text>
                <TextInput
                  value={examDate}
                  onChangeText={setExamDate}
                  placeholder="e.g. May 14"
                  placeholderTextColor={colors.inkTertiary}
                  returnKeyType="next"
                  textAlign="right"
                  accessibilityLabel="Next exam date"
                  style={[styles.inlineInput, { color: colors.inkSecondary }]}
                />
              </View>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <View style={styles.inlineRow}>
                <Text style={[styles.inlineLabel, { color: colors.ink }]}>Country</Text>
                <TextInput
                  value={country}
                  onChangeText={setCountry}
                  placeholder="e.g. United States"
                  placeholderTextColor={colors.inkTertiary}
                  autoCapitalize="words"
                  returnKeyType="done"
                  textAlign="right"
                  accessibilityLabel="Country"
                  style={[styles.inlineInput, { color: colors.inkSecondary }]}
                />
              </View>
            </GroupedCard>

            <Text style={[styles.helperFootnote, { color: colors.inkTertiary }]}>
              Veko uses these details to tailor pacing, examples, and exam prep drills.
            </Text>
          </View>

          {errorMsg ? (
            <Text style={[styles.errorText, { color: colors.danger }]}>{errorMsg}</Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Native Frosted Bottom Picker Sheet */}
      <Modal
        visible={Boolean(pickerMeta)}
        transparent
        animationType="fade"
        onRequestClose={() => setActivePicker(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setActivePicker(null)}>
          <Pressable
            onPress={() => {}}
            style={[styles.sheetContainer, { borderTopColor: colors.border }]}
          >
            <BlurView intensity={90} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
            <View
              style={[
                styles.sheetInner,
                {
                  backgroundColor:
                    colors.mode === 'dark' ? 'rgba(24, 24, 27, 0.88)' : 'rgba(255, 255, 255, 0.92)',
                },
              ]}
            >
              <View style={[styles.sheetHandle, { backgroundColor: colors.borderStrong }]} />
              <Text style={[styles.sheetTitle, { color: colors.ink }]}>{pickerMeta?.title}</Text>

              <View style={styles.sheetList}>
                {pickerMeta?.options.map((opt, idx) => {
                  const selected = pickerMeta.selectedId === opt.id;
                  return (
                    <View key={opt.id || '__unset__'}>
                      <Pressable
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          pickerMeta.onPick(opt.id);
                          setActivePicker(null);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        style={({ pressed }) => [
                          styles.sheetRow,
                          { opacity: pressed ? 0.65 : 1 },
                        ]}
                      >
                        <View style={styles.flex}>
                          <Text
                            style={[
                              styles.sheetOptionLabel,
                              {
                                color: selected ? persona.text : colors.ink,
                                fontWeight: selected ? '600' : '500',
                              },
                            ]}
                          >
                            {opt.label}
                          </Text>
                          {opt.sub ? (
                            <Text style={[styles.sheetOptionSub, { color: colors.inkSecondary }]}>
                              {opt.sub}
                            </Text>
                          ) : null}
                        </View>
                        {selected ? (
                          <Check size={18} color={persona.text} strokeWidth={2.6} />
                        ) : null}
                      </Pressable>
                      {idx < pickerMeta.options.length - 1 ? (
                        <View style={[styles.sheetDivider, { backgroundColor: colors.border }]} />
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },

  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  navActionBtn: {
    minWidth: 68,
    minHeight: 44,
    justifyContent: 'center',
  },
  navCancelText: {
    fontSize: 16,
    fontWeight: '400',
  },
  navTitle: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.35,
  },
  navSaveText: {
    fontSize: 16,
    fontWeight: '600',
  },

  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 40,
    gap: 22,
  },

  previewHeader: {
    alignItems: 'center',
    gap: 3,
  },
  previewName: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginTop: 4,
  },
  previewSub: {
    fontSize: 13.5,
  },

  section: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    marginLeft: 6,
  },
  card: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    minHeight: 50,
    gap: 12,
  },
  inlineLabel: {
    fontSize: 15.5,
    fontWeight: '500',
  },
  inlineInput: {
    flex: 1,
    fontSize: 15.5,
    paddingVertical: 12,
  },
  quickChipRow: {
    gap: 8,
    paddingTop: 2,
    paddingHorizontal: 2,
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  quickChipText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  disclosureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    minHeight: 50,
    gap: 12,
  },
  disclosureRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  disclosureValue: {
    fontSize: 15,
    textAlign: 'right',
    flexShrink: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  helperFootnote: {
    fontSize: 12.5,
    lineHeight: 18,
    marginLeft: 6,
    marginTop: 2,
  },
  errorText: {
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
  },

  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.36)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    overflow: 'hidden',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sheetInner: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 34,
  },
  sheetHandle: {
    width: 38,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.35,
    marginBottom: 12,
  },
  sheetList: {
    gap: 2,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  sheetOptionLabel: {
    fontSize: 16,
  },
  sheetOptionSub: {
    fontSize: 13,
    marginTop: 2,
  },
  sheetDivider: {
    height: StyleSheet.hairlineWidth,
  },
});
