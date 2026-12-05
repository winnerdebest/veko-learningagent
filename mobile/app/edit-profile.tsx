import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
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
import * as Haptics from 'expo-haptics';
import { Check, X } from 'lucide-react-native';

import { GroupedCard } from '@/components/ui/GroupedCard';
import { SelectionChip } from '@/components/ui/SelectionChip';
import { SpringButton } from '@/components/ui/SpringButton';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

const EXAM_SYSTEMS = [
  { label: 'US College', country: 'United States', system: 'US University' },
  { label: 'High School / AP', country: 'United States', system: 'High School / AP' },
  { label: 'UK Uni / A-Level', country: 'United Kingdom', system: 'UK / A-Level' },
  { label: 'Nigeria Uni / WAEC', country: 'Nigeria', system: 'WAEC / University' },
  { label: 'International / Other', country: 'Global', system: 'General' },
] as const;

const EDUCATION_LEVELS = [
  'High School',
  'Undergraduate',
  'Postgrad',
  'Med / Law',
  'Self-Study',
] as const;

const STRUGGLES = [
  {
    id: 'Cramming last minute',
    label: 'Cramming the night before',
    sub: 'Hit the high-yield exam traps first',
  },
  {
    id: 'Zoning out reading PDFs',
    label: 'Zoning out reading long PDFs',
    sub: 'Stay awake by talking through slides',
  },
  {
    id: 'Blanking during exams',
    label: 'Blanking when exam questions hit',
    sub: 'Drill active recall until answers stick',
  },
  {
    id: 'Dense complex concepts',
    label: 'Breaking down dense concepts',
    sub: 'Plain English explanations & analogies',
  },
] as const;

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

  const [name, setName] = useState(user?.name || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [examSystem, setExamSystem] = useState<string>(initialSystem);
  const [educationLevel, setEducationLevel] = useState(user?.education_level || 'Undergraduate');
  const [struggle, setStruggle] = useState(user?.study_struggle || STRUGGLES[0].id);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleClose = () => {
    Haptics.selectionAsync().catch(() => {});
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/profile');
    }
  };

  const handleSave = async () => {
    if (saving) return;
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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      {/* Native iOS Modal Top Bar */}
      <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
        <View style={styles.topSpacer} />
        <Text style={[styles.topTitle, { color: colors.ink }]} accessibilityRole="header">
          Study Profile
        </Text>
        <Pressable
          onPress={handleClose}
          accessibilityRole="button"
          accessibilityLabel="Close edit study profile"
          style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
        >
          <X size={18} color={colors.ink} strokeWidth={2.2} />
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
          {/* Identity Fields */}
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>BASICS</Text>
            <GroupedCard padded={false} style={styles.groupCard}>
              <View style={styles.fieldRow}>
                <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>Name</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="Your name"
                  placeholderTextColor={colors.inkTertiary}
                  returnKeyType="next"
                  accessibilityLabel="Your name"
                  style={[styles.fieldInput, { color: colors.ink }]}
                />
              </View>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <View style={styles.fieldRow}>
                <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>
                  Major / Course
                </Text>
                <TextInput
                  value={department}
                  onChangeText={setDepartment}
                  placeholder="e.g. Biology, Computer Science"
                  placeholderTextColor={colors.inkTertiary}
                  returnKeyType="done"
                  accessibilityLabel="Major or department"
                  style={[styles.fieldInput, { color: colors.ink }]}
                />
              </View>
            </GroupedCard>
          </View>

          {/* Exam System */}
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>EXAM SYSTEM</Text>
            <View style={styles.chipWrap}>
              {EXAM_SYSTEMS.map((item) => (
                <SelectionChip
                  key={item.label}
                  label={item.label}
                  selected={examSystem === item.label}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setExamSystem(item.label);
                  }}
                />
              ))}
            </View>
          </View>

          {/* Education Level */}
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>
              EDUCATION LEVEL
            </Text>
            <View style={styles.chipWrap}>
              {EDUCATION_LEVELS.map((lvl) => (
                <SelectionChip
                  key={lvl}
                  label={lvl}
                  selected={educationLevel === lvl}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setEducationLevel(lvl);
                  }}
                />
              ))}
            </View>
          </View>

          {/* Main Study Struggle */}
          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>
              CURRENT STUDY FOCUS
            </Text>
            <GroupedCard padded={false} style={styles.groupCard}>
              {STRUGGLES.map((item, idx) => {
                const selected = struggle === item.id;
                return (
                  <View key={item.id}>
                    <Pressable
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setStruggle(item.id);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`${item.label}. ${item.sub}`}
                      style={styles.focusRow}
                    >
                      <View style={styles.flex}>
                        <Text style={[styles.focusTitle, { color: colors.ink }]}>{item.label}</Text>
                        <Text style={[styles.focusSub, { color: colors.inkSecondary }]}>
                          {item.sub}
                        </Text>
                      </View>
                      {selected ? (
                        <Check size={18} color={colors.accent} strokeWidth={2.5} />
                      ) : null}
                    </Pressable>
                    {idx < STRUGGLES.length - 1 ? (
                      <View style={[styles.divider, { backgroundColor: colors.border }]} />
                    ) : null}
                  </View>
                );
              })}
            </GroupedCard>
          </View>

          {errorMsg ? (
            <Text style={[styles.errorText, { color: colors.danger }]}>{errorMsg}</Text>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.footer,
            { backgroundColor: colors.bg, borderTopColor: colors.border },
          ]}
        >
          <SpringButton
            label="Save Changes"
            onPress={handleSave}
            loading={saving}
            accessibilityLabel="Save study profile changes"
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topSpacer: {
    width: 44,
    height: 44,
  },
  topTitle: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
    gap: 22,
  },
  section: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    marginLeft: 4,
  },
  groupCard: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  fieldRow: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  fieldInput: {
    fontSize: 16,
    fontWeight: '500',
    paddingVertical: 4,
    minHeight: 32,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  focusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 58,
  },
  focusTitle: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  focusSub: {
    fontSize: 13,
    marginTop: 2,
  },
  errorText: {
    fontSize: 13.5,
    textAlign: 'center',
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
