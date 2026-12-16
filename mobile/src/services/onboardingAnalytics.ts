/**
 * Anonymous, privacy-safe per-step onboarding analytics helper.
 * STRICT PRIVACY RULE: Never accept or emit age, birth year, under-13 state, name, or email.
 */
export type OnboardingAnalyticsEvent =
  | { name: 'onboarding_welcome_viewed'; theme_mode: 'paper' | 'dark' }
  | { name: 'onboarding_name_completed'; step_index: number }
  | { name: 'onboarding_goal_selected'; goal_id: string }
  | { name: 'onboarding_subject_selected'; subject_chip_id: string }
  | { name: 'onboarding_tutor_sample_played'; vibe: 'chill' | 'savage' | 'brainrot' }
  | { name: 'onboarding_tutor_selected'; vibe: 'chill' | 'savage' | 'brainrot' }
  | { name: 'onboarding_miniquiz_answered'; subject_chip_id: string; vibe: 'chill' | 'savage' | 'brainrot'; correct: boolean; skipped?: boolean }
  | { name: 'onboarding_plan_cta_tapped'; vibe: 'chill' | 'savage' | 'brainrot'; is_authenticated: boolean }
  | { name: 'onboarding_first_upload_completed'; page_count: number; chapter_count: number }
  | { name: 'onboarding_first_session_started'; vibe: 'chill' | 'savage' | 'brainrot' };

export function trackOnboardingEvent(event: OnboardingAnalyticsEvent): void {
  if (__DEV__) {
    console.log('[VekoAnalytics]', event.name, JSON.stringify(event));
  }
}
