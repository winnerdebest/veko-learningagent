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
import { RADII, SPACING } from '@/theme/tokens';

const EXAM_SYSTEMS = [
  { label: 'US College', sub: 'University & undergrad courses', country: 'United States', system: 'US University' },
  { label: 'High School / AP', sub: 'AP, SAT, ACT & finals', country: 'United States', system: 'High School / AP' },
  { label: 'UK Uni / A-Level', sub: 'GCSE, A-Level & Russell Group', country: 'United Kingdom', system: 'UK / A-Level' },
  { label: 'Nigeria Uni / WAEC', sub: 'University exams, JAMB & WAEC', country: 'Nigeria', system: 'WAEC / University' },
  { label: 'International / Other', sub: 'Med, law, certifications & self-study', country: 'Global', system: 'General' },
] as const;

const EDUCATION_LEVELS = [
  { label: 'High School', sub: 'Secondary school & entrance exams' },
  { label: 'Undergraduate', sub: 'Bachelor’s degree & college courses' },
  { label: 'Postgrad', sub: 'Master’s, PhD & graduate seminars' },
  { label: 'Med / Law', sub: 'Clinical, board & professional exams' },
  { label: 'Self-Study', sub: 'Independent learning & certifications' },
] as const;

const STRUGGLES = [
  {
    id: 'Cramming last minute',
    short: 'Cramming',
    label: 'Cramming the night before',
    sub: 'Hit the high-yield exam traps first',
  },
  {
    id: 'Zoning out reading PDFs',
    short: 'Zoning out',
    label: 'Zoning out reading long PDFs',
    sub: 'Stay locked in by talking through slides',
  },
  {
    id: 'Blanking during exams',
    short: 'Exam recall',
    label: 'Blanking when exam questions hit',
    sub: 'Drill active recall until answers stick',
  },
  {
    id: 'Dense complex concepts',
    short: 'Dense concepts',
    label: 'Breaking down dense concepts',
    sub: 'Plain English explanations & analogies',
  },
] as const;

type PickerKind = 'system' | 'level' | 'struggle' | null;

export default function EditProfileScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, saveOnboarding } = useAuth();

  const initialSystem = useMemo(() => {
    const saved = (user?.exam_system || '').toLowerCase();
    const match = EXAM_SYSTEMS.find(
      (s) => s.system.toLowerCase() === saved || s.label.toLowerCase() === saved
    );
    return match ? match.label : EXAM_SYSTEMS[0].label;
  }, [user?.exam_system]);

  const initialName = user?.name || '';
  const initialDepartment = user?.department || '';
  const initialLevel = user?.education_level || 'Undergraduate';
  const initialStruggle = user?.study_struggle || STRUGGLES[0].id;

  const [name, setName] = useState(initialName);
  const [department, setDepartment] = useState(initialDepartment);
  const [examSystem, setExamSystem] = useState<string>(initialSystem);
  const [educationLevel, setEducationLevel] = useState<string>(initialLevel);
  const [struggle, setStruggle] = useState<string>(initialStruggle);
  const [activePicker, setActivePicker] = useState<PickerKind>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isDirty =
    name.trim() !== initialName.trim() ||
    department.trim() !== initialDepartment.trim() ||
    examSystem !== initialSystem ||
    educationLevel !== initialLevel ||
    struggle !== initialStruggle;

  const activeVibe: TutorVibe = user?.default_vibe || 'chill';
  const activeStruggleObj = STRUGGLES.find((s) => s.id === struggle) || STRUGGLES[0];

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
      const sysMeta = EXAM_SYSTEMS.find((item) => item.label === examSystem) || EXAM_SYSTEMS[0];
      await saveOnboarding({
        name: name.trim() || 'Student',
        country: sysMeta.country,
        exam_system: sysMeta.system,
        education_level: educationLevel,
        department: department.trim() || 'General Studies',
        study_struggle: struggle,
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
    if (activePicker === 'system') {
      return {
        title: 'Exam System',
        options: EXAM_SYSTEMS.map((s) => ({ id: s.label, label: s.label, sub: s.sub })),
        selectedId: examSystem,
        onPick: (id: string) => setExamSystem(id),
      };
    }
    if (activePicker === 'level') {
      return {
        title: 'Education Level',
        options: EDUCATION_LEVELS.map((l) => ({ id: l.label, label: l.label, sub: l.sub })),
        selectedId: educationLevel,
        onPick: (id: string) => setEducationLevel(id),
      };
    }
    if (activePicker === 'struggle') {
      return {
        title: 'Study Focus',
        options: STRUGGLES.map((s) => ({ id: s.id, label: s.label, sub: s.sub })),
        selectedId: struggle,
        onPick: (id: string) => setStruggle(id),
      };
    }
    return null;
  }, [activePicker, educationLevel, examSystem, struggle]);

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
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <Text
              style={[
                styles.navSaveText,
                {
                  color: colors.accent,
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
            <VekoCompanion mood={activeVibe as VekoMood} size={56} speaking={false} />
            <Text style={[styles.previewName, { color: colors.ink }]} numberOfLines={1}>
              {name.trim() || 'Student'}
            </Text>
            <Text style={[styles.previewSub, { color: colors.inkSecondary }]} numberOfLines={1}>
              {[department.trim() || 'General Studies', educationLevel].filter(Boolean).join(' · ')}
            </Text>
          </View>

          {/* Apple Contacts-Style Inline Identity Rows */}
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
                  returnKeyType="next"
                  textAlign="right"
                  accessibilityLabel="Your name"
                  style={[styles.inlineInput, { color: colors.inkSecondary }]}
                />
              </View>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <View style={styles.inlineRow}>
                <Text style={[styles.inlineLabel, { color: colors.ink }]}>Major</Text>
                <TextInput
                  value={department}
                  onChangeText={setDepartment}
                  placeholder="e.g. Computer Science"
                  placeholderTextColor={colors.inkTertiary}
                  returnKeyType="done"
                  textAlign="right"
                  accessibilityLabel="Major or course"
                  style={[styles.inlineInput, { color: colors.inkSecondary }]}
                />
              </View>
            </GroupedCard>
          </View>

          {/* Clean iOS Disclosure Rows (Tap Opens Native Sheet Picker) */}
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>
              STUDY PREFERENCES
            </Text>
            <GroupedCard padded={false} style={styles.card}>
              <Pressable
                onPress={() => openPicker('system')}
                accessibilityRole="button"
                accessibilityLabel={`Exam System, currently ${examSystem}`}
                style={({ pressed }) => [styles.disclosureRow, { opacity: pressed ? 0.65 : 1 }]}
              >
                <Text style={[styles.inlineLabel, { color: colors.ink }]}>Exam System</Text>
                <View style={styles.disclosureRight}>
                  <Text
                    style={[styles.disclosureValue, { color: colors.inkSecondary }]}
                    numberOfLines={1}
                  >
                    {examSystem}
                  </Text>
                  <ChevronRight size={16} color={colors.inkTertiary} strokeWidth={2} />
                </View>
              </Pressable>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              <Pressable
                onPress={() => openPicker('level')}
                accessibilityRole="button"
                accessibilityLabel={`Education Level, currently ${educationLevel}`}
                style={({ pressed }) => [styles.disclosureRow, { opacity: pressed ? 0.65 : 1 }]}
              >
                <Text style={[styles.inlineLabel, { color: colors.ink }]}>Level</Text>
                <View style={styles.disclosureRight}>
                  <Text
                    style={[styles.disclosureValue, { color: colors.inkSecondary }]}
                    numberOfLines={1}
                  >
                    {educationLevel}
                  </Text>
                  <ChevronRight size={16} color={colors.inkTertiary} strokeWidth={2} />
                </View>
              </Pressable>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              <Pressable
                onPress={() => openPicker('struggle')}
                accessibilityRole="button"
                accessibilityLabel={`Study Focus, currently ${activeStruggleObj.label}`}
                style={({ pressed }) => [styles.disclosureRow, { opacity: pressed ? 0.65 : 1 }]}
              >
                <Text style={[styles.inlineLabel, { color: colors.ink }]}>Study Focus</Text>
                <View style={styles.disclosureRight}>
                  <Text
                    style={[styles.disclosureValue, { color: colors.inkSecondary }]}
                    numberOfLines={1}
                  >
                    {activeStruggleObj.short}
                  </Text>
                  <ChevronRight size={16} color={colors.inkTertiary} strokeWidth={2} />
                </View>
              </Pressable>
            </GroupedCard>

            <Text style={[styles.helperFootnote, { color: colors.inkTertiary }]}>
              Veko tailors explanations, analogies, and exam trap drills to your study profile.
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
                    <View key={opt.id}>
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
                                color: selected ? colors.accent : colors.ink,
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
                          <Check size={18} color={colors.accent} strokeWidth={2.6} />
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

  // iOS Modal Nav Bar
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
    paddingBottom: 36,
    gap: 24,
  },

  // Compact Live Identity Header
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

  // Grouped iOS Form Sections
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
    letterSpacing: -0.2,
  },
  inlineInput: {
    flex: 1,
    fontSize: 15.5,
    paddingVertical: 10,
  },
  disclosureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    minHeight: 50,
    gap: 12,
  },
  disclosureRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  disclosureValue: {
    fontSize: 15,
    textAlign: 'right',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  helperFootnote: {
    fontSize: 12.5,
    lineHeight: 17.5,
    paddingHorizontal: 6,
    marginTop: 2,
  },
  errorText: {
    fontSize: 13.5,
    textAlign: 'center',
  },

  // Native Frosted Picker Sheet
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.42)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  sheetInner: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
  },
  sheetHandle: {
    width: 36,
    height: 4.5,
    borderRadius: RADII.pill,
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.35,
    marginBottom: 10,
  },
  sheetList: {
    marginTop: 2,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    minHeight: 52,
  },
  sheetOptionLabel: {
    fontSize: 15.5,
    letterSpacing: -0.2,
  },
  sheetOptionSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  sheetDivider: {
    height: StyleSheet.hairlineWidth,
  },
});
