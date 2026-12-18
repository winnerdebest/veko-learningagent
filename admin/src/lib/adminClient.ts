export interface AdminOverview {
  kpis: {
    total_users: number;
    new_users_7d: number;
    new_users_30d: number;
    active_pro_users: number;
    trialing_users: number;
    billing_issue_users: number;
    free_users: number;
    total_decks: number;
    revenue_30d_usd: number;
    revenue_all_time_usd: number;
    estimated_mrr_usd: number;
    voice_seconds_7d: number;
    voice_seconds_30d: number;
    voice_sessions_7d: number;
    prompt_tokens_30d: number;
    response_tokens_30d: number;
    thoughts_tokens_30d: number;
    prompt_text_tokens_30d?: number;
    prompt_audio_tokens_30d?: number;
    response_text_tokens_30d?: number;
    response_audio_tokens_30d?: number;
    voice_cost_30d_usd?: number;
    non_voice_cost_30d_usd?: number;
    total_ai_cost_30d_usd?: number;
    gross_margin_pct?: number | null;
    unresolved_crashes?: number;
  };
  daily_series: {
    date: string;
    signups: number;
    voice_minutes: number;
    revenue_usd: number;
  }[];
  recent_events: SubscriptionEventItem[];
}

export interface SubscriptionEventItem {
  id: string;
  user_id: string;
  user_email: string | null;
  user_name: string;
  event_type: string;
  product_id: string;
  price_usd: number;
  currency: string;
  store: string;
  created_at: string | null;
}

export interface AdminUserSummary {
  id: string;
  name: string;
  email: string | null;
  is_guest: boolean;
  default_vibe: string;
  department: string;
  education_level: string;
  tier: "pro" | "free";
  status: string;
  product_id: string;
  provider: string;
  billing_issue: boolean;
  current_period_end: string | null;
  deck_count: number;
  voice_seconds_7d: number;
  voice_seconds_total: number;
  created_at: string | null;
}

export interface AdminUserDetail {
  user: {
    id: string;
    name: string;
    email: string | null;
    is_guest: boolean;
    country: string;
    exam_system: string;
    education_level: string;
    department: string;
    default_vibe: string;
    study_struggle: string;
    onboarding_completed: boolean;
    created_at: string | null;
  };
  entitlement: {
    entitled: boolean;
    tier: string;
    status: string;
    plan_id: string;
    product_id: string;
    billing_issue: boolean;
    grace_period_until: string | null;
    current_period_end: string | null;
    can_start_voice: boolean;
    block_reason: string | null;
    voice_returns_at: string | null;
    remaining_seconds: number;
    free_decks_used: number;
    free_decks_limit: number | null;
  };
  subscription: {
    plan_id: string;
    product_id: string;
    status: string;
    provider: string;
    billing_issue: boolean;
    grace_period_until: string | null;
    current_period_start: string | null;
    current_period_end: string | null;
    auto_renew: boolean;
    updated_at: string | null;
  } | null;
  decks: {
    id: string;
    title: string;
    source_pages: number;
    extraction_mode: string;
    created_at: string | null;
  }[];
  voice_sessions: {
    id: string;
    deck_id: string;
    seconds_used: number;
    prompt_tokens: number;
    response_tokens: number;
    thoughts_tokens: number;
    started_at: string | null;
    ended_at: string | null;
    end_reason: string;
  }[];
  subscription_events: {
    id: string;
    event_type: string;
    product_id: string;
    price_usd: number;
    currency: string;
    store: string;
    created_at: string | null;
  }[];
  paywall_events: {
    id: string;
    event: string;
    source: string;
    product_id: string;
    outcome: string;
    created_at: string | null;
  }[];
}

export interface AdminRevenueResponse {
  days: number;
  summary: {
    gross_usd: number;
    events_count: number;
    by_plan: { product_id: string; count: number; revenue_usd: number }[];
    by_store: Record<string, number>;
    by_event_type: Record<string, number>;
  };
  funnel: {
    source: string;
    counts: Record<string, number>;
    by_source: Record<string, { viewed: number; started: number; succeeded: number }>;
  };
  recent_events: SubscriptionEventItem[];
}

export interface AdminUsageResponse {
  days: number;
  summary: {
    total_sessions: number;
    total_seconds: number;
    total_minutes: number;
    avg_session_seconds: number;
    prompt_tokens: number;
    response_tokens: number;
    thoughts_tokens: number;
    prompt_text_tokens?: number;
    prompt_audio_tokens?: number;
    response_text_tokens?: number;
    response_audio_tokens?: number;
    voice_cost_usd?: number;
    non_voice_cost_usd?: number;
    total_ai_cost_usd?: number;
    cost_per_voice_min_usd?: number;
    non_voice_calls?: number;
    non_voice_by_feature?: Record<
      string,
      { calls: number; prompt_tokens: number; response_tokens: number; est_cost_usd: number }
    >;
    prompt_tokens_per_min: number;
    response_tokens_per_min: number;
    end_reasons: Record<string, number>;
  };
  top_users: {
    user_id: string;
    name: string;
    email: string | null;
    seconds: number;
    sessions: number;
    prompt_tokens: number;
    response_tokens: number;
    est_cost_usd?: number;
  }[];
  recent_sessions: {
    id: string;
    user_id: string;
    user_name: string;
    user_email: string | null;
    deck_id: string;
    deck_title: string;
    seconds_used: number;
    prompt_tokens: number;
    response_tokens: number;
    thoughts_tokens: number;
    prompt_text_tokens?: number;
    prompt_audio_tokens?: number;
    response_text_tokens?: number;
    response_audio_tokens?: number;
    est_cost_usd?: number;
    started_at: string | null;
    end_reason: string;
  }[];
}

export interface AppConfigData {
  paywall_headline: string;
  paywall_subhead: string;
  paywall_benefits: string[];
  voice_limit_hours: number;
  voice_limit_period: string;
  plan_badges: Record<string, { label: string; style: "accent" | "subtle" }>;
  persona_trial_lines: Record<string, string>;
  deck_limit_line: string;
  terms_url: string;
  privacy_url: string;
  free_daily_voice_seconds: number;
  free_voice_window_days?: number;
  free_max_decks: number | null;
  pro_window_seconds: number;
  pro_window_hours: number;
  pro_weekly_pool_seconds: number;
}

export interface CrashReportItem {
  id: string;
  user_id: string | null;
  user_name: string;
  user_email: string | null;
  user_tier: "pro" | "free";
  platform: string;
  os_version: string;
  app_version: string;
  screen: string;
  error_name: string;
  message: string;
  stack: string;
  is_fatal: boolean;
  resolved: boolean;
  created_at: string | null;
}

export interface AdminCrashesResponse {
  open_count: number;
  total_count: number;
  items: CrashReportItem[];
}

export async function adminFetch<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(`/api/admin/${path.replace(/^\/+/, "")}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
    cache: "no-store",
  });

  if (res.status === 401) {
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
    throw new Error("Session expired");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || `Request failed (${res.status})`);
  }
  return data as T;
}

export function formatMoney(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  if (mins < 60) return `${mins}m ${s % 60}s`;
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  return `${hrs}h ${remM}m`;
}

export function formatMinutesShort(seconds: number): string {
  const mins = (seconds || 0) / 60;
  if (mins < 60) return `${mins.toFixed(1)} min`;
  return `${(mins / 60).toFixed(1)} hrs`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function estimateTokenCostUsd(
  promptTokens: number,
  responseTokens: number,
  thoughtsTokens: number,
  inputRatePer1M = 3.0,
  outputRatePer1M = 12.0
): number {
  const inCost = ((promptTokens || 0) / 1_000_000) * inputRatePer1M;
  const outCost = (((responseTokens || 0) + (thoughtsTokens || 0)) / 1_000_000) * outputRatePer1M;
  return inCost + outCost;
}
