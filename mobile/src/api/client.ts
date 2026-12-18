export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'https://veko-backend.onrender.com'
).replace(/\/$/, '');

type ConnectionListener = (online: boolean) => void;
const connectionListeners = new Set<ConnectionListener>();
let lastKnownOnline = true;
let probeInFlight: Promise<boolean> | null = null;

export function reportConnectionStatus(online: boolean): void {
  if (lastKnownOnline === online) return;
  lastKnownOnline = online;
  connectionListeners.forEach((fn) => fn(online));
}

export function subscribeConnectionStatus(listener: ConnectionListener): () => void {
  connectionListeners.add(listener);
  listener(lastKnownOnline);
  return () => {
    connectionListeners.delete(listener);
  };
}

/**
 * Verify true connectivity against /health before flipping the offline banner.
 * Prevents a single slow DNS lookup or large-file upload timeout from falsely
 * telling the user they have no network.
 */
async function probeHealthOnce(timeoutMs = 15_000): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${API_BASE_URL}/health`, { signal: controller.signal });
      return res.ok;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

async function verifyReachability(): Promise<boolean> {
  if (probeInFlight) return probeInFlight;
  probeInFlight = (async () => {
    const first = await probeHealthOnce(15_000);
    if (first) {
      reportConnectionStatus(true);
      return true;
    }
    await new Promise((r) => setTimeout(r, 1200));
    const second = await probeHealthOnce(15_000);
    reportConnectionStatus(second);
    return second;
  })().finally(() => {
    probeInFlight = null;
  });
  return probeInFlight;
}

export type TutorVibe = 'chill' | 'savage' | 'brainrot';

export interface UserProfile {
  id: string;
  email: string | null;
  is_guest: boolean;
  name: string;
  country: string;
  exam_system: string;
  education_level: string;
  department: string;
  default_vibe: TutorVibe;
  study_struggle: string;
  next_exam_date: string;
  exam_anxiety: string;
  prior_familiarity: string;
  exam_timing: string;
  notes: string;
  theme_preference: 'paper' | 'dark';
  onboarding_completed: boolean;
  created_at: string;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export interface OnboardingPayload {
  name?: string;
  country?: string;
  exam_system?: string;
  education_level?: string;
  department?: string;
  default_vibe?: TutorVibe;
  study_struggle?: string;
  next_exam_date?: string;
  exam_anxiety?: string;
  theme_preference?: 'paper' | 'dark';
  onboarding_completed?: boolean;
}

export interface DeckSummary {
  deck_id: string;
  title: string;
  filename: string;
  source_pages: number;
  section_count: number;
  question_count: number;
  completion_pct?: number;
  current_section?: number;
  created_at: string;
}

export interface KeyConcept {
  term: string;
  definition: string;
}

export interface StudySection {
  title: string;
  explanation: string;
  key_points: string[];
  page_start: number;
  page_end: number;
}

export interface QuizQuestion {
  id: string;
  topic: string;
  question: string;
  expected_answer: string;
  hint: string;
  difficulty: string;
}

export interface StudyDeck {
  deck_id: string;
  user_id: string;
  title: string;
  filename: string;
  source_pages: number;
  extraction_mode: string;
  extraction_model: string;
  summary: string[];
  sections: StudySection[];
  key_concepts: KeyConcept[];
  questions: QuizQuestion[];
  source_text: string;
  file_key?: string | null;
  file_mime?: string | null;
  created_at: string;
}

export type SectionStatus = 'not_started' | 'in_progress' | 'covered' | 'mastered' | 'skipped';

export interface SectionProgress {
  index: number;
  title: string;
  page_start: number;
  page_end: number;
  status: SectionStatus;
}

export interface DeckProgress {
  deck_id: string;
  current_section: number;
  total_sections: number;
  completion_pct: number;
  sections: SectionProgress[];
  updated_at: string;
}

export interface TranscriptTurn {
  role: 'user' | 'veko';
  text: string;
}

export interface QuizAttemptLog {
  question_id: string;
  question: string;
  options: string[];
  student_answer: string;
  correct_answer: string;
  correct: boolean;
  via: 'tap' | 'voice' | string;
  time_taken_ms: number;
}

export interface SectionSessionReport {
  id: string;
  deck_id: string;
  section_index: number;
  section_title: string;
  vibe: string;
  duration_seconds: number;
  overview: string;
  what_went_right: string[];
  what_went_wrong: string[];
  patterns_noticed: string[];
  focus_next: string[];
  transcript: TranscriptTurn[];
  quiz_log?: QuizAttemptLog[];
  updated_at: string;
}

export interface SectionSessionSummarizePayload {
  section_index: number;
  section_title?: string;
  vibe: TutorVibe;
  duration_seconds: number;
  transcript: TranscriptTurn[];
  quiz_log?: QuizAttemptLog[];
}

export interface PlanBadgeConfig {
  label: string;
  style: 'accent' | 'subtle' | string;
}

export interface PublicAppConfig {
  paywall_headline: string;
  paywall_subhead: string;
  paywall_benefits: string[];
  voice_limit_hours: number;
  voice_limit_period: string;
  plan_badges: Record<string, PlanBadgeConfig>;
  persona_trial_lines: Record<string, string>;
  deck_limit_line: string;
  terms_url: string;
  privacy_url: string;
  free_daily_voice_seconds: number;
  free_max_decks: number | null;
}

export interface UserEntitlement {
  entitled: boolean;
  tier: 'free' | 'pro' | string;
  status: string;
  plan_id: string;
  product_id: string;
  billing_issue: boolean;
  grace_period_until: string | null;
  current_period_end: string | null;
  can_start_voice: boolean;
  block_reason: 'trial_exhausted' | 'window_cooldown' | 'pool_exhausted' | null;
  voice_returns_at: string | null;
  remaining_seconds: number;
  free_decks_used: number;
  free_decks_limit: number | null;
}

export interface PaywallEventPayload {
  event:
    | 'paywall_viewed'
    | 'plan_selected'
    | 'purchase_started'
    | 'purchase_succeeded'
    | 'purchase_cancelled'
    | 'purchase_failed'
    | 'restore_tapped'
    | 'restore_succeeded';
  source: string;
  product_id?: string;
  outcome?: string;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function friendlyNetworkError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  if (lower.includes('abort') || lower.includes('timeout') || lower.includes('timed out')) {
    return new Error('The connection timed out. Check your internet and tap Try Again.');
  }
  return new Error('Check your internet connection and try again.');
}

async function request<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const attempt = async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      return await fetch(`${API_BASE_URL}${path}`, {
        method: options.method || 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let res: Response;
  try {
    res = await attempt();
  } catch {
    // One automatic retry on transient Wi-Fi / DNS blip
    await new Promise((r) => setTimeout(r, 900));
    try {
      res = await attempt();
    } catch (err) {
      // Quietly verify /health before showing the offline pill
      verifyReachability().catch(() => {});
      throw friendlyNetworkError(err);
    }
  }

  reportConnectionStatus(true);

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errJson = await res.json();
      if (typeof errJson?.detail === 'string') {
        detail = errJson.detail;
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(detail);
  }

  return (await res.json()) as T;
}

function parseNdjsonDeckResponse(text: string): StudyDeck {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // Check NDJSON lines from last to first
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const msg = JSON.parse(lines[i]);
      if (msg?.type === 'done' && msg.deck) {
        return msg.deck as StudyDeck;
      }
      if (msg?.type === 'error') {
        throw new Error(typeof msg.detail === 'string' ? msg.detail : 'Failed to build study deck.');
      }
    } catch (err) {
      if (err instanceof Error && err.message !== 'JSON Parse error' && !err.message.includes('Unexpected')) {
        throw err;
      }
    }
  }

  // Fallback for non-streaming JSON responses
  return JSON.parse(text) as StudyDeck;
}

async function uploadFormDataOnce(
  token: string,
  path: string,
  buildForm: () => FormData,
  onProgress?: (pct: number) => void
): Promise<StudyDeck> {
  return new Promise<StudyDeck>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}${path}`);
    xhr.setRequestHeader('Accept', 'application/x-ndjson, application/json');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    let lastScannedLen = 0;
    xhr.onprogress = () => {
      if (!onProgress) return;
      const text = xhr.responseText || '';
      if (text.length <= lastScannedLen) return;
      const chunk = text.slice(lastScannedLen);
      lastScannedLen = text.length;
      for (const line of chunk.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const msg = JSON.parse(trimmed);
          if (typeof msg?.pct === 'number') {
            onProgress(msg.pct);
          }
        } catch {
          // partial line; wait for next progress chunk
        }
      }
    };

    xhr.onload = () => {
      reportConnectionStatus(true);
      const status = xhr.status;
      const text = xhr.responseText || '';
      if (status >= 200 && status < 300) {
        try {
          resolve(parseNdjsonDeckResponse(text));
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Invalid response from server.'));
        }
        return;
      }
      let detail = `Upload failed (${status})`;
      try {
        const errJson = JSON.parse(text);
        if (typeof errJson?.detail === 'string') {
          detail = errJson.detail;
        }
      } catch {
        // ignore parse failure
      }
      reject(new ApiError(detail, status));
    };

    xhr.onerror = () => {
      verifyReachability().catch(() => {});
      const nativeReason = (xhr.responseText || '').trim();
      console.warn('[Veko Upload XHR Error]', path, nativeReason);
      reject(new Error('Connection dropped while building your deck. Please try again.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Upload timed out. Please try a smaller file or check your connection.'));
    };

    xhr.timeout = 180_000;
    xhr.send(buildForm());
  });
}

async function uploadFormData(
  token: string,
  path: string,
  buildForm: () => FormData,
  onProgress?: (pct: number) => void
): Promise<StudyDeck> {
  onProgress?.(20);
  try {
    const res = await uploadFormDataOnce(token, path, buildForm, onProgress);
    onProgress?.(100);
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    // Retry once on fresh socket if Android/MIUI aborted idle socket during picker/camera
    if (msg.includes('network error') || msg.includes('connection dropped')) {
      await new Promise((r) => setTimeout(r, 700));
      const res = await uploadFormDataOnce(token, path, buildForm, onProgress);
      onProgress?.(100);
      return res;
    }
    throw err;
  }
}

async function uploadFile(
  token: string,
  file: { uri: string; name: string; mimeType: string },
  onProgress?: (pct: number) => void
): Promise<StudyDeck> {
  return uploadFormData(
    token,
    '/api/upload-material?stream=1',
    () => {
      const form = new FormData();
      form.append('file', {
        uri: file.uri,
        name: file.name,
        type: file.mimeType || 'application/octet-stream',
      } as unknown as Blob);
      return form;
    },
    onProgress
  );
}

async function uploadImages(
  token: string,
  files: { uri: string; name: string; mimeType: string }[],
  onProgress?: (pct: number) => void
): Promise<StudyDeck> {
  if (files.length === 1) {
    return uploadFile(token, files[0], onProgress);
  }
  return uploadFormData(
    token,
    '/api/upload-images?stream=1',
    () => {
      const form = new FormData();
      for (const f of files) {
        form.append('files', {
          uri: f.uri,
          name: f.name,
          type: f.mimeType || 'image/jpeg',
        } as unknown as Blob);
      }
      return form;
    },
    onProgress
  );
}

export const api = {
  pingHealth: async (): Promise<boolean> => {
    const ok = await probeHealthOnce(15_000);
    reportConnectionStatus(ok);
    return ok;
  },
  login: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    }),
  register: (email: string, password: string, name: string, token?: string | null) =>
    request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      token,
      body: { email, password, name },
    }),
  loginWithApple: (identityToken: string, fullName = '') =>
    request<AuthResponse>('/api/auth/apple', {
      method: 'POST',
      body: { identity_token: identityToken, full_name: fullName },
    }),
  getMe: (token: string) => request<UserProfile>('/api/me', { token }),
  deleteAccount: (token: string) =>
    request<{ deleted: string }>('/api/me', { method: 'DELETE', token }),
  updateOnboarding: (token: string, payload: OnboardingPayload) =>
    request<UserProfile>('/api/me/onboarding', {
      method: 'PATCH',
      token,
      body: payload,
    }),
  listDecks: (token: string) => request<DeckSummary[]>('/api/decks', { token }),
  getDeck: (token: string, deckId: string) =>
    request<StudyDeck>(`/api/decks/${deckId}`, { token }),
  getDeckProgress: (token: string, deckId: string) =>
    request<DeckProgress>(`/api/decks/${deckId}/progress`, { token }),
  resetDeckProgress: (token: string, deckId: string) =>
    request<DeckProgress>(`/api/decks/${deckId}/progress`, {
      method: 'DELETE',
      token,
    }),
  renameDeck: (token: string, deckId: string, title: string) =>
    request<StudyDeck>(`/api/decks/${deckId}`, {
      method: 'PATCH',
      token,
      body: { title },
    }),
  deleteDeck: (token: string, deckId: string) =>
    request<{ deleted: string }>(`/api/decks/${deckId}`, {
      method: 'DELETE',
      token,
    }),
  listDeckSessions: (token: string, deckId: string) =>
    request<SectionSessionReport[]>(`/api/decks/${deckId}/sessions`, { token }),
  summarizeSectionSession: (
    token: string,
    deckId: string,
    payload: SectionSessionSummarizePayload
  ) =>
    request<SectionSessionReport>(`/api/decks/${deckId}/sessions/summarize`, {
      method: 'POST',
      token,
      body: payload,
    }),
  getPublicConfig: () => request<PublicAppConfig>('/api/config/public'),
  getEntitlement: (token: string) => request<UserEntitlement>('/api/me/entitlement', { token }),
  syncEntitlement: (token: string) =>
    request<UserEntitlement>('/api/me/entitlement/sync', { method: 'POST', token }),
  trackPaywallEvent: (token: string, payload: PaywallEventPayload) =>
    request<{ ok: boolean; id: string }>('/api/analytics/paywall', {
      method: 'POST',
      token,
      body: payload,
    }),
  registerPushToken: (token: string, pushToken: string, platform: string) =>
    request<{ ok: boolean }>('/api/me/push-token', {
      method: 'POST',
      token,
      body: { token: pushToken, platform },
    }),
  unregisterPushToken: (token: string, pushToken?: string) => {
    const qs = pushToken ? `?token=${encodeURIComponent(pushToken)}` : '';
    return request<{ ok: boolean; removed: number }>(`/api/me/push-token${qs}`, {
      method: 'DELETE',
      token,
    });
  },
  uploadMaterial: uploadFile,
  uploadImages,
};
