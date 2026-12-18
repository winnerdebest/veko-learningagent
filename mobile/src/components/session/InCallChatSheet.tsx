import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { ArrowUp, MessageSquare, Mic, MicOff, X } from 'lucide-react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { RADII, ThemeColors } from '@/theme/tokens';

export interface InCallChatMessage {
  id: string;
  role: 'user' | 'veko';
  text: string;
  via?: 'voice' | 'chat';
}

const MAX_CHAT_CHARS = 500;

const QUICK_PROMPTS = [
  'Explain simpler',
  'Give me an example',
  'Quiz me',
  'Slow down a bit',
] as const;

interface ChatBubbleProps {
  role: 'user' | 'veko';
  text: string;
  streaming?: boolean;
  colors: ThemeColors;
}

const ChatBubble = memo(function ChatBubble({ role, text, streaming, colors }: ChatBubbleProps) {
  const isUser = role === 'user';
  return (
    <View style={[styles.bubbleRow, isUser ? styles.bubbleRowUser : styles.bubbleRowVeko]}>
      <View
        style={[
          styles.bubble,
          isUser
            ? [styles.bubbleUser, { backgroundColor: colors.accent }]
            : [
                styles.bubbleVeko,
                {
                  backgroundColor: colors.surface,
                  borderColor: streaming ? colors.accent : colors.border,
                },
              ],
        ]}
      >
        {streaming ? (
          <Text style={[styles.streamingLabel, { color: colors.accent }]}>
            VEKO SPEAKING
          </Text>
        ) : null}
        <Text
          style={[
            styles.bubbleText,
            { color: isUser ? colors.accentInk : colors.ink },
          ]}
        >
          {text}
        </Text>
      </View>
    </View>
  );
});

interface InCallChatSheetProps {
  visible: boolean;
  onClose: () => void;
  messages: InCallChatMessage[];
  streamingVekoText: string;
  vekoSpeaking: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onSend: (text: string) => void;
  disabled?: boolean;
  sectionLabel?: string;
}

export function InCallChatSheet({
  visible,
  onClose,
  messages,
  streamingVekoText,
  vekoSpeaking,
  muted,
  onToggleMute,
  onSend,
  disabled = false,
  sectionLabel,
}: InCallChatSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState('');
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);

  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEv, () => setKeyboardVisible(true));
    const subHide = Keyboard.addListener(hideEv, () => setKeyboardVisible(false));
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: false });
    }, 60);
    return () => clearTimeout(timer);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [visible, messages.length, streamingVekoText]);

  const handleClose = useCallback(() => {
    Keyboard.dismiss();
    onClose();
  }, [onClose]);

  const handleSubmit = useCallback(() => {
    const clean = draft.replace(/\s+/g, ' ').trim().slice(0, MAX_CHAT_CHARS);
    if (!clean || disabled) return;
    setDraft('');
    onSend(clean);
  }, [disabled, draft, onSend]);

  const handleQuickPrompt = useCallback(
    (prompt: string) => {
      if (disabled) return;
      Haptics.selectionAsync().catch(() => {});
      onSend(prompt);
    },
    [disabled, onSend]
  );

  const trimmedLen = draft.trim().length;
  const canSend = trimmedLen > 0 && !disabled;
  const hasMessages = messages.length > 0 || streamingVekoText.length > 0;
  const bottomPad = keyboardVisible ? 10 : Math.max(insets.bottom, 14);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.backdrop, { paddingTop: insets.top + 12 }]}
      >
        <Pressable style={styles.dismissArea} onPress={handleClose} />

        <View
          style={[
            styles.sheet,
            keyboardVisible ? styles.sheetKeyboardOpen : styles.sheetDefault,
            {
              backgroundColor:
                colors.mode === 'dark'
                  ? 'rgba(24, 24, 27, 0.96)'
                  : 'rgba(242, 242, 247, 0.97)',
              borderColor: colors.borderStrong,
              paddingBottom: bottomPad,
            },
          ]}
        >
          <BlurView
            intensity={90}
            tint={colors.blurTint}
            style={StyleSheet.absoluteFill}
          />

          <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />

          {/* Sheet Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
                Chat with Veko
              </Text>
              <Text style={[styles.subtitle, { color: colors.inkSecondary }]} numberOfLines={1}>
                {vekoSpeaking
                  ? 'Veko is replying'
                  : muted
                  ? 'Mic muted · Quiet mode'
                  : sectionLabel || 'Live session'}
              </Text>
            </View>

            <View style={styles.headerActions}>
              <Pressable
                onPress={onToggleMute}
                accessibilityRole="button"
                accessibilityLabel={muted ? 'Unmute microphone' : 'Mute microphone'}
                style={[
                  styles.micChip,
                  {
                    backgroundColor: muted ? colors.ink : colors.surface,
                    borderColor: muted ? colors.ink : colors.borderStrong,
                  },
                ]}
              >
                {muted ? (
                  <MicOff size={14} color={colors.bg} strokeWidth={2.2} />
                ) : (
                  <Mic size={14} color={colors.accent} strokeWidth={2.2} />
                )}
                <Text
                  style={[
                    styles.micChipText,
                    { color: muted ? colors.bg : colors.ink },
                  ]}
                >
                  {muted ? 'Muted' : 'Mic On'}
                </Text>
              </Pressable>

              <Pressable
                onPress={handleClose}
                accessibilityRole="button"
                accessibilityLabel="Close chat"
                style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
              >
                <X size={17} color={colors.ink} strokeWidth={2.3} />
              </Pressable>
            </View>
          </View>

          {/* Messages Thread */}
          <ScrollView
            ref={scrollRef}
            style={styles.thread}
            contentContainerStyle={[
              styles.threadContent,
              !hasMessages ? styles.threadContentEmpty : null,
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => {
              scrollRef.current?.scrollToEnd({ animated: true });
            }}
          >
            {hasMessages ? (
              <>
                {messages.map((item) => (
                  <ChatBubble
                    key={item.id}
                    role={item.role}
                    text={item.text}
                    colors={colors}
                  />
                ))}
                {streamingVekoText ? (
                  <ChatBubble
                    role="veko"
                    text={streamingVekoText}
                    streaming
                    colors={colors}
                  />
                ) : null}
              </>
            ) : (
              <View style={styles.emptyWrap}>
                <View style={[styles.emptyIconWrap, { backgroundColor: colors.accentSoft }]}>
                  <MessageSquare size={22} color={colors.accent} strokeWidth={2.1} />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                  Study quietly from anywhere
                </Text>
                <Text style={[styles.emptyBody, { color: colors.inkSecondary }]}>
                  Your mic is muted so public noise stays out. Type a question below and Veko will reply right away.
                </Text>
                <View style={styles.chipWrap}>
                  {QUICK_PROMPTS.map((prompt) => (
                    <Pressable
                      key={prompt}
                      disabled={disabled}
                      onPress={() => handleQuickPrompt(prompt)}
                      style={[
                        styles.promptChip,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.borderStrong,
                          opacity: disabled ? 0.5 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.promptChipText, { color: colors.ink }]}>
                        {prompt}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </ScrollView>

          {/* Composer */}
          <View style={[styles.composerWrap, { borderTopColor: colors.border }]}>
            {draft.length >= 420 ? (
              <Text
                style={[
                  styles.charCount,
                  { color: draft.length >= MAX_CHAT_CHARS ? colors.danger : colors.inkTertiary },
                ]}
              >
                {draft.length}/{MAX_CHAT_CHARS}
              </Text>
            ) : null}

            <View
              style={[
                styles.composerPill,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.borderStrong,
                },
              ]}
            >
              <TextInput
                ref={inputRef}
                value={draft}
                onChangeText={setDraft}
                placeholder={disabled ? 'Connecting to Veko...' : 'Message Veko...'}
                placeholderTextColor={colors.inkTertiary}
                multiline
                maxLength={MAX_CHAT_CHARS}
                maxFontSizeMultiplier={1.3}
                editable={!disabled}
                style={[styles.input, { color: colors.ink }]}
                accessibilityLabel="Message Veko"
              />

              <Pressable
                onPress={handleSubmit}
                disabled={!canSend}
                accessibilityRole="button"
                accessibilityLabel="Send message"
                style={({ pressed }) => [
                  styles.sendBtn,
                  {
                    backgroundColor: canSend ? colors.accent : colors.surfaceSubtle,
                    opacity: pressed && canSend ? 0.85 : 1,
                  },
                ]}
              >
                <ArrowUp
                  size={18}
                  color={canSend ? colors.accentInk : colors.inkTertiary}
                  strokeWidth={2.5}
                />
              </Pressable>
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
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.34)',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    width: '100%',
    flexShrink: 1,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  sheetDefault: {
    height: '68%',
    minHeight: 340,
    maxHeight: '86%',
  },
  sheetKeyboardOpen: {
    height: '96%',
    minHeight: 220,
    maxHeight: '100%',
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 9,
    marginBottom: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 10,
    gap: 10,
  },
  headerLeft: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  micChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  micChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thread: {
    flex: 1,
  },
  threadContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 14,
    gap: 10,
  },
  threadContentEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  emptyWrap: {
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  emptyIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.25,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 290,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
  },
  promptChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  promptChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  bubbleRow: {
    flexDirection: 'row',
    width: '100%',
  },
  bubbleRowUser: {
    justifyContent: 'flex-end',
  },
  bubbleRowVeko: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '84%',
    paddingHorizontal: 13,
    paddingVertical: 9.5,
  },
  bubbleUser: {
    borderRadius: 18,
    borderBottomRightRadius: 5,
  },
  bubbleVeko: {
    borderRadius: 18,
    borderBottomLeftRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
  },
  streamingLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 3,
  },
  bubbleText: {
    fontSize: 14.5,
    lineHeight: 20.5,
  },
  composerWrap: {
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  charCount: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'right',
    marginBottom: 4,
    marginRight: 6,
    fontVariant: ['tabular-nums'],
  },
  composerPill: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
  },
  input: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    maxHeight: 96,
    paddingTop: Platform.OS === 'ios' ? 5 : 4,
    paddingBottom: Platform.OS === 'ios' ? 5 : 4,
  },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
