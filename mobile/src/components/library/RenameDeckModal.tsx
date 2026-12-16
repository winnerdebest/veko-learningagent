import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { X } from 'lucide-react-native';

import { SpringButton } from '@/components/ui/SpringButton';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

interface RenameDeckModalProps {
  visible: boolean;
  initialTitle: string;
  onClose: () => void;
  onSave: (newTitle: string) => Promise<void>;
}

export function RenameDeckModal({
  visible,
  initialTitle,
  onClose,
  onSave,
}: RenameDeckModalProps) {
  const { colors } = useTheme();
  const [title, setTitle] = useState(initialTitle);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setTitle(initialTitle);
      setError(null);
      setSaving(false);
    }
  }, [visible, initialTitle]);

  const trimmed = title.trim();
  const canSave = trimmed.length > 0 && trimmed !== initialTitle.trim() && !saving;

  const handleSubmit = async () => {
    if (!trimmed) {
      setError('Enter a name for your study deck.');
      return;
    }
    if (trimmed === initialTitle.trim()) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(trimmed);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onClose();
    } catch (err) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError(err instanceof Error ? err.message : 'Could not rename deck. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!saving) onClose();
      }}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!saving) onClose();
          }}
        />

        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderStrong,
            },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.ink }]}>Rename Study Deck</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close rename dialog"
              disabled={saving}
              onPress={onClose}
              hitSlop={10}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
            >
              <X size={16} color={colors.inkSecondary} strokeWidth={2.2} />
            </Pressable>
          </View>

          <View
            style={[
              styles.inputWrap,
              {
                backgroundColor: colors.bg,
                borderColor: error ? colors.danger : colors.accent,
              },
            ]}
          >
            <TextInput
              value={title}
              onChangeText={(val) => {
                setError(null);
                setTitle(val);
              }}
              placeholder="e.g. Organic Chemistry Midterm"
              placeholderTextColor={colors.inkTertiary}
              autoFocus
              selectTextOnFocus
              maxLength={140}
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
              editable={!saving}
              accessibilityLabel="Study deck name"
              style={[styles.input, { color: colors.ink }]}
            />
            {title.length > 0 && !saving ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear text"
                onPress={() => setTitle('')}
                hitSlop={8}
                style={styles.clearBtn}
              >
                <X size={15} color={colors.inkTertiary} strokeWidth={2.2} />
              </Pressable>
            ) : null}
          </View>

          {error ? (
            <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={onClose}
              style={[styles.cancelBtn, { backgroundColor: colors.surfaceSubtle }]}
            >
              <Text style={[styles.cancelText, { color: colors.ink }]}>Cancel</Text>
            </Pressable>

            <View style={styles.saveWrap}>
              <SpringButton
                label="Save"
                onPress={handleSubmit}
                disabled={!canSave}
                loading={saving}
                style={styles.saveBtn}
              />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    borderRadius: RADII.xl,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.md,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    minHeight: 50,
    gap: 8,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    paddingVertical: 11,
  },
  clearBtn: {
    padding: 4,
  },
  errorText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '600',
  },
  saveWrap: {
    flex: 1.25,
  },
  saveBtn: {
    minHeight: 48,
    paddingVertical: 11,
  },
});
