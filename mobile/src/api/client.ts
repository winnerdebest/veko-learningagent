export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'https://veko-backend.onrender.com'
).replace(/\/$/, '');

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

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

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

async function uploadFormData(
  token: string,
  path: string,
  form: FormData,
  onProgress?: (pct: number) => void
): Promise<StudyDeck> {
  return new Promise<StudyDeck>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}${path}`);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
    }

    xhr.onload = () => {
      const status = xhr.status;
      const text = xhr.responseText || '';
      if (status >= 200 && status < 300) {
        try {
          resolve(JSON.parse(text) as StudyDeck);
        } catch {
          reject(new Error('Invalid JSON response from server.'));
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
      reject(new Error(detail));
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading file. Check your connection and try again.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Upload timed out. Please try a smaller file or check your connection.'));
    };

    xhr.timeout = 120_000;
    xhr.send(form);
  });
}

async function uploadFile(
  token: string,
  file: { uri: string; name: string; mimeType: string },
  onProgress?: (pct: number) => void
): Promise<StudyDeck> {
  const form = new FormData();
  form.append('file', {
    uri: file.uri,
    name: file.name,
    type: file.mimeType || 'application/octet-stream',
  } as unknown as Blob);
  return uploadFormData(token, '/api/upload-material', form, onProgress);
}

async function uploadImages(
  token: string,
  files: { uri: string; name: string; mimeType: string }[],
  onProgress?: (pct: number) => void
): Promise<StudyDeck> {
  if (files.length === 1) {
    return uploadFile(token, files[0], onProgress);
  }
  const form = new FormData();
  for (const f of files) {
    form.append('files', {
      uri: f.uri,
      name: f.name,
      type: f.mimeType || 'image/jpeg',
    } as unknown as Blob);
  }
  return uploadFormData(token, '/api/upload-images', form, onProgress);
}

export const api = {
  createGuest: () => request<AuthResponse>('/api/auth/guest', { method: 'POST' }),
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
  getMe: (token: string) => request<UserProfile>('/api/me', { token }),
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
  deleteDeck: (token: string, deckId: string) =>
    request<{ deleted: string }>(`/api/decks/${deckId}`, {
      method: 'DELETE',
      token,
    }),
  uploadMaterial: uploadFile,
  uploadImages,
};
