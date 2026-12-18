import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Keyboard,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BlurView } from 'expo-blur';
import Animated, {
  FadeIn,
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  BookOpen,
  Captions,
  Check,
  ChevronDown,
  Clock,
  GitBranch,
  HelpCircle,
  Layers,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  SkipForward,
  Volume2,
  Wand2,
  X,
  Zap,
} from 'lucide-react-native';

import {
  api,
  API_BASE_URL,
  DeckProgress,
  QuizAttemptLog,
  SectionSessionReport,
  StudyDeck,
  TranscriptTurn,
  TutorVibe,
} from '@/api/client';
import { MiniWaveform } from '@/components/onboarding/MiniWaveform';
import { ActiveQuizCard, QuizCard } from '@/components/session/QuizCard';
import { InCallChatMessage, InCallChatSheet } from '@/components/session/InCallChatSheet';
import { SectionRecapContent } from '@/components/session/SectionRecapSheet';
import { LiveVisual, VisualCard } from '@/components/session/VisualCard';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { ConfettiBurst } from '@/components/ui/ConfettiBurst';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { SpringButton } from '@/components/ui/SpringButton';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { useAuth } from '@/context/AuthContext';
import { useSubscription } from '@/context/SubscriptionContext';
import {
  cancelUnstudiedDeckReminder,
  cancelVoiceReadyReminder,
  scheduleVoiceReadyReminder,
} from '@/services/notifications';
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

function findActivePointIndex(points: string[], caption: string): number {
  if (!points.length || !caption.trim()) return 0;
  const words = caption
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3);
  if (!words.length) return 0;

  let bestIdx = 0;
  let bestScore = 0;
  points.forEach((pt, idx) => {
    const low = pt.toLowerCase();
    let score = 0;
    for (const w of words) {
      if (low.includes(w)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });
  return bestScore > 0 ? bestIdx : 0;
}

function formatReturnTime(iso: string | null): string {
  if (!iso) return 'shortly';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return 'shortly';
    const now = new Date();
    const sameDay =
      dt.getFullYear() === now.getFullYear() &&
      dt.getMonth() === now.getMonth() &&
      dt.getDate() === now.getDate();
    const timeStr = dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (sameDay) return `at ${timeStr}`;
    const dayStr = dt.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    return `on ${dayStr} at ${timeStr}`;
  } catch {
    return 'shortly';
  }
}

type EndReason =
  | 'wrap_up'
  | 'feedback_skipped'
  | 'coach'
  | 'idle'
  | 'too_short'
  | 'unavailable'
  | 'trial_exhausted'
  | 'window_cooldown'
  | 'pool_exhausted'
  | null;

interface WrapUpTarget {
  secIdx: number;
  turns: TranscriptTurn[];
  quizLog: QuizAttemptLog[];
  sectionSec: number;
}

const MIC_EXPLAINED_KEY = 'veko_mic_explained_v1';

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
  const { height: screenHeight } = useWindowDimensions();
  const isCompactScreen = screenHeight < 760;
  const { token } = useAuth();
  const { entitlement, refreshEntitlement, plans } = useSubscription();

  const vibe = (rawVibe as TutorVibe) || 'chill';
  const [deck, setDeck] = useState<StudyDeck | null>(null);
  const [status, setStatus] = useState<'connecting' | 'live' | 'ended' | 'error'>('connecting');
  const [statusNote, setStatusNote] = useState('Connecting to Veko...');
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [isHoldingToTalk, setIsHoldingToTalk] = useState(false);
  const [confettiKey, setConfettiKey] = useState(0);
  const [chapterToast, setChapterToast] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [vekoSpeaking, setVekoSpeaking] = useState(false);
  const [vekoCaption, setVekoCaption] = useState('');
  const [progress, setProgress] = useState<DeckProgress | null>(null);
  const [activeSectionIdx, setActiveSectionIdx] = useState(1);
  const [score, setScore] = useState<ScoreState>({
    answered: 0,
    correct: 0,
    total_questions: 0,
    readiness_pct: 0,
    verdict: 'Warming Up',
  });
  const [visual, setVisual] = useState<LiveVisual | null>(null);
  const [quizCard, setQuizCard] = useState<ActiveQuizCard | null>(null);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<InCallChatMessage[]>([]);
  const [streamingVekoText, setStreamingVekoText] = useState('');
  const [unreadChat, setUnreadChat] = useState(false);

  // Post-session AI Coach Report & Fallback state
  const [endReason, setEndReason] = useState<EndReason>(null);
  const [voiceReturnsAt, setVoiceReturnsAt] = useState<string | null>(null);
  const [usageWarningSec, setUsageWarningSec] = useState<number | null>(null);
  const [quotaWrappingUp, setQuotaWrappingUp] = useState<{
    reason: 'trial_exhausted' | 'window_cooldown' | 'pool_exhausted';
    returnsAt: string | null;
  } | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [coachReport, setCoachReport] = useState<SectionSessionReport | null>(null);
  const [sessionKey, setSessionKey] = useState(0);
  const [micConsentState, setMicConsentState] = useState<'checking' | 'needs_prompt' | 'granted'>(
    'checking'
  );

  // Show plain-English microphone explanation once before the first real session triggers OS permission
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (Platform.OS === 'android') {
          const already = await PermissionsAndroid.check(
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
          ).catch(() => false);
          if (already) {
            if (active) setMicConsentState('granted');
            return;
          }
        }
        const seen = await SecureStore.getItemAsync(MIC_EXPLAINED_KEY).catch(() => null);
        if (active) {
          setMicConsentState(seen === '1' ? 'granted' : 'needs_prompt');
        }
      } catch {
        if (active) setMicConsentState('needs_prompt');
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const wsRef = useRef<WebSocket | null>(null);
  const captionScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const speakTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trialNavTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pttReleaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressAudioTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chapterToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressIncomingAudioRef = useRef<boolean>(false);
  const holdingToTalkRef = useRef<boolean>(false);
  const holdStartedAtRef = useRef<number>(0);
  const mutedBeforeHoldRef = useRef<boolean>(false);
  const celebratedSectionsRef = useRef<Set<number>>(new Set());
  const reconnectAttemptsRef = useRef<number>(0);
  const hasConnectedOnceRef = useRef<boolean>(false);
  const intentionalCloseRef = useRef<boolean>(false);
  const statusRef = useRef<'connecting' | 'live' | 'ended' | 'error'>('connecting');
  const endReasonRef = useRef<EndReason>(null);
  const speakerOnRef = useRef<boolean>(true);
  const activeSectionRef = useRef<number>(1);
  const transcriptBySectionRef = useRef<Record<number, TranscriptTurn[]>>({});
  const quizLogBySectionRef = useRef<Record<number, QuizAttemptLog[]>>({});
  const sectionDurationSecRef = useRef<Record<number, number>>({});
  const studiedOrderRef = useRef<number[]>([]);
  const sectionStartedAtRef = useRef<number>(Date.now());
  const sessionStartedAtRef = useRef<number>(Date.now());
  const pendingVekoTurnRef = useRef<string>('');
  const chatOpenRef = useRef<boolean>(false);
  const hasUsedChatRef = useRef<boolean>(false);
  const chatSeqRef = useRef<number>(1);
  const sentChatIdsRef = useRef<Set<string>>(new Set());
  const wrapUpTargetRef = useRef<WrapUpTarget | null>(null);
  const deckRef = useRef<StudyDeck | null>(null);
  const entitlementRef = useRef(entitlement);
  const refreshEntitlementRef = useRef(refreshEntitlement);
  const micLevel = useSharedValue(0);

  useEffect(() => {
    deckRef.current = deck;
  }, [deck]);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
  }, [chatOpen]);

  useEffect(() => {
    entitlementRef.current = entitlement;
  }, [entitlement]);

  useEffect(() => {
    refreshEntitlementRef.current = refreshEntitlement;
  }, [refreshEntitlement]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    endReasonRef.current = endReason;
  }, [endReason]);

  const micRingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + micLevel.value * 0.4 }],
    opacity: 0.14 + micLevel.value * 0.34,
  }));

  // Load full deck for Interactive Live Study Board
  useEffect(() => {
    if (!token || !id) return;
    api
      .getDeck(token, String(id))
      .then((d) => setDeck(d))
      .catch(() => {});
  }, [id, token]);

  const appendTurn = useCallback((secIdx: number, role: 'user' | 'veko', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const prevList = transcriptBySectionRef.current[secIdx] || [];
    const last = prevList[prevList.length - 1];
    let nextList: TranscriptTurn[];
    if (last && last.role === role) {
      // Merge streaming fragments of the same turn cleanly
      const merged =
        clean.startsWith(last.text) || clean.length > last.text.length + 12
          ? clean
          : `${last.text} ${clean}`.trim();
      nextList = [...prevList.slice(0, -1), { role, text: merged }];
    } else {
      nextList = [...prevList, { role, text: clean }];
    }
    transcriptBySectionRef.current[secIdx] = nextList;
  }, []);

  const pushChatMessage = useCallback(
    (role: 'user' | 'veko', text: string, opts?: { id?: string; via?: 'voice' | 'chat' }) => {
      const clean = text.trim();
      if (!clean) return;
      const msgId = opts?.id || `${role}-${Date.now()}-${chatSeqRef.current++}`;
      setChatMessages((prev) => {
        const next = [...prev, { id: msgId, role, text: clean, via: opts?.via }];
        return next.length > 100 ? next.slice(next.length - 100) : next;
      });
      if (role === 'veko' && !chatOpenRef.current && hasUsedChatRef.current) {
        setUnreadChat(true);
      }
    },
    []
  );

  const markSectionActivity = useCallback((secIdx: number) => {
    const order = studiedOrderRef.current.filter((n) => n !== secIdx);
    order.push(secIdx);
    studiedOrderRef.current = order;
  }, []);

  const recordQuizAttempt = useCallback((secIdx: number, attempt: QuizAttemptLog) => {
    if (!attempt?.question_id) return;
    const prev = quizLogBySectionRef.current[secIdx] || [];
    if (prev.some((item) => item.question_id === attempt.question_id)) return;
    quizLogBySectionRef.current[secIdx] = [...prev, attempt];
    markSectionActivity(secIdx);
  }, [markSectionActivity]);

  const sendEvent = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const triggerChapterCelebration = useCallback((sectionIdx: number, subtitle?: string) => {
    if (celebratedSectionsRef.current.has(sectionIdx)) return;
    celebratedSectionsRef.current.add(sectionIdx);
    setConfettiKey((k) => k + 1);
    const label = subtitle ? `Chapter ${sectionIdx} Complete · ${subtitle}` : `Chapter ${sectionIdx} Complete!`;
    setChapterToast(label);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setTimeout(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }, 180);
    if (chapterToastTimerRef.current) clearTimeout(chapterToastTimerRef.current);
    chapterToastTimerRef.current = setTimeout(() => {
      setChapterToast(null);
    }, 3600);
  }, []);

  const cleanup = useCallback(async () => {
    if (speakTimerRef.current) clearTimeout(speakTimerRef.current);
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    if (trialNavTimerRef.current) clearTimeout(trialNavTimerRef.current);
    if (pttReleaseTimerRef.current) clearTimeout(pttReleaseTimerRef.current);
    if (suppressAudioTimerRef.current) clearTimeout(suppressAudioTimerRef.current);
    if (chapterToastTimerRef.current) clearTimeout(chapterToastTimerRef.current);
    suppressIncomingAudioRef.current = false;
    holdingToTalkRef.current = false;
    setIsHoldingToTalk(false);
    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;
    await VekoAudio.stop().catch(() => {});
  }, []);

  const runCoachFeedback = useCallback(
    async (target: WrapUpTarget | null) => {
      if (!target || !token || !id) {
        setEndReason('unavailable');
        return;
      }
      setEndReason('coach');
      setSummarizing(true);
      const secObj = deckRef.current?.sections?.[target.secIdx - 1];
      try {
        const report = await api.summarizeSectionSession(token, String(id), {
          section_index: target.secIdx,
          section_title: secObj?.title || `Section ${target.secIdx}`,
          vibe,
          duration_seconds: Math.max(60, target.sectionSec),
          transcript: target.turns,
          quiz_log: target.quizLog,
        });
        setCoachReport(report);
      } catch {
        setEndReason('unavailable');
      } finally {
        setSummarizing(false);
      }
    },
    [id, token, vibe]
  );

  const finalizeSessionEnd = useCallback(
    (feedbackMode: 'ask' | 'include' | 'skip') => {
      // Flush any streaming Veko text into the active section transcript
      if (pendingVekoTurnRef.current.trim()) {
        appendTurn(activeSectionRef.current, 'veko', pendingVekoTurnRef.current);
        pendingVekoTurnRef.current = '';
      }

      const currentSec = activeSectionRef.current;
      const elapsedCurrent = Math.max(
        0,
        Math.round((Date.now() - sectionStartedAtRef.current) / 1000)
      );
      sectionDurationSecRef.current[currentSec] =
        (sectionDurationSecRef.current[currentSec] || 0) + elapsedCurrent;

      const totalSec = Math.round((Date.now() - sessionStartedAtRef.current) / 1000);

      // Voice shortcut: user explicitly asked for no feedback
      if (feedbackMode === 'skip') {
        wrapUpTargetRef.current = null;
        setEndReason('feedback_skipped');
        return;
      }

      // Preserve tokens: skip Coach Review if call lasted under 60 seconds
      if (totalSec < 60) {
        wrapUpTargetRef.current = null;
        setEndReason('too_short');
        return;
      }

      // Earlier chapters were already reviewed quietly in the background by the backend on
      // transition. For the end-of-call Coach Review screen, pick the active section if it had
      // real study activity; otherwise fall back to the most recent studied chapter.
      const hasActivity = (idx: number) =>
        (transcriptBySectionRef.current[idx]?.length || 0) >= 2 ||
        (quizLogBySectionRef.current[idx]?.length || 0) > 0;

      let secIdx = currentSec;
      if (!hasActivity(currentSec)) {
        const recentStudied = [...studiedOrderRef.current]
          .reverse()
          .find((idx) => hasActivity(idx));
        if (recentStudied) {
          secIdx = recentStudied;
          setActiveSectionIdx(recentStudied);
        }
      }

      const turns = transcriptBySectionRef.current[secIdx] || [];
      const quizLog = quizLogBySectionRef.current[secIdx] || [];
      const sectionSec = sectionDurationSecRef.current[secIdx] || totalSec;

      if (!token || !id || (turns.length === 0 && quizLog.length === 0)) {
        wrapUpTargetRef.current = null;
        setEndReason('unavailable');
        return;
      }

      const target: WrapUpTarget = { secIdx, turns, quizLog, sectionSec };
      wrapUpTargetRef.current = target;

      if (feedbackMode === 'include') {
        runCoachFeedback(target);
        return;
      }

      // Default 1-tap Wrap-Up screen ("Get Coach Feedback" primary / "Skip & Save" secondary)
      setEndReason('wrap_up');
    },
    [appendTurn, id, runCoachFeedback, token]
  );

  // Restore connection & active quiz card automatically when returning from background
  // Only after the session has connected at least once so OS mic permission prompts
  // (which transition AppState inactive -> active) never spawn a duplicate WebSocket.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      if (!hasConnectedOnceRef.current) return;
      if (intentionalCloseRef.current || endReasonRef.current) return;
      const ws = wsRef.current;
      if (!ws || (ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING)) {
        reconnectAttemptsRef.current = 0;
        setStatus('connecting');
        setStatusNote('Reconnecting to Veko...');
        setSessionKey((k) => k + 1);
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (micConsentState !== 'granted') return;
    let mountedRef = { current: true };
    let mounted = true;
    let sub: { remove: () => void } | null = null;
    let debugSub: { remove: () => void } | null = null;
    let playbackSub: { remove: () => void } | null = null;
    let nativePlaybackControlled = false;

    const startSession = async () => {
      const tStart = Date.now();
      if (!VekoAudio.isAvailable) {
        setStatus('error');
        setStatusNote(
          'Live voice requires the Veko Custom Dev Build (Expo Go does not support raw 16kHz/24kHz PCM streaming).'
        );
        return;
      }

      // Instant cached entitlement check (0ms). The backend WebSocket still enforces
      // entitlement authoritatively on connect, so we don't block startup on an extra HTTP round-trip.
      if (!hasConnectedOnceRef.current && token) {
        const cachedEnt = entitlementRef.current;
        if (cachedEnt && !cachedEnt.can_start_voice) {
          intentionalCloseRef.current = true;
          if (
            cachedEnt.block_reason === 'window_cooldown' ||
            cachedEnt.block_reason === 'pool_exhausted'
          ) {
            setVoiceReturnsAt(cachedEnt.voice_returns_at);
            setStatus('ended');
            setEndReason(cachedEnt.block_reason);
            scheduleVoiceReadyReminder({
              returnsAtIso: cachedEnt.voice_returns_at,
              reason: cachedEnt.block_reason,
              vibe,
              deckId: String(id || ''),
              deckTitle: rawTitle || '',
              authToken: token,
            }).catch(() => {});
            return;
          }
          router.replace({
            pathname: '/paywall',
            params: {
              source: 'gate',
              vibe,
              resumeDeckId: String(id || ''),
              resumeTitle: rawTitle || '',
            },
          });
          return;
        }
        // Keep cached entitlement fresh quietly in the background
        refreshEntitlementRef.current().catch(() => {});
      }

      if (Platform.OS === 'android') {
        const alreadyGranted = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
        ).catch(() => false);
        if (!alreadyGranted) {
          const granted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
            {
              title: 'Microphone Permission',
              message: 'Veko needs your microphone for live back-and-forth voice study sessions.',
              buttonPositive: 'Allow',
            }
          );
          if (!mounted) return;
          if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
            setStatus('error');
            setStatusNote('Microphone permission was denied. Enable it in Settings to talk to Veko.');
            return;
          }
        }
      }

      // Boot native iOS/Android audio AND open the WebSocket IN PARALLEL so startup takes ~2-4s.
      // Any PCM audio arriving before native playback finishes booting is queued and flushed in order.
      let audioReady = false;
      let loggedFirstAudio = false;
      const pendingPcmQueue: string[] = [];

      debugSub = VekoAudio.addDebugListener((ev) => {
        if (__DEV__) {
          console.log('[VekoAudio]', ev.message);
        }
      });
      playbackSub = VekoAudio.addPlaybackStateListener((ev) => {
        if (!mountedRef.current) return;
        nativePlaybackControlled = true;
        if (speakTimerRef.current) {
          clearTimeout(speakTimerRef.current);
          speakTimerRef.current = null;
        }
        setVekoSpeaking(Boolean(ev.playing));
      });
      VekoAudio.setSpeakerphone(speakerOnRef.current);
      const audioStartPromise = VekoAudio.start(16000, 24000);

      const wsBase = API_BASE_URL.replace(/^http/i, 'ws');
      const params = new URLSearchParams({
        deck_id: String(id || ''),
        vibe,
      });
      if (token) params.set('token', token);

      const ws = new WebSocket(`${wsBase}/ws/study-session?${params.toString()}`);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      audioStartPromise
        .then(() => {
          if (!mounted || intentionalCloseRef.current) {
            VekoAudio.stop().catch(() => {});
            return;
          }
          audioReady = true;
          if (__DEV__) {
            console.log(`[VekoVoice] audio_ready_ms=${Date.now() - tStart} queued=${pendingPcmQueue.length}`);
          }
          if (pendingPcmQueue.length > 0 && !holdingToTalkRef.current && !suppressIncomingAudioRef.current) {
            const batch = pendingPcmQueue.splice(0, pendingPcmQueue.length);
            for (const b64 of batch) {
              VekoAudio.playPcmBase64(b64);
            }
          } else {
            pendingPcmQueue.length = 0;
          }
        })
        .catch((err) => {
          if (!mounted) return;
          try {
            ws.close();
          } catch {}
          setStatus('error');
          setStatusNote(err instanceof Error ? err.message : 'Could not start microphone.');
        });

      sub = VekoAudio.addAudioChunkListener((ev) => {
        micLevel.value = withTiming(Math.min(1, ev.rms * 7.5), { duration: 90 });
        if (ws.readyState === WebSocket.OPEN && ev.base64) {
          // Send raw hardware-AEC/NS 16kHz PCM directly (no JS noise gate clipping speech!)
          const pcm = base64ToUint8(ev.base64);
          ws.send(pcm.buffer as ArrayBuffer);
        }
      });

      ws.onopen = () => {
        if (!mounted) return;
        setStatusNote('Waking up Veko...');
      };

      ws.onmessage = (event) => {
        if (!mounted) return;
        if (event.data instanceof ArrayBuffer) {
          // Drop any stale in-flight chunks from a canceled Veko turn while the user is holding to talk or interrupting
          if (holdingToTalkRef.current || suppressIncomingAudioRef.current) {
            return;
          }
          const b64 = uint8ToBase64(new Uint8Array(event.data));
          if (!loggedFirstAudio) {
            loggedFirstAudio = true;
            if (__DEV__) {
              console.log(`[VekoVoice] first_audio_ms=${Date.now() - tStart} audioReady=${audioReady}`);
            }
          }
          if (audioReady) {
            VekoAudio.playPcmBase64(b64);
          } else if (pendingPcmQueue.length < 160) {
            pendingPcmQueue.push(b64);
          }
          setVekoSpeaking(true);
          if (!nativePlaybackControlled) {
            if (speakTimerRef.current) clearTimeout(speakTimerRef.current);
            speakTimerRef.current = setTimeout(() => setVekoSpeaking(false), 600);
          }
          return;
        }

        if (typeof event.data !== 'string') return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ready') {
            if (__DEV__) {
              console.log(`[VekoVoice] ready_ms=${Date.now() - tStart}`);
            }
            reconnectAttemptsRef.current = 0;
            setStatus('live');
            setStatusNote('Listening');
            cancelUnstudiedDeckReminder(String(id || '')).catch(() => {});
            cancelVoiceReadyReminder().catch(() => {});
            if (!hasConnectedOnceRef.current) {
              hasConnectedOnceRef.current = true;
              sessionStartedAtRef.current = Date.now();
              sectionStartedAtRef.current = Date.now();
            }
            if (msg.progress) {
              setProgress(msg.progress);
              // Seed already-completed chapters so confetti only celebrates newly finished chapters
              (msg.progress.sections || []).forEach((s: { index: number; status: string }) => {
                if (s.status === 'covered' || s.status === 'mastered') {
                  celebratedSectionsRef.current.add(s.index);
                }
              });
              const cur = msg.progress.current_section || 1;
              activeSectionRef.current = cur;
              setActiveSectionIdx(cur);
            }
            if (msg.score) setScore(msg.score);
            if (msg.quiz_attempts && typeof msg.quiz_attempts === 'object') {
              Object.entries(msg.quiz_attempts).forEach(([secKey, list]) => {
                const secNum = Number(secKey) || 1;
                if (Array.isArray(list)) {
                  (list as QuizAttemptLog[]).forEach((att) => recordQuizAttempt(secNum, att));
                }
              });
            }
            if (msg.active_quiz) {
              setVisual(null);
              setQuizCard(msg.active_quiz as ActiveQuizCard);
            }
          } else if (msg.type === 'quiz_question') {
            setVisual(null);
            setQuizCard(msg as ActiveQuizCard);
            if (chatOpenRef.current) {
              Keyboard.dismiss();
              setChatOpen(false);
            }
            Haptics.selectionAsync().catch(() => {});
          } else if (msg.type === 'quiz_reveal') {
            setQuizCard((prev) => {
              if (!prev || prev.question_id !== msg.question_id) return prev;
              return {
                ...prev,
                locked: true,
                round_correct:
                  typeof msg.round_correct === 'number' ? msg.round_correct : prev.round_correct,
                reveal: {
                  selected_index:
                    msg.selected_index !== undefined ? msg.selected_index : null,
                  correct_index:
                    typeof msg.correct_index === 'number'
                      ? msg.correct_index
                      : prev.correct_index,
                  correct: Boolean(msg.correct),
                  explanation: msg.explanation || prev.explanation,
                  via: msg.via || 'tap',
                },
              };
            });
            if (msg.via === 'voice') {
              Haptics.impactAsync(
                msg.correct ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Heavy
              ).catch(() => {});
            }
            if (msg.attempt) {
              const att = msg.attempt as QuizAttemptLog;
              recordQuizAttempt(activeSectionRef.current, att);
              if (att.via === 'tap') {
                appendTurn(
                  activeSectionRef.current,
                  'user',
                  `Quiz answer (${att.correct ? 'Right' : 'Wrong'}): ${att.student_answer}`
                );
              }
            }
          } else if (msg.type === 'quiz_round_complete') {
            setQuizCard(null);
            if (msg.passed) {
              const secIdx = Number(msg.section_index) || activeSectionRef.current;
              const pctLabel = typeof msg.pct === 'number' ? `${msg.pct}%` : undefined;
              triggerChapterCelebration(secIdx, pctLabel);
            }
          } else if (msg.type === 'quiz_clear') {
            setQuizCard(null);
          } else if (msg.type === 'usage_warning') {
            if (typeof msg.remaining_seconds === 'number') {
              setUsageWarningSec(msg.remaining_seconds);
            }
          } else if (msg.type === 'quota_wrapping_up') {
            const rawReason = String(msg.reason || 'trial_exhausted');
            const normReason =
              rawReason === 'window_cooldown' || rawReason === 'pool_exhausted'
                ? rawReason
                : 'trial_exhausted';
            setQuizCard(null);
            setVisual(null);
            setUsageWarningSec(null);
            if (chatOpenRef.current) {
              Keyboard.dismiss();
              setChatOpen(false);
            }
            setQuotaWrappingUp({
              reason: normReason,
              returnsAt: msg.voice_returns_at || null,
            });
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          } else if (msg.type === 'session_ended') {
            // Backend cleanly ended the call (ai_ended / idle / trial_exhausted / window_cooldown / pool_exhausted)
            intentionalCloseRef.current = true;
            setQuizCard(null);
            setUsageWarningSec(null);
            setQuotaWrappingUp(null);
            setChatOpen(false);
            Keyboard.dismiss();
            cleanup().catch(() => {});
            setStatus('ended');
            refreshEntitlement();
            const reason = String(msg.reason || 'idle');
            if (reason === 'superseded') {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/(tabs)');
              }
            } else if (reason === 'ai_ended') {
              const fbMode =
                msg.feedback_mode === 'skip' || msg.feedback_mode === 'include'
                  ? msg.feedback_mode
                  : 'ask';
              finalizeSessionEnd(fbMode);
            } else if (reason === 'window_cooldown' || reason === 'pool_exhausted') {
              setVoiceReturnsAt(msg.voice_returns_at || null);
              setEndReason(reason);
              scheduleVoiceReadyReminder({
                returnsAtIso: msg.voice_returns_at || null,
                reason,
                vibe,
                deckId: String(id || ''),
                deckTitle: rawTitle || '',
                authToken: token,
              }).catch(() => {});
            } else if (reason === 'trial_exhausted') {
              setEndReason('trial_exhausted');
              scheduleVoiceReadyReminder({
                returnsAtIso: msg.voice_returns_at || null,
                reason: 'trial_exhausted',
                vibe,
                deckId: String(id || ''),
                deckTitle: rawTitle || '',
                authToken: token,
              }).catch(() => {});
              // Smooth transition from end-of-session screen into Paywall (not an abrupt mid-audio jump)
              trialNavTimerRef.current = setTimeout(() => {
                if (!mounted) return;
                router.replace({
                  pathname: '/paywall',
                  params: {
                    source: 'trial_end',
                    vibe,
                    resumeDeckId: String(id || ''),
                    resumeTitle: rawTitle || '',
                  },
                });
              }, 1600);
            } else {
              setEndReason('idle');
            }
          } else if (msg.type === 'ai_transcript' && msg.text) {
            const nextText = `${pendingVekoTurnRef.current}${msg.text}`;
            pendingVekoTurnRef.current = nextText;
            const trimmed = nextText.trim();
            setVekoCaption(trimmed);
            setStreamingVekoText(trimmed);
          } else if (msg.type === 'user_transcript' && msg.text) {
            const clientId = typeof msg.client_msg_id === 'string' ? msg.client_msg_id : '';
            if (clientId && sentChatIdsRef.current.has(clientId)) {
              sentChatIdsRef.current.delete(clientId);
            } else {
              if (pendingVekoTurnRef.current.trim()) {
                const prevVeko = pendingVekoTurnRef.current.trim();
                appendTurn(activeSectionRef.current, 'veko', prevVeko);
                pushChatMessage('veko', prevVeko);
                setStreamingVekoText('');
                pendingVekoTurnRef.current = '';
              }
              appendTurn(activeSectionRef.current, 'user', msg.text);
              pushChatMessage('user', msg.text, {
                via: msg.via === 'chat' ? 'chat' : 'voice',
              });
            }
          } else if (msg.type === 'turn_complete') {
            if (!holdingToTalkRef.current) {
              suppressIncomingAudioRef.current = false;
            }
            if (pendingVekoTurnRef.current.trim()) {
              const full = pendingVekoTurnRef.current.trim();
              appendTurn(activeSectionRef.current, 'veko', full);
              pushChatMessage('veko', full);
              setVekoCaption(full);
              setStreamingVekoText('');
              pendingVekoTurnRef.current = '';
            }
          } else if (msg.type === 'transcript') {
            if (msg.role === 'veko' && msg.text) {
              if (msg.finished) {
                const full = msg.text.trim();
                pendingVekoTurnRef.current = '';
                setVekoCaption(full);
                setStreamingVekoText('');
                appendTurn(activeSectionRef.current, 'veko', full);
                pushChatMessage('veko', full);
              } else {
                const nextText =
                  pendingVekoTurnRef.current.length > 420
                    ? msg.text
                    : `${pendingVekoTurnRef.current}${msg.text}`;
                pendingVekoTurnRef.current = nextText;
                setVekoCaption(nextText);
                setStreamingVekoText(nextText.trim());
              }
            } else if (msg.role === 'user' && msg.text) {
              if (pendingVekoTurnRef.current.trim()) {
                const prevVeko = pendingVekoTurnRef.current.trim();
                appendTurn(activeSectionRef.current, 'veko', prevVeko);
                pushChatMessage('veko', prevVeko);
                setStreamingVekoText('');
                pendingVekoTurnRef.current = '';
              }
              appendTurn(activeSectionRef.current, 'user', msg.text);
              pushChatMessage('user', msg.text, { via: 'voice' });
            }
          } else if (msg.type === 'interrupted') {
            if (__DEV__) console.log('[VekoVoice] server interrupted');
            pendingPcmQueue.length = 0;
            if (!holdingToTalkRef.current) {
              suppressIncomingAudioRef.current = false;
            }
            VekoAudio.flushPlayback();
            setVekoSpeaking(false);
            if (pendingVekoTurnRef.current.trim()) {
              const partial = pendingVekoTurnRef.current.trim();
              appendTurn(activeSectionRef.current, 'veko', partial);
              pushChatMessage('veko', partial);
              setStreamingVekoText('');
              pendingVekoTurnRef.current = '';
            }
          } else if (msg.type === 'deck_progress' && msg.progress) {
            setProgress(msg.progress);
            // Celebrate if any section just transitioned to covered/mastered
            (msg.progress.sections || []).forEach((s: { index: number; status: string }) => {
              if (
                (s.status === 'covered' || s.status === 'mastered') &&
                !celebratedSectionsRef.current.has(s.index)
              ) {
                triggerChapterCelebration(s.index);
              }
            });
            const nextSec = msg.progress.current_section || 1;
            if (nextSec !== activeSectionRef.current) {
              const prevSec = activeSectionRef.current;
              if (pendingVekoTurnRef.current.trim()) {
                appendTurn(prevSec, 'veko', pendingVekoTurnRef.current);
                pendingVekoTurnRef.current = '';
              }
              const elapsed = Math.max(0, Math.round((Date.now() - sectionStartedAtRef.current) / 1000));
              sectionDurationSecRef.current[prevSec] =
                (sectionDurationSecRef.current[prevSec] || 0) + elapsed;
              if ((transcriptBySectionRef.current[prevSec]?.length || 0) > 0) {
                markSectionActivity(prevSec);
              }
              activeSectionRef.current = nextSec;
              setActiveSectionIdx(nextSec);
              sectionStartedAtRef.current = Date.now();
            }
          } else if (msg.type === 'score_update' && msg.score) {
            setScore(msg.score);
            const wasCorrect = Boolean(msg.latest?.correct);
            Haptics.impactAsync(
              wasCorrect ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Heavy
            ).catch(() => {});
          } else if (msg.type === 'visual') {
            setVisual({
              kind: msg.kind || 'card',
              title: msg.title || 'Visual',
              content: msg.content || '',
              language: msg.language,
              page_number: msg.page_number,
              page_url: msg.page_url,
            });
            if (chatOpenRef.current) {
              Keyboard.dismiss();
              setChatOpen(false);
            }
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
        if (!mounted || intentionalCloseRef.current) return;
        // Let onclose handle auto-reconnect if we were already live
        if (!hasConnectedOnceRef.current) {
          setStatus('error');
          setStatusNote('Lost connection to Veko. Check your internet and try again.');
        }
      };

      ws.onclose = (ev) => {
        if (!mounted) return;
        setVekoSpeaking(false);
        if (
          !intentionalCloseRef.current &&
          !endReasonRef.current &&
          AppState.currentState === 'active' &&
          reconnectAttemptsRef.current < 2 &&
          (hasConnectedOnceRef.current || ev?.code === 4009)
        ) {
          reconnectAttemptsRef.current += 1;
          setStatus('connecting');
          setStatusNote('Reconnecting to Veko...');
          reconnectTimerRef.current = setTimeout(() => {
            if (mounted && !intentionalCloseRef.current && !endReasonRef.current) {
              setSessionKey((k) => k + 1);
            }
          }, 1200);
          return;
        }
        if (
          !intentionalCloseRef.current &&
          !endReasonRef.current &&
          !hasConnectedOnceRef.current &&
          statusRef.current === 'connecting'
        ) {
          setStatus('error');
          setStatusNote('Could not connect to Veko. Please try again.');
        }
      };
    };

    startSession();

    return () => {
      mounted = false;
      mountedRef.current = false;
      sub?.remove();
      debugSub?.remove();
      playbackSub?.remove();
      cleanup();
    };
  }, [appendTurn, cleanup, finalizeSessionEnd, id, markSectionActivity, micConsentState, micLevel, pushChatMessage, rawTitle, recordQuizAttempt, router, sessionKey, token, triggerChapterCelebration, vibe]);

  const handleToggleMute = () => {
    Haptics.selectionAsync().catch(() => {});
    setMuted((prev) => {
      const next = !prev;
      VekoAudio.setMuted(next);
      return next;
    });
  };

  const handleTalkPressIn = () => {
    if (status !== 'live' || quotaWrappingUp) return;
    if (pttReleaseTimerRef.current) {
      clearTimeout(pttReleaseTimerRef.current);
      pttReleaseTimerRef.current = null;
    }
    if (suppressAudioTimerRef.current) {
      clearTimeout(suppressAudioTimerRef.current);
      suppressAudioTimerRef.current = null;
    }
    if (holdingToTalkRef.current) return;
    holdingToTalkRef.current = true;
    suppressIncomingAudioRef.current = true;
    holdStartedAtRef.current = Date.now();
    mutedBeforeHoldRef.current = muted;
    setIsHoldingToTalk(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    VekoAudio.flushPlayback();
    setVekoSpeaking(false);
    VekoAudio.setMuted(false);
    sendEvent({ type: 'ptt_start' });
  };

  const handleTalkPressOut = () => {
    if (!holdingToTalkRef.current) return;
    holdingToTalkRef.current = false;
    setIsHoldingToTalk(false);
    const heldMs = Date.now() - holdStartedAtRef.current;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    // Quick tap (< 260ms): Tap-to-Interrupt — stop Veko cleanly and keep mic open hands-free
    if (heldMs < 260) {
      if (mutedBeforeHoldRef.current) {
        VekoAudio.setMuted(true);
      }
      sendEvent({ type: 'interrupt' });
      // Keep dropping any trailing in-flight packets for 850ms so Render's suppress takes effect
      suppressAudioTimerRef.current = setTimeout(() => {
        suppressAudioTimerRef.current = null;
        if (!holdingToTalkRef.current) {
          suppressIncomingAudioRef.current = false;
        }
      }, 850);
      return;
    }

    // Hold-to-Talk release: keep a 320ms tail so final word isn't clipped, then commit turn & allow reply
    pttReleaseTimerRef.current = setTimeout(() => {
      pttReleaseTimerRef.current = null;
      if (holdingToTalkRef.current) return;
      if (mutedBeforeHoldRef.current) {
        VekoAudio.setMuted(true);
      }
      suppressIncomingAudioRef.current = false;
      sendEvent({ type: 'ptt_end' });
    }, 320);
  };

  const handleToggleSpeaker = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSpeakerOn((prev) => {
      const next = !prev;
      speakerOnRef.current = next;
      VekoAudio.setSpeakerphone(next);
      return next;
    });
  };

  const handleResumeSession = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    intentionalCloseRef.current = false;
    hasConnectedOnceRef.current = false;
    reconnectAttemptsRef.current = 0;
    setEndReason(null);
    setCoachReport(null);
    setQuizCard(null);
    setChatOpen(false);
    setChatMessages([]);
    setStreamingVekoText('');
    setUnreadChat(false);
    sentChatIdsRef.current.clear();
    hasUsedChatRef.current = false;
    setStatus('connecting');
    setStatusNote('Connecting to Veko...');
    setSessionKey((k) => k + 1);
  };

  const handleSelectQuizOption = useCallback(
    (questionId: string, optionIndex: number) => {
      VekoAudio.flushPlayback();
      setQuizCard((prev) => {
        if (!prev || prev.question_id !== questionId || prev.locked) return prev;
        return { ...prev, locked: true };
      });
      sendEvent({
        type: 'quiz_answer',
        question_id: questionId,
        selected_index: optionIndex,
      });
    },
    [sendEvent]
  );

  const handleEndCall = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    intentionalCloseRef.current = true;
    setQuizCard(null);
    setUsageWarningSec(null);
    setQuotaWrappingUp(null);
    setChatOpen(false);
    Keyboard.dismiss();
    sendEvent({ type: 'end' });
    await cleanup();
    setStatus('ended');
    refreshEntitlement();
    finalizeSessionEnd('ask');
  };

  const handleControl = (type: string) => {
    Haptics.selectionAsync().catch(() => {});
    VekoAudio.flushPlayback();
    if (type === 'quiz_now') {
      sendEvent({ type: 'quiz_me' });
    } else {
      sendEvent({ type });
    }
  };

  const handleToggleChat = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    setChatOpen((prev) => {
      const next = !prev;
      if (next) {
        hasUsedChatRef.current = true;
        setUnreadChat(false);
        setSectionsOpen(false);
        setNotesOpen(false);
        // Auto-mute mic in Quiet Mode so bus/library background noise never leaks in
        setMuted((wasMuted) => {
          if (!wasMuted) {
            VekoAudio.setMuted(true);
          }
          return true;
        });
      } else {
        Keyboard.dismiss();
      }
      return next;
    });
  }, []);

  const handleSendChatMessage = useCallback(
    (rawText: string) => {
      const trimmed = rawText.replace(/\s+/g, ' ').trim().slice(0, 500);
      if (!trimmed || statusRef.current !== 'live' || quotaWrappingUp) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      VekoAudio.flushPlayback();
      setVekoSpeaking(false);
      suppressIncomingAudioRef.current = false;
      if (pendingVekoTurnRef.current.trim()) {
        const partial = pendingVekoTurnRef.current.trim();
        appendTurn(activeSectionRef.current, 'veko', partial);
        pushChatMessage('veko', partial);
        setStreamingVekoText('');
        pendingVekoTurnRef.current = '';
      }
      const clientMsgId = `chat-${Date.now()}-${chatSeqRef.current++}`;
      sentChatIdsRef.current.add(clientMsgId);
      pushChatMessage('user', trimmed, { id: clientMsgId, via: 'chat' });
      appendTurn(activeSectionRef.current, 'user', trimmed);
      markSectionActivity(activeSectionRef.current);
      sendEvent({ type: 'text', text: trimmed, client_msg_id: clientMsgId });
    },
    [appendTurn, markSectionActivity, pushChatMessage, quotaWrappingUp, sendEvent]
  );

  const handleJumpSection = (sectionIndex: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSectionsOpen(false);
    if (sectionIndex !== activeSectionRef.current) {
      const prevSec = activeSectionRef.current;
      if (pendingVekoTurnRef.current.trim()) {
        appendTurn(prevSec, 'veko', pendingVekoTurnRef.current);
        pendingVekoTurnRef.current = '';
      }
      const elapsed = Math.max(0, Math.round((Date.now() - sectionStartedAtRef.current) / 1000));
      sectionDurationSecRef.current[prevSec] =
        (sectionDurationSecRef.current[prevSec] || 0) + elapsed;
      if ((transcriptBySectionRef.current[prevSec]?.length || 0) > 0) {
        markSectionActivity(prevSec);
      }
      activeSectionRef.current = sectionIndex;
      setActiveSectionIdx(sectionIndex);
      sectionStartedAtRef.current = Date.now();
    }
    VekoAudio.flushPlayback();
    sendEvent({ type: 'jump_section', section_index: sectionIndex });
  };

  const activeSection = useMemo(() => {
    if (!deck?.sections?.length) return null;
    return deck.sections[activeSectionIdx - 1] || deck.sections[0];
  }, [deck?.sections, activeSectionIdx]);

  const highlightedPointIdx = useMemo(
    () => findActivePointIndex(activeSection?.key_points || [], vekoCaption),
    [activeSection?.key_points, vekoCaption]
  );

  // Plain-English microphone explanation before triggering OS mic permission on first real session
  if (micConsentState === 'needs_prompt') {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <ScrollView
          contentContainerStyle={styles.micGateScroll}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.micGateIconWrap, { backgroundColor: colors.accentSoft }]}>
            <Mic size={34} color={colors.accent} strokeWidth={2} />
          </View>

          <Text maxFontSizeMultiplier={1.35} style={[styles.micGateTitle, { color: colors.ink }]}>
            Allow microphone access
          </Text>
          <Text maxFontSizeMultiplier={1.45} style={[styles.micGateBody, { color: colors.inkSecondary }]}>
            Veko uses your microphone so you can talk back, interrupt anytime, and answer quizzes out loud.
          </Text>
          <Text maxFontSizeMultiplier={1.45} style={[styles.micGateNote, { color: colors.inkSecondary }]}>
            Your mic is only active during a live study session, never in the background.
          </Text>

          <View style={styles.micGateActions}>
            <SpringButton
              label="Continue"
              onPress={async () => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                await SecureStore.setItemAsync(MIC_EXPLAINED_KEY, '1').catch(() => {});
                setMicConsentState('granted');
              }}
              icon={<Mic size={18} color={colors.bg} strokeWidth={2.2} />}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                router.back();
              }}
              style={[styles.secondaryFooterBtn, { backgroundColor: colors.surfaceSubtle }]}
            >
              <Text maxFontSizeMultiplier={1.4} style={[styles.secondaryFooterText, { color: colors.ink }]}>
                Not now
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (micConsentState === 'checking') {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={styles.micGateScroll}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      </SafeAreaView>
    );
  }

  // Post-Session Screen: 1-Tap Wrap-Up Choice, AI Coach Review, OR Graceful Fallback
  if (endReason) {
    if (endReason === 'wrap_up') {
      const sectionLabel = activeSection?.title || `Section ${activeSectionIdx}`;
      return (
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
          <ScrollView
            contentContainerStyle={styles.fallbackWrap}
            showsVerticalScrollIndicator={false}
          >
            <VekoCompanion mood={vibe as VekoMood} size={86} speaking={false} />
            <Text style={[styles.verdictEyebrow, { color: colors.accent, marginTop: 14 }]}>
              SECTION {activeSectionIdx} WRAPPED
            </Text>
            <Text style={[styles.fallbackTitle, { color: colors.ink }]}>
              Want your Coach Feedback?
            </Text>
            <Text style={[styles.fallbackBody, { color: colors.inkSecondary }]}>
              Your progress{score.answered > 0 ? ' and quiz results are' : ' is'} saved for{' '}
              <Text style={{ color: colors.ink, fontWeight: '600' }}>{sectionLabel}</Text>. Get a
              quick breakdown of what clicked and what to review next.
            </Text>

            {score.answered > 0 ? (
              <GroupedCard style={styles.wrapUpScoreCard}>
                <ProgressRing progress={score.readiness_pct} size={50} strokeWidth={4.5} />
                <View style={styles.flex}>
                  <Text style={[styles.returnEyebrow, { color: colors.inkTertiary }]}>
                    QUIZ RESULTS SAVED
                  </Text>
                  <Text style={[styles.wrapUpScoreText, { color: colors.ink }]}>
                    {score.correct}/{score.answered} right · {score.verdict}
                  </Text>
                </View>
              </GroupedCard>
            ) : null}
          </ScrollView>

          <View
            style={[
              styles.summaryFooter,
              { backgroundColor: colors.bg, borderTopColor: colors.border, gap: 10 },
            ]}
          >
            <SpringButton
              label="Get Coach Feedback"
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                runCoachFeedback(wrapUpTargetRef.current);
              }}
            />
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                router.back();
              }}
              accessibilityRole="button"
              accessibilityLabel="Skip and Save"
              style={[
                styles.secondaryFooterBtn,
                { backgroundColor: colors.surfaceSubtle },
              ]}
            >
              <Text style={[styles.secondaryFooterText, { color: colors.ink }]}>
                Skip & Save
              </Text>
            </Pressable>
          </View>
        </SafeAreaView>
      );
    }

    if (
      endReason === 'feedback_skipped' ||
      endReason === 'idle' ||
      endReason === 'too_short' ||
      endReason === 'unavailable' ||
      endReason === 'trial_exhausted' ||
      endReason === 'window_cooldown' ||
      endReason === 'pool_exhausted'
    ) {
      const returnPhrase = formatReturnTime(voiceReturnsAt);
      const returnPhraseTitle =
        returnPhrase.charAt(0).toUpperCase() + returnPhrase.slice(1);
      const isSubscriberPause =
        endReason === 'window_cooldown' || endReason === 'pool_exhausted';
      const fallbackCopy =
        endReason === 'feedback_skipped'
          ? {
              eyebrow: 'SESSION WRAPPED',
              title: 'Progress saved',
              body: `Coach feedback skipped. Your progress${
                score.answered > 0 ? ` and ${score.correct}/${score.answered} quiz results are` : ' is'
              } saved for ${activeSection?.title || `Section ${activeSectionIdx}`}.`,
              primaryLabel: 'Back to Study Desk',
              action: 'back' as const,
            }
          : endReason === 'trial_exhausted'
          ? {
              eyebrow: 'FREE VOICE COMPLETE',
              title: 'Your free voice session wrapped up',
              body: `Your progress on ${activeSection?.title || `Section ${activeSectionIdx}`} is saved. Continue with Veko Pro whenever you’re ready.`,
              primaryLabel: 'Continue to Veko Pro',
              action: 'paywall' as const,
            }
          : endReason === 'window_cooldown'
          ? {
              eyebrow: 'SHORT VOICE BREAK',
              title: 'Great work this session',
              body: 'You’ve reached your current study window limit. Take a breather, your progress is saved.',
              primaryLabel: '',
              action: 'none' as const,
            }
          : endReason === 'pool_exhausted'
          ? {
              eyebrow: 'VOICE POOL REACHED',
              title: 'You’ve used your voice hours for this period',
              body: 'Your progress is saved and your fresh voice pool will be ready automatically.',
              primaryLabel: '',
              action: 'none' as const,
            }
          : endReason === 'idle'
          ? {
              eyebrow: 'SESSION PAUSED FOR INACTIVITY',
              title: 'Looks like you stepped away',
              body: `Veko ended the call to save your session. Whenever you’re ready, jump right back into ${activeSection?.title || `Section ${activeSectionIdx}`}.`,
              primaryLabel: 'Resume Session',
              action: 'resume' as const,
            }
          : endReason === 'too_short'
          ? {
              eyebrow: 'QUICK CHECK-IN WRAPPED',
              title: 'No Coach Review yet',
              body: `Talk with Veko for at least 1 minute to unlock your personalized Coach Review for ${activeSection?.title || `Section ${activeSectionIdx}`}.`,
              primaryLabel: 'Continue Studying',
              action: 'resume' as const,
            }
          : {
              eyebrow: `SECTION ${activeSectionIdx} SAVED`,
              title: 'Session progress saved',
              body: 'Veko couldn’t load your AI Coach Review right now, but your progress on this deck is saved.',
              primaryLabel: '',
              action: 'none' as const,
            };

      return (
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
          <ScrollView
            contentContainerStyle={styles.fallbackWrap}
            showsVerticalScrollIndicator={false}
          >
            <VekoCompanion
              mood={endReason === 'idle' ? 'thinking' : (vibe as VekoMood)}
              size={84}
              speaking={false}
            />
            <Text style={[styles.verdictEyebrow, { color: colors.accent, marginTop: 14 }]}>
              {fallbackCopy.eyebrow}
            </Text>
            <Text style={[styles.fallbackTitle, { color: colors.ink }]}>
              {fallbackCopy.title}
            </Text>
            <Text style={[styles.fallbackBody, { color: colors.inkSecondary }]}>
              {fallbackCopy.body}
            </Text>

            {isSubscriberPause ? (
              <GroupedCard padded={false} style={styles.returnInfoCard}>
                <View style={styles.returnInfoRow}>
                  <View style={[styles.returnIconBox, { backgroundColor: colors.accentSoft }]}>
                    <Clock size={17} color={colors.accent} strokeWidth={2.2} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={[styles.returnEyebrow, { color: colors.inkTertiary }]}>
                      LIVE VOICE RETURNS
                    </Text>
                    <Text style={[styles.returnTimeText, { color: colors.ink }]}>
                      {returnPhraseTitle}
                    </Text>
                  </View>
                </View>
                <View style={[styles.returnDivider, { backgroundColor: colors.border }]} />
                <View style={styles.returnNoteRow}>
                  <BookOpen size={15} color={colors.inkSecondary} strokeWidth={2} />
                  <Text style={[styles.returnNoteText, { color: colors.inkSecondary }]}>
                    Your decks, notes, and Coach Reviews stay open anytime.
                  </Text>
                </View>
              </GroupedCard>
            ) : endReason === 'trial_exhausted' ? (
              <View style={[styles.trialOpeningPill, { backgroundColor: colors.surface }]}>
                <ActivityIndicator size="small" color={colors.accent} />
                <Text style={[styles.trialOpeningText, { color: colors.inkSecondary }]}>
                  Opening Veko Pro options...
                </Text>
              </View>
            ) : null}
          </ScrollView>

          <View style={[styles.summaryFooter, { backgroundColor: colors.bg, borderTopColor: colors.border, gap: 10 }]}>
            {fallbackCopy.action === 'back' ? (
              <SpringButton label={fallbackCopy.primaryLabel} onPress={() => router.back()} />
            ) : fallbackCopy.action === 'resume' ? (
              <SpringButton label={fallbackCopy.primaryLabel} onPress={handleResumeSession} />
            ) : fallbackCopy.action === 'paywall' ? (
              <SpringButton
                label={fallbackCopy.primaryLabel}
                onPress={() => {
                  if (trialNavTimerRef.current) clearTimeout(trialNavTimerRef.current);
                  router.replace({
                    pathname: '/paywall',
                    params: {
                      source: 'trial_end',
                      vibe,
                      resumeDeckId: String(id || ''),
                      resumeTitle: rawTitle || '',
                    },
                  });
                }}
              />
            ) : null}
            {fallbackCopy.action !== 'back' ? (
              <Pressable
                onPress={() => {
                  if (trialNavTimerRef.current) clearTimeout(trialNavTimerRef.current);
                  router.back();
                }}
                accessibilityRole="button"
                accessibilityLabel="Back to Study Desk"
                style={[
                  styles.secondaryFooterBtn,
                  { backgroundColor: colors.surfaceSubtle },
                ]}
              >
                <Text style={[styles.secondaryFooterText, { color: colors.ink }]}>
                  Back to Study Desk
                </Text>
              </Pressable>
            ) : null}
          </View>
        </SafeAreaView>
      );
    }

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <ScrollView
          contentContainerStyle={styles.summaryScroll}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.summaryTopRow}>
            <VekoCompanion mood={vibe as VekoMood} size={68} speaking={summarizing} />
            <View style={styles.flex}>
              <Text style={[styles.verdictEyebrow, { color: colors.accent }]}>
                SECTION {activeSectionIdx} COMPLETE
              </Text>
              <Text style={[styles.summaryHeadline, { color: colors.ink }]}>
                {summarizing ? 'Building your coach report...' : score.verdict || 'Session Recap'}
              </Text>
            </View>
            {score.answered > 0 ? (
              <ProgressRing progress={score.readiness_pct} size={56} strokeWidth={5} />
            ) : null}
          </View>

          {summarizing ? (
            <GroupedCard style={styles.summarizingCard}>
              <ActivityIndicator color={colors.accent} />
              <Text style={[styles.summarizingText, { color: colors.inkSecondary }]}>
                Analyzing what you nailed, where you slipped, and study habits Veko noticed in{' '}
                <Text style={{ color: colors.ink, fontWeight: '600' }}>
                  {activeSection?.title || `Section ${activeSectionIdx}`}
                </Text>
                ...
              </Text>
            </GroupedCard>
          ) : coachReport ? (
            <SectionRecapContent report={coachReport} />
          ) : null}
        </ScrollView>

        <View style={[styles.summaryFooter, { backgroundColor: colors.bg, borderTopColor: colors.border }]}>
          <SpringButton label="Back to Study Desk" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      {/* Top Bar: Active Section Switcher Pill + Notes Button + Score */}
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
              ? `Part ${activeSectionIdx}/${progress.total_sections}`
              : rawTitle || 'Study Session'}
          </Text>
          <ChevronDown size={14} color={colors.inkTertiary} strokeWidth={2} />
        </Pressable>

        <View style={styles.topRightRow}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setCaptionsOn((v) => !v);
            }}
            style={[
              styles.ccBtn,
              {
                backgroundColor: captionsOn ? colors.accentSoft : colors.surface,
                borderColor: captionsOn ? colors.accent : colors.border,
              },
            ]}
          >
            <Captions
              size={15}
              color={captionsOn ? colors.accent : colors.inkSecondary}
              strokeWidth={2.1}
            />
          </Pressable>

          {activeSection ? (
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setNotesOpen(true);
              }}
              style={[
                styles.notesBtn,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <BookOpen size={14} color={colors.accent} strokeWidth={2.1} />
              <Text style={[styles.notesBtnText, { color: colors.ink }]}>Notes</Text>
            </Pressable>
          ) : null}

          {score.answered > 0 ? (
            <View style={[styles.scorePill, { backgroundColor: colors.accentSoft }]}>
              <Text style={[styles.scorePillText, { color: colors.accent }]}>
                {score.readiness_pct}%
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Main Stage: Clean Alive Voice Presence (FaceTime / ChatGPT Voice style) */}
      {status === 'error' ? (
        <View style={styles.errorBox}>
          <Text style={[styles.errorText, { color: colors.inkSecondary }]}>{statusNote}</Text>
          <SpringButton label="Go Back" onPress={() => router.back()} style={{ marginTop: 18 }} />
        </View>
      ) : quizCard || visual ? (
        <View style={styles.voiceCompactStrip}>
          <Pressable
            onPressIn={handleTalkPressIn}
            onPressOut={handleTalkPressOut}
            style={styles.compactOrbAnchor}
          >
            <Animated.View
              style={[
                styles.compactMicRing,
                { backgroundColor: colors.accent },
                micRingStyle,
              ]}
            />
            <VekoCompanion
              mood={vibe as VekoMood}
              size={isCompactScreen ? 44 : 50}
              speaking={vekoSpeaking}
            />
          </Pressable>
          <View
            style={[
              styles.statePill,
              {
                backgroundColor: isHoldingToTalk ? colors.accentSoft : colors.surface,
                borderColor: isHoldingToTalk ? colors.accent : colors.border,
              },
            ]}
          >
            <MiniWaveform active={status === 'live' && (!muted || isHoldingToTalk)} color={colors.accent} />
            <Text style={[styles.liveState, { color: colors.accent }]}>
              {status === 'live'
                ? isHoldingToTalk
                  ? 'TALKING · LIFT WHEN DONE'
                  : vekoSpeaking
                  ? 'VEKO IS SPEAKING'
                  : muted
                  ? 'MUTED'
                  : 'LISTENING'
                : statusNote.toUpperCase()}
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.voiceCenterStage}>
          <Pressable
            onPressIn={handleTalkPressIn}
            onPressOut={handleTalkPressOut}
            style={styles.bigOrbAnchor}
          >
            <Animated.View
              style={[
                styles.bigMicRing,
                {
                  backgroundColor: colors.accent,
                  opacity: isHoldingToTalk ? 0.34 : undefined,
                },
                micRingStyle,
              ]}
            />
            <VekoCompanion
              mood={vibe as VekoMood}
              size={quotaWrappingUp ? 84 : 134}
              speaking={vekoSpeaking}
            />
          </Pressable>

          <View
            style={[
              styles.statePill,
              {
                backgroundColor: isHoldingToTalk ? colors.accentSoft : colors.surface,
                borderColor: isHoldingToTalk ? colors.accent : colors.border,
              },
            ]}
          >
            <MiniWaveform active={status === 'live' && (!muted || isHoldingToTalk)} color={colors.accent} />
            <Text style={[styles.liveState, { color: colors.accent }]}>
              {status === 'live'
                ? quotaWrappingUp
                  ? 'WRAPPING UP'
                  : isHoldingToTalk
                  ? 'TALKING · LIFT WHEN DONE'
                  : vekoSpeaking
                  ? 'VEKO IS SPEAKING'
                  : muted
                  ? 'MUTED'
                  : 'LISTENING'
                : statusNote.toUpperCase()}
            </Text>
          </View>

          {usageWarningSec !== null && status === 'live' && !quotaWrappingUp ? (
            <View
              style={[
                styles.statePill,
                {
                  marginTop: 8,
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.liveState, { color: colors.inkSecondary }]}>
                LESS THAN 1 MIN LEFT TODAY
              </Text>
            </View>
          ) : null}

          {!visual && !quizCard && !quotaWrappingUp ? (
            <View style={styles.topicBlock}>
              <Text style={[styles.topicTitle, { color: colors.ink }]} numberOfLines={2}>
                {activeSection?.title || rawTitle || 'Live Study Session'}
              </Text>
              <Text style={[styles.topicHint, { color: colors.inkTertiary }]}>
                {muted
                  ? 'Mic muted. Tap Chat below to type to Veko quietly.'
                  : 'Speak naturally anytime, or tap Chat below to type quietly.'}
              </Text>
            </View>
          ) : null}

          {/* Optional CC box — auto-scrolls smoothly as Veko speaks so text never freezes off-screen */}
          {captionsOn && vekoCaption && !quizCard ? (
            <Animated.View
              entering={FadeIn.duration(180)}
              style={[
                styles.optionalCcBox,
                quotaWrappingUp ? styles.optionalCcBoxCompact : null,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <ScrollView
                ref={captionScrollRef}
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled
                contentContainerStyle={styles.optionalCcContent}
                onContentSizeChange={() => {
                  captionScrollRef.current?.scrollToEnd({ animated: true });
                }}
              >
                <Text style={[styles.optionalCcText, { color: colors.ink }]}>
                  {vekoCaption}
                </Text>
              </ScrollView>
            </Animated.View>
          ) : null}
        </View>
      )}

      {/* Slide-Up Wrap-Up Plans Card, Objective Quiz Card, OR Visual Card */}
      {quotaWrappingUp ? (
        <Animated.View
          entering={FadeInUp.duration(260)}
          style={[
            styles.wrapUpCard,
            { backgroundColor: colors.surface, borderColor: colors.borderStrong },
          ]}
        >
          <Text style={[styles.wrapUpEyebrow, { color: colors.accent }]}>
            {quotaWrappingUp.reason === 'trial_exhausted' ? "TIME'S UP" : 'STUDY BREAK'}
          </Text>
          <Text style={[styles.wrapUpTitle, { color: colors.ink }]}>
            {quotaWrappingUp.reason === 'trial_exhausted'
              ? 'Your free voice time is up'
              : 'Time for a quick breather'}
          </Text>
          <Text style={[styles.wrapUpSubtitle, { color: colors.inkSecondary }]}>
            {quotaWrappingUp.reason === 'trial_exhausted'
              ? 'Keep studying with longer voice sessions and quizzes on Veko Pro.'
              : `Voice opens back up ${formatReturnTime(quotaWrappingUp.returnsAt)}.`}
          </Text>

          {quotaWrappingUp.reason === 'trial_exhausted' && plans.length > 0 ? (
            <View style={styles.wrapUpPlansRow}>
              {plans.slice(0, 3).map((plan) => (
                <View
                  key={plan.id}
                  style={[
                    styles.wrapUpPlanPill,
                    { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.wrapUpPlanTitle, { color: colors.inkSecondary }]} numberOfLines={1}>
                    {plan.title}
                  </Text>
                  <Text style={[styles.wrapUpPlanPrice, { color: colors.ink }]} numberOfLines={1}>
                    {plan.priceString}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {quotaWrappingUp.reason === 'trial_exhausted' ? (
            <SpringButton
              label="Unlock Veko Pro"
              onPress={() => {
                intentionalCloseRef.current = true;
                cleanup().catch(() => {});
                router.replace({
                  pathname: '/paywall',
                  params: {
                    source: 'trial_end',
                    vibe,
                    resumeDeckId: String(id || ''),
                    resumeTitle: rawTitle || '',
                  },
                });
              }}
              style={{ marginTop: 12 }}
            />
          ) : null}
        </Animated.View>
      ) : quizCard ? (
        <View style={styles.quizStageWrap}>
          <QuizCard card={quizCard} onSelectOption={handleSelectQuizOption} />
        </View>
      ) : visual ? (
        <View style={styles.quizStageWrap}>
          <VisualCard visual={visual} token={token} onDismiss={() => setVisual(null)} />
        </View>
      ) : null}

      {/* Quick In-Call Action Pills */}
      {status === 'live' && !quotaWrappingUp ? (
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
            onPress={() => handleControl('draw_it')}
            style={[styles.quickPill, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <GitBranch size={13} color={colors.accent} strokeWidth={2} />
            <Text style={[styles.quickText, { color: colors.ink }]}>Draw It</Text>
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

      {/* Always-Ready Direct Hold-to-Talk / Interrupt Bar (outside ScrollView so holds never cancel) */}
      {status === 'live' && !quotaWrappingUp && !(isCompactScreen && (quizCard || visual)) ? (
        <View style={styles.pttBarWrap}>
          <Pressable
            onPressIn={handleTalkPressIn}
            onPressOut={handleTalkPressOut}
            style={[
              styles.pttBarBtn,
              {
                backgroundColor: isHoldingToTalk
                  ? colors.accent
                  : vekoSpeaking
                  ? colors.accentSoft
                  : colors.surface,
                borderColor:
                  isHoldingToTalk || vekoSpeaking ? colors.accent : colors.borderStrong,
              },
            ]}
          >
            <Mic
              size={17}
              color={isHoldingToTalk ? colors.accentInk : colors.accent}
              strokeWidth={2.2}
            />
            <Text
              style={[
                styles.pttBarText,
                {
                  color: isHoldingToTalk
                    ? colors.accentInk
                    : vekoSpeaking
                    ? colors.accent
                    : colors.ink,
                },
              ]}
            >
              {isHoldingToTalk
                ? 'Listening… Lift Finger When Done'
                : vekoSpeaking
                ? 'Hold to Interrupt & Talk'
                : 'Hold to Talk · or Speak Naturally'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Bottom FaceTime-Style Liquid Glass Call Dock (Mute · Speaker/Earpiece · End · Chat) */}
      <View style={[styles.callDock, isCompactScreen && (quizCard || visual) ? styles.callDockCompact : null]}>
        <View style={styles.dockItem}>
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
              <MicOff size={22} color={colors.bg} strokeWidth={2} />
            ) : (
              <Mic size={22} color={colors.ink} strokeWidth={2} />
            )}
          </Pressable>
          <Text style={[styles.dockLabel, { color: colors.inkSecondary }]}>
            {muted ? 'Muted' : 'Mic'}
          </Text>
        </View>

        <View style={styles.dockItem}>
          <Pressable
            onPress={handleToggleSpeaker}
            style={[
              styles.callBtn,
              {
                backgroundColor: speakerOn ? colors.accentSoft : colors.surface,
                borderColor: speakerOn ? colors.accent : colors.borderStrong,
              },
            ]}
          >
            {speakerOn ? (
              <Volume2 size={22} color={colors.accent} strokeWidth={2.1} />
            ) : (
              <Phone size={20} color={colors.ink} strokeWidth={2} />
            )}
          </Pressable>
          <Text style={[styles.dockLabel, { color: speakerOn ? colors.accent : colors.inkSecondary }]}>
            {speakerOn ? 'Speaker' : 'Earpiece'}
          </Text>
        </View>

        <View style={styles.dockItem}>
          <Pressable onPress={handleEndCall} style={[styles.endBtn, { backgroundColor: colors.danger }]}>
            <PhoneOff size={24} color="#FFFFFF" strokeWidth={2.2} />
          </Pressable>
          <Text style={[styles.dockLabel, { color: colors.danger }]}>End</Text>
        </View>

        <View style={styles.dockItem}>
          <Pressable
            onPress={handleToggleChat}
            accessibilityRole="button"
            accessibilityLabel="Chat with Veko"
            style={[
              styles.callBtn,
              {
                backgroundColor: chatOpen ? colors.accentSoft : colors.surface,
                borderColor: chatOpen ? colors.accent : colors.borderStrong,
              },
            ]}
          >
            <MessageSquare
              size={21}
              color={chatOpen ? colors.accent : colors.ink}
              strokeWidth={2}
            />
            {unreadChat && !chatOpen ? (
              <View
                style={[
                  styles.chatUnreadDot,
                  { backgroundColor: colors.accent, borderColor: colors.bg },
                ]}
              />
            ) : null}
          </Pressable>
          <Text
            style={[
              styles.dockLabel,
              { color: chatOpen || unreadChat ? colors.accent : colors.inkSecondary },
            ]}
          >
            Chat
          </Text>
        </View>
      </View>

      {/* Chapter Completion Celebration Toast & 60fps Confetti */}
      {chapterToast ? (
        <Animated.View
          entering={FadeInUp.duration(240)}
          pointerEvents="none"
          style={[
            styles.chapterToastPill,
            { backgroundColor: colors.accent, shadowColor: colors.accent },
          ]}
        >
          <Check size={15} color={colors.accentInk} strokeWidth={3} />
          <Text style={[styles.chapterToastText, { color: colors.accentInk }]}>
            {chapterToast}
          </Text>
        </Animated.View>
      ) : null}
      <ConfettiBurst triggerKey={confettiKey} />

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
                const isCurrent = sec.index === activeSectionIdx;
                const done = sec.status === 'covered' || sec.status === 'mastered';
                return (
                  <Pressable
                    key={sec.index}
                    onPress={() => handleJumpSection(sec.index)}
                    style={[
                      styles.secRow,
                      {
                        backgroundColor: isCurrent ? colors.accentSoft : colors.surface,
                        borderColor: isCurrent ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.secDot,
                        { backgroundColor: done ? colors.accent : colors.surfaceSubtle },
                      ]}
                    >
                      {done ? (
                        <Check size={12} color={colors.accentInk} strokeWidth={2.8} />
                      ) : (
                        <Text style={[styles.secDotText, { color: colors.ink }]}>{sec.index}</Text>
                      )}
                    </View>
                    <Text style={[styles.secRowTitle, { color: colors.ink }]} numberOfLines={2}>
                      {sec.title}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* 1-Tap Section Notes Slide-Up Sheet (kept out of the way of Live AI Captions) */}
      <Modal
        visible={notesOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setNotesOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setNotesOpen(false)} />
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
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: colors.ink }]} numberOfLines={1}>
                Section {activeSectionIdx} Notes
              </Text>
              <Pressable
                onPress={() => setNotesOpen(false)}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
              >
                <X size={15} color={colors.inkSecondary} strokeWidth={2.4} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
              {activeSection ? (
                <View style={styles.notesCard}>
                  <Text style={[styles.presenceSectionTitle, { color: colors.ink }]}>
                    {activeSection.title}
                  </Text>
                  {activeSection.explanation ? (
                    <Text style={[styles.notesExplain, { color: colors.inkSecondary }]}>
                      {activeSection.explanation}
                    </Text>
                  ) : null}
                  {activeSection.key_points.length > 0 ? (
                    <View style={styles.keyPointList}>
                      {activeSection.key_points.map((pt, idx) => {
                        const isActive = idx === highlightedPointIdx && Boolean(vekoCaption);
                        return (
                          <View
                            key={idx}
                            style={[
                              styles.keyPointRow,
                              isActive
                                ? {
                                    backgroundColor: colors.accentSoft,
                                    borderColor: colors.accent,
                                  }
                                : {
                                    backgroundColor: colors.surface,
                                    borderColor: colors.border,
                                  },
                            ]}
                          >
                            <View
                              style={[
                                styles.keyPointDot,
                                { backgroundColor: isActive ? colors.accent : colors.inkTertiary },
                              ]}
                            />
                            <Text
                              style={[
                                styles.keyPointText,
                                { color: colors.ink, fontWeight: isActive ? '600' : '400' },
                              ]}
                            >
                              {pt}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* In-Call Chat Sheet (Quiet / Bus Mode) */}
      <InCallChatSheet
        visible={chatOpen}
        onClose={() => setChatOpen(false)}
        messages={chatMessages}
        streamingVekoText={streamingVekoText}
        vekoSpeaking={vekoSpeaking}
        muted={muted}
        onToggleMute={handleToggleMute}
        onSend={handleSendChatMessage}
        disabled={status !== 'live' || Boolean(quotaWrappingUp)}
        sectionLabel={
          progress && progress.total_sections > 0
            ? `Part ${activeSectionIdx} of ${progress.total_sections}`
            : activeSection?.title || undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 6,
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
    maxWidth: '72%',
  },
  topPillText: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  scorePill: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  scorePillText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  topRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ccBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  notesBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  voiceCenterStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
    gap: 16,
  },
  voiceCompactStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 4,
  },
  compactOrbAnchor: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactMicRing: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  quizStageWrap: {
    flex: 1,
    minHeight: 0,
    justifyContent: 'center',
  },
  bigOrbAnchor: {
    width: 150,
    height: 150,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigMicRing: {
    position: 'absolute',
    width: 132,
    height: 132,
    borderRadius: 66,
  },
  statePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  topicBlock: {
    alignItems: 'center',
    gap: 6,
    maxWidth: 310,
  },
  topicTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  topicHint: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
  },
  optionalCcBox: {
    width: '100%',
    maxHeight: 118,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 4,
    overflow: 'hidden',
  },
  optionalCcBoxCompact: {
    maxHeight: 82,
  },
  optionalCcContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 2,
  },
  optionalCcText: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  wrapUpCard: {
    marginHorizontal: 18,
    marginBottom: 10,
    padding: 16,
    borderRadius: RADII.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  wrapUpEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 4,
  },
  wrapUpTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  wrapUpSubtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 4,
  },
  wrapUpPlansRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  wrapUpPlanPill: {
    flex: 1,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 9,
    alignItems: 'center',
    gap: 2,
  },
  wrapUpPlanTitle: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  wrapUpPlanPrice: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  presenceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 10,
  },
  orbAnchor: {
    width: 82,
    height: 82,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micRing: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 38,
  },
  presenceMeta: {
    flex: 1,
    gap: 4,
  },
  presenceStateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveState: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 1,
  },
  presenceSectionTitle: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  errorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  errorText: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  boardWrap: {
    flex: 1,
    paddingHorizontal: 16,
  },
  boardTabs: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: RADII.md,
    marginBottom: 10,
  },
  boardTabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 7,
    borderRadius: RADII.md - 2,
  },
  boardTabText: {
    fontSize: 13,
    letterSpacing: -0.1,
  },
  boardScroll: {
    flex: 1,
  },
  boardScrollContent: {
    paddingBottom: 12,
    gap: 10,
  },
  liveCaptionCard: {
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 4,
  },
  liveCaptionLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  liveCaptionText: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
    letterSpacing: -0.2,
  },
  userEcho: {
    fontSize: 13,
    fontStyle: 'italic',
    marginTop: 2,
  },
  notesCard: {
    gap: 10,
  },
  notesEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  notesExplain: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  keyPointList: {
    gap: 8,
  },
  keyPointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: RADII.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  keyPointDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 6,
  },
  keyPointText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
  },
  transcriptCard: {
    minHeight: 120,
  },
  emptyTranscript: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    paddingVertical: 20,
  },
  transcriptList: {
    gap: 12,
  },
  transcriptTurn: {
    gap: 2,
  },
  transcriptRole: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  transcriptText: {
    fontSize: 14,
    lineHeight: 20,
  },
  quickScroll: {
    maxHeight: 44,
    marginTop: 6,
  },
  quickRow: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  quickPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  quickText: {
    fontSize: 13,
    fontWeight: '600',
  },
  pttBarWrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  pttBarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  pttBarText: {
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  chapterToastPill: {
    position: 'absolute',
    top: 64,
    alignSelf: 'center',
    zIndex: 100,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  chapterToastText: {
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: -0.15,
  },
  callDock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingTop: 12,
    paddingBottom: 14,
    paddingHorizontal: 12,
  },
  callDockCompact: {
    paddingTop: 6,
    paddingBottom: 6,
  },
  dockItem: {
    alignItems: 'center',
    gap: 5,
  },
  dockLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  callBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatUnreadDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
  },
  endBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FF3B30',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.38)',
  },
  sheet: {
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
    overflow: 'hidden',
  },
  handle: {
    width: 38,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sheetTitle: {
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
  secRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  secDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secDotText: {
    fontSize: 12,
    fontWeight: '700',
  },
  secRowTitle: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
  },
  summaryScroll: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 28,
    gap: 14,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 4,
  },
  verdictEyebrow: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 1,
  },
  summaryHeadline: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginTop: 2,
  },
  summarizingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 18,
  },
  summarizingText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  verdictCard: {
    gap: 4,
  },
  verdictScoreHeadline: {
    fontSize: 18,
    fontWeight: '700',
  },
  verdictScoreSub: {
    fontSize: 13.5,
  },
  summaryFooter: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  fallbackWrap: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
    paddingVertical: 24,
  },
  fallbackTitle: {
    fontSize: 25,
    fontWeight: '700',
    letterSpacing: -0.6,
    textAlign: 'center',
    marginTop: 6,
  },
  fallbackBody: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 320,
  },
  returnInfoCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    marginTop: 22,
    overflow: 'hidden',
  },
  returnInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  returnIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  returnEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  returnTimeText: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  returnDivider: {
    height: StyleSheet.hairlineWidth,
  },
  returnNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  returnNoteText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 18.5,
  },
  trialOpeningPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    marginTop: 20,
  },
  trialOpeningText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  secondaryFooterBtn: {
    minHeight: 50,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: RADII.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryFooterText: {
    fontSize: 15.5,
    fontWeight: '600',
  },
  wrapUpScoreCard: {
    width: '100%',
    maxWidth: 340,
    marginTop: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  wrapUpScoreText: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginTop: 2,
  },
  micGateScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
    paddingVertical: 32,
  },
  micGateIconWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  micGateTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  micGateBody: {
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
    marginTop: 12,
    maxWidth: 330,
  },
  micGateNote: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 320,
  },
  micGateActions: {
    width: '100%',
    gap: 10,
    marginTop: 30,
  },
});
