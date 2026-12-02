import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BlurView } from 'expo-blur';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  Check,
  ChevronDown,
  HelpCircle,
  Layers,
  Mic,
  MicOff,
  PhoneOff,
  SkipForward,
  Wand2,
  X,
  Zap,
} from 'lucide-react-native';

import { API_BASE_URL, DeckProgress, TutorVibe } from '@/api/client';
import { LiveVisual, VisualCard } from '@/components/session/VisualCard';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { SpringButton } from '@/components/ui/SpringButton';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';
import { VekoAudio } from '../../modules/veko-audio';

// Pure JS base64 <-> Uint8Array helpers (no external polyfill required)
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function uint8ToBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;
    const triplet = (a << 16) | (b << 8) | c;
    out += B64_CHARS[(triplet >> 18) & 63];
    out += B64_CHARS[(triplet >> 12) & 63];
    out += i + 1 < len ? B64_CHARS[(triplet >> 6) & 63] : '=';
    out += i + 2 < len ? B64_CHARS[triplet & 63] : '=';
  }
  return out;
}

function base64ToUint8(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const len = clean.length;
  const outLen = Math.floor((len * 3) / 4);
  const out = new Uint8Array(outLen);
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const e1 = B64_CHARS.indexOf(clean[i]);
    const e2 = B64_CHARS.indexOf(clean[i + 1]);
    const e3 = i + 2 < len ? B64_CHARS.indexOf(clean[i + 2]) : 0;
    const e4 = i + 3 < len ? B64_CHARS.indexOf(clean[i + 3]) : 0;
    const triplet = (e1 << 18) | (e2 << 12) | (e3 << 6) | e4;
    if (p < outLen) out[p++] = (triplet >> 16) & 255;
    if (p < outLen) out[p++] = (triplet >> 8) & 255;
    if (p < outLen) out[p++] = triplet & 255;
  }
  return out;
}

interface ScoreState {
  answered: number;
  correct: number;
  total_questions: number;
  readiness_pct: number;
  verdict: string;
}

export default function VoiceSessionScreen() {
  const { id, vibe: rawVibe, title: rawTitle } = useLocalSearchParams<{
    id: string;
    vibe?: string;
    title?: string;
  }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { token } = useAuth();

  const vibe = (rawVibe as TutorVibe) || 'chill';
  const [status, setStatus] = useState<'connecting' | 'live' | 'ended' | 'error'>('connecting');
  const [statusNote, setStatusNote] = useState('Connecting to Veko...');
  const [muted, setMuted] = useState(false);
  const [vekoSpeaking, setVekoSpeaking] = useState(false);
  const [vekoCaption, setVekoCaption] = useState('');
  const [userCaption, setUserCaption] = useState('');
  const [progress, setProgress] = useState<DeckProgress | null>(null);
  const [score, setScore] = useState<ScoreState>({
    answered: 0,
    correct: 0,
    total_questions: 0,
    readiness_pct: 0,
    verdict: 'Warming Up',
  });
  const [visual, setVisual] = useState<LiveVisual | null>(null);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [showVerdict, setShowVerdict] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const speakTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const micLevel = useSharedValue(0);

  const micRingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + micLevel.value * 0.45 }],
    opacity: 0.14 + micLevel.value * 0.32,
  }));

  const sendEvent = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const cleanup = useCallback(async () => {
    if (speakTimerRef.current) clearTimeout(speakTimerRef.current);
    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;
    await VekoAudio.stop().catch(() => {});
  }, []);

  useEffect(() => {
    let mounted = true;
    let sub: { remove: () => void } | null = null;

    const startSession = async () => {
      if (!VekoAudio.isAvailable) {
        setStatus('error');
        setStatusNote(
          'Live voice requires the Veko Custom Dev Build (Expo Go does not support raw 16kHz/24kHz PCM streaming).'
        );
        return;
      }

      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: 'Microphone Permission',
            message: 'Veko needs your microphone for live back-and-forth voice study sessions.',
            buttonPositive: 'Allow',
          }
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          setStatus('error');
          setStatusNote('Microphone permission was denied. Enable it in Settings to talk to Veko.');
          return;
        }
      }

      try {
        await VekoAudio.start(16000, 24000);
      } catch (err) {
        if (!mounted) return;
        setStatus('error');
        setStatusNote(err instanceof Error ? err.message : 'Could not start microphone.');
        return;
      }

      const wsBase = API_BASE_URL.replace(/^http/i, 'ws');
      const params = new URLSearchParams({
        deck_id: String(id || ''),
        vibe,
        mode: 'study',
      });
      if (token) params.set('token', token);

      const ws = new WebSocket(`${wsBase}/ws/study-session?${params.toString()}`);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      sub = VekoAudio.addAudioChunkListener((ev) => {
        micLevel.value = withTiming(Math.min(1, ev.rms * 6.5), { duration: 90 });
        if (ws.readyState === WebSocket.OPEN && ev.base64) {
          const bytes = base64ToUint8(ev.base64);
          ws.send(bytes.buffer as ArrayBuffer);
        }
      });

      ws.onopen = () => {
        if (!mounted) return;
        setStatusNote('Waking up Veko...');
      };

      ws.onmessage = (event) => {
        if (!mounted) return;
        if (event.data instanceof ArrayBuffer) {
          const b64 = uint8ToBase64(new Uint8Array(event.data));
          VekoAudio.playPcmBase64(b64);
          setVekoSpeaking(true);
          if (speakTimerRef.current) clearTimeout(speakTimerRef.current);
          speakTimerRef.current = setTimeout(() => setVekoSpeaking(false), 650);
          return;
        }

        if (typeof event.data !== 'string') return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ready') {
            setStatus('live');
            setStatusNote('Listening');
            if (msg.progress) setProgress(msg.progress);
            if (msg.score) setScore(msg.score);
            ws.send(JSON.stringify({ type: 'start' }));
          } else if (msg.type === 'transcript') {
            if (msg.role === 'veko' && msg.text) {
              setVekoCaption((prev) =>
                msg.finished ? msg.text : prev.length > 260 ? msg.text : `${prev}${msg.text}`
              );
            } else if (msg.role === 'user' && msg.text) {
              setUserCaption(msg.text);
              setVekoCaption('');
            }
          } else if (msg.type === 'interrupted') {
            VekoAudio.flushPlayback();
            setVekoSpeaking(false);
          } else if (msg.type === 'deck_progress' && msg.progress) {
            setProgress(msg.progress);
          } else if (msg.type === 'score_update' && msg.score) {
            setScore(msg.score);
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          } else if (msg.type === 'visual') {
            setVisual({
              kind: msg.kind || 'card',
              title: msg.title || 'Visual',
              content: msg.content || '',
              language: msg.language,
              page_number: msg.page_number,
              page_url: msg.page_url,
            });
            Haptics.selectionAsync().catch(() => {});
          } else if (msg.type === 'error') {
            setStatus('error');
            setStatusNote(msg.message || 'Voice session error.');
          }
        } catch {
          // ignore non-json
        }
      };

      ws.onerror = () => {
        if (!mounted) return;
        setStatus('error');
        setStatusNote('Lost connection to Veko. Check your internet and try again.');
      };

      ws.onclose = () => {
        if (!mounted) return;
        setVekoSpeaking(false);
      };
    };

    startSession();

    return () => {
      mounted = false;
      sub?.remove();
      cleanup();
    };
  }, [cleanup, id, micLevel, token, vibe]);

  const handleToggleMute = () => {
    Haptics.selectionAsync().catch(() => {});
    setMuted((prev) => {
      const next = !prev;
      VekoAudio.setMuted(next);
      return next;
    });
  };

  const handleEndCall = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    sendEvent({ type: 'end' });
    await cleanup();
    if (score.answered > 0) {
      setShowVerdict(true);
    } else {
      router.back();
    }
  };

  const handleControl = (type: string) => {
    Haptics.selectionAsync().catch(() => {});
    VekoAudio.flushPlayback();
    if (type === 'quiz_now') {
      sendEvent({
        type: 'text',
        text: '(The student tapped Quiz Me. Shift immediately into rapid-fire active recall questions on this deck.)',
      });
    } else {
      sendEvent({ type });
    }
  };

  const handleJumpSection = (sectionIndex: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSectionsOpen(false);
    VekoAudio.flushPlayback();
    sendEvent({ type: 'jump_section', section_index: sectionIndex });
  };

  if (showVerdict) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <Animated.View entering={FadeIn.duration(280)} style={styles.verdictWrap}>
          <VekoCompanion mood={vibe as VekoMood} size={96} speaking={false} />
          <Text style={[styles.verdictEyebrow, { color: colors.accent }]}>SESSION COMPLETE</Text>
          <Text style={[styles.verdictTitle, { color: colors.ink }]}>{score.verdict}</Text>
          <GroupedCard style={styles.verdictCard}>
            <View style={styles.verdictRow}>
              <ProgressRing progress={score.readiness_pct} size={66} strokeWidth={6} />
              <View style={styles.flex}>
                <Text style={[styles.verdictScoreHeadline, { color: colors.ink }]}>
                  {score.correct} / {score.answered} nailed
                </Text>
                <Text style={[styles.verdictScoreSub, { color: colors.inkSecondary }]}>
                  {rawTitle || 'Study Deck'} · {progress?.completion_pct || 0}% covered
                </Text>
              </View>
            </View>
          </GroupedCard>
          <SpringButton
            label="Back to Study Desk"
            onPress={() => router.back()}
            style={styles.verdictBtn}
          />
        </Animated.View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      {/* Top Bar: Progress Pill + Readiness Score */}
      <View style={styles.topBar}>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setSectionsOpen(true);
          }}
          style={[styles.topPill, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Layers size={14} color={colors.accent} strokeWidth={2.1} />
          <Text style={[styles.topPillText, { color: colors.ink }]} numberOfLines={1}>
            {progress && progress.total_sections > 0
              ? `Part ${progress.current_section || 1}/${progress.total_sections} · ${progress.completion_pct}%`
              : rawTitle || 'Study Session'}
          </Text>
          <ChevronDown size={14} color={colors.inkTertiary} strokeWidth={2} />
        </Pressable>

        {score.answered > 0 ? (
          <View style={[styles.scorePill, { backgroundColor: colors.accentSoft }]}>
            <Text style={[styles.scorePillText, { color: colors.accent }]}>
              {score.readiness_pct}% · {score.verdict}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Center Stage: Reactive Veko Companion + Live Captions */}
      <View style={styles.stage}>
        <View style={styles.orbAnchor}>
          <Animated.View
            style={[
              styles.micRing,
              { backgroundColor: colors.accent },
              micRingStyle,
            ]}
          />
          <VekoCompanion mood={vibe as VekoMood} size={118} speaking={vekoSpeaking} />
        </View>

        <Text style={[styles.liveState, { color: status === 'error' ? colors.danger : colors.accent }]}>
          {status === 'live'
            ? muted
              ? 'MUTED'
              : vekoSpeaking
              ? 'VEKO IS SPEAKING'
              : 'LISTENING'
            : statusNote.toUpperCase()}
        </Text>

        {status === 'error' ? (
          <View style={styles.errorBox}>
            <Text style={[styles.errorText, { color: colors.inkSecondary }]}>{statusNote}</Text>
            <SpringButton label="Go Back" onPress={() => router.back()} style={{ marginTop: 18 }} />
          </View>
        ) : (
          <View style={styles.captionWrap}>
            {vekoCaption ? (
              <Text style={[styles.vekoCaption, { color: colors.ink }]} numberOfLines={4}>
                {vekoCaption}
              </Text>
            ) : (
              <Text style={[styles.vekoPlaceholder, { color: colors.inkTertiary }]}>
                Just talk naturally — interrupt anytime.
              </Text>
            )}
            {userCaption ? (
              <Text style={[styles.userCaption, { color: colors.inkSecondary }]} numberOfLines={2}>
                You: “{userCaption}”
              </Text>
            ) : null}
          </View>
        )}
      </View>

      {/* Slide-Up Visual Card (Mermaid Diagram / Code / Formula / PDF Page) */}
      {visual ? (
        <VisualCard visual={visual} token={token} onDismiss={() => setVisual(null)} />
      ) : null}

      {/* Quick In-Call Action Pills */}
      {status === 'live' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickRow}
          style={styles.quickScroll}
        >
          <Pressable
            onPress={() => handleControl('simpler')}
            style={[styles.quickPill, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Wand2 size={13} color={colors.accent} strokeWidth={2} />
            <Text style={[styles.quickText, { color: colors.ink }]}>Simpler</Text>
          </Pressable>
          <Pressable
            onPress={() => handleControl('quiz_now')}
            style={[styles.quickPill, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Zap size={13} color={colors.accent} strokeWidth={2} />
            <Text style={[styles.quickText, { color: colors.ink }]}>Quiz Me</Text>
          </Pressable>
          <Pressable
            onPress={() => handleControl('hint')}
            style={[styles.quickPill, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <HelpCircle size={13} color={colors.accent} strokeWidth={2} />
            <Text style={[styles.quickText, { color: colors.ink }]}>Hint</Text>
          </Pressable>
          <Pressable
            onPress={() => handleControl('skip')}
            style={[styles.quickPill, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <SkipForward size={13} color={colors.accent} strokeWidth={2} />
            <Text style={[styles.quickText, { color: colors.ink }]}>Skip</Text>
          </Pressable>
        </ScrollView>
      ) : null}

      {/* Bottom FaceTime-Style Liquid Glass Call Dock */}
      <View style={styles.callDock}>
        <Pressable
          onPress={handleToggleMute}
          style={[
            styles.callBtn,
            {
              backgroundColor: muted ? colors.ink : colors.surface,
              borderColor: colors.borderStrong,
            },
          ]}
        >
          {muted ? (
            <MicOff size={24} color={colors.bg} strokeWidth={2} />
          ) : (
            <Mic size={24} color={colors.ink} strokeWidth={2} />
          )}
        </Pressable>

        <Pressable onPress={handleEndCall} style={[styles.endBtn, { backgroundColor: colors.danger }]}>
          <PhoneOff size={26} color="#FFFFFF" strokeWidth={2.2} />
        </Pressable>

        <Pressable
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setSectionsOpen(true);
          }}
          style={[styles.callBtn, { backgroundColor: colors.surface, borderColor: colors.borderStrong }]}
        >
          <Layers size={22} color={colors.ink} strokeWidth={2} />
        </Pressable>
      </View>

      {/* Sections Jump Sheet */}
      <Modal
        visible={sectionsOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSectionsOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSectionsOpen(false)} />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor:
                  colors.mode === 'dark' ? 'rgba(28, 28, 30, 0.94)' : 'rgba(242, 242, 247, 0.95)',
                borderColor: colors.borderStrong,
              },
            ]}
          >
            <BlurView intensity={90} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
            <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: colors.ink }]}>Jump to Section</Text>
              <Pressable
                onPress={() => setSectionsOpen(false)}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
              >
                <X size={15} color={colors.inkSecondary} strokeWidth={2.4} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 340 }}>
              {(progress?.sections || []).map((sec) => {
                const active = progress?.current_section === sec.index;
                const done = sec.status === 'covered' || sec.status === 'mastered';
                return (
                  <Pressable
                    key={sec.index}
                    onPress={() => handleJumpSection(sec.index)}
                    style={[
                      styles.secRow,
                      {
                        backgroundColor: active ? colors.accentSoft : colors.surface,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.secNumBadge,
                        { backgroundColor: done ? colors.accent : colors.surfaceSubtle },
                      ]}
                    >
                      {done ? (
                        <Check size={12} color={colors.accentInk} strokeWidth={2.8} />
                      ) : (
                        <Text style={[styles.secNumText, { color: colors.ink }]}>{sec.index}</Text>
                      )}
                    </View>
                    <Text style={[styles.secRowTitle, { color: colors.ink }]} numberOfLines={1}>
                      {sec.title}
                    </Text>
                  </Pressable>
                );
              })}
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 8,
    gap: 10,
  },
  topPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: '64%',
  },
  topPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  scorePill: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  scorePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
  },
  orbAnchor: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  micRing: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
  },
  liveState: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginTop: 8,
    marginBottom: 14,
  },
  captionWrap: {
    alignItems: 'center',
    gap: 10,
    minHeight: 88,
  },
  vekoCaption: {
    fontSize: 19,
    fontWeight: '600',
    letterSpacing: -0.35,
    lineHeight: 26,
    textAlign: 'center',
  },
  vekoPlaceholder: {
    fontSize: 15,
    textAlign: 'center',
  },
  userCaption: {
    fontSize: 13.5,
    fontStyle: 'italic',
    textAlign: 'center',
  },
  errorBox: {
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  errorText: {
    fontSize: 14.5,
    textAlign: 'center',
    lineHeight: 21,
  },
  quickScroll: {
    maxHeight: 48,
    marginBottom: 14,
  },
  quickRow: {
    paddingHorizontal: 20,
    gap: 9,
    alignItems: 'center',
  },
  quickPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  quickText: {
    fontSize: 13,
    fontWeight: '600',
  },
  callDock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingBottom: 22,
    paddingTop: 6,
  },
  callBtn: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Verdict
  verdictWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  verdictEyebrow: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: 10,
  },
  verdictTitle: {
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.8,
    marginTop: 4,
    marginBottom: 22,
  },
  verdictCard: {
    width: '100%',
    padding: 18,
  },
  verdictRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  verdictScoreHeadline: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  verdictScoreSub: {
    fontSize: 13.5,
    marginTop: 3,
  },
  verdictBtn: {
    width: '100%',
    marginTop: 24,
  },

  // Sections sheet
  sheetBackdrop: {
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
    paddingBottom: 32,
    overflow: 'hidden',
  },
  handle: {
    width: 36,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
  },
  secNumBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secNumText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  secRowTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
});
