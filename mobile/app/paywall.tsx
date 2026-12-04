import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { Check, CheckCircle2, Clock, RefreshCw, X } from 'lucide-react-native';

import { TutorVibe } from '@/api/client';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { SpringButton } from '@/components/ui/SpringButton';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import {
  computeSavingsPercent,
  PaywallPlan,
  useSubscription,
} from '@/context/SubscriptionContext';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

export const PAYWALL_DEV_TOOLS_ENABLED =
  __DEV__ && process.env.EXPO_PUBLIC_PAYWALL_DEV_TOOLS === '1';

const DEV_PREVIEW_PLANS_1: PaywallPlan[] = [
  {
    id: '$rc_weekly',
    productId: 'veko_pro_weekly',
    title: 'Weekly',
    periodLabel: 'week',
    priceString: '$3.99',
    price: 3.99,
    weeksInPeriod: 1,
    introText: null,
    rcPackage: null,
  },
];

const DEV_PREVIEW_PLANS_3: PaywallPlan[] = [
  ...DEV_PREVIEW_PLANS_1,
  {
    id: '$rc_monthly',
    productId: 'veko_pro_monthly',
    title: 'Monthly',
    periodLabel: 'month',
    priceString: '$9.99',
    price: 9.99,
    weeksInPeriod: 4.345,
    introText: null,
    rcPackage: null,
  },
  {
    id: '$rc_annual',
    productId: 'veko_pro_yearly',
    title: 'Yearly',
    periodLabel: 'year',
    priceString: '$59.99',
    price: 59.99,
    weeksInPeriod: 52,
    introText: '3-day free trial, then $59.99',
    rcPackage: null,
  },
];

export default function PaywallScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const {
    source: rawSource,
    vibe: rawVibe,
    resumeDeckId,
    resumeTitle,
    devState: rawDevState,
  } = useLocalSearchParams<{
    source?: string;
    vibe?: string;
    resumeDeckId?: string;
    resumeTitle?: string;
    devState?: string;
  }>();

  const source = rawSource || 'settings';
  const vibe = (rawVibe as TutorVibe) || 'chill';
  const devState = PAYWALL_DEV_TOOLS_ENABLED ? rawDevState || '' : '';

  const {
    publicConfig,
    entitlement,
    plans,
    offeringsState,
    offeringsError,
    refreshConfig,
    refreshEntitlement,
    refreshOfferings,
    purchasePlan,
    restorePurchases,
    logPaywallEvent,
  } = useSubscription();

  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [purchasing, setPurchasing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [restoreNote, setRestoreNote] = useState<string | null>(null);
  const [outcomeView, setOutcomeView] = useState<'none' | 'success' | 'pending'>(
    devState === 'success' ? 'success' : devState === 'pending' ? 'pending' : 'none'
  );

  const viewedLoggedRef = useRef(false);

  // Determine active plans & offerings status (allowing dev preview states when enabled)
  const effectiveOfferingsState: 'loading' | 'ready' | 'error' = useMemo(() => {
    if (devState === 'loading') return 'loading';
    if (devState === 'error') return 'error';
    if (devState === 'one_plan' || devState === 'three_plans') return 'ready';
    return offeringsState;
  }, [devState, offeringsState]);

  const effectivePlans: PaywallPlan[] = useMemo(() => {
    if (devState === 'one_plan') return DEV_PREVIEW_PLANS_1;
    if (devState === 'three_plans') return DEV_PREVIEW_PLANS_3;
    return plans;
  }, [devState, plans]);

  // Refresh public config & check for stale entitlement on open
  useEffect(() => {
    if (!viewedLoggedRef.current && !devState) {
      viewedLoggedRef.current = true;
      logPaywallEvent({ event: 'paywall_viewed', source });
    }
    if (!publicConfig) refreshConfig();
    if (!devState) {
      refreshEntitlement().then((fresh) => {
        if (fresh?.entitled) {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/(tabs)');
          }
        }
      });
      if (offeringsState === 'error' || plans.length === 0) {
        refreshOfferings();
      }
    }
  }, [
    devState,
    logPaywallEvent,
    offeringsState,
    plans.length,
    publicConfig,
    refreshConfig,
    refreshEntitlement,
    refreshOfferings,
    router,
    source,
  ]);

  // Auto-dismiss if entitlement became active while mounted (stale state)
  useEffect(() => {
    if (!devState && entitlement?.entitled && outcomeView === 'none') {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)');
      }
    }
  }, [devState, entitlement?.entitled, outcomeView, router]);

  // Never pre-select an upsell when multiple plans exist; auto-select only when 1 plan exists
  useEffect(() => {
    if (effectivePlans.length === 1) {
      setSelectedProductId(effectivePlans[0].productId);
    } else if (
      selectedProductId &&
      !effectivePlans.some((p) => p.productId === selectedProductId)
    ) {
      setSelectedProductId(null);
    }
  }, [effectivePlans, selectedProductId]);

  const selectedPlan = useMemo(
    () => effectivePlans.find((p) => p.productId === selectedProductId) || null,
    [effectivePlans, selectedProductId]
  );

  const dismissToDesk = () => {
    Haptics.selectionAsync().catch(() => {});
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const finishSuccessNavigation = () => {
    if (resumeDeckId) {
      router.replace({
        pathname: '/session/[id]',
        params: {
          id: resumeDeckId,
          vibe,
          title: resumeTitle || 'Study Session',
        },
      });
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleSelectPlan = (plan: PaywallPlan) => {
    if (purchasing) return;
    Haptics.selectionAsync().catch(() => {});
    setInlineError(null);
    setRestoreNote(null);
    setSelectedProductId(plan.productId);
    if (!devState) {
      logPaywallEvent({
        event: 'plan_selected',
        source,
        product_id: plan.productId,
      });
    }
  };

  const handleContinue = async () => {
    if (!selectedPlan || purchasing) return;
    setInlineError(null);
    setRestoreNote(null);

    if (devState) {
      setPurchasing(true);
      setTimeout(() => {
        setPurchasing(false);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setOutcomeView('success');
      }, 650);
      return;
    }

    setPurchasing(true);
    try {
      const res = await purchasePlan(selectedPlan, source);
      if (res.status === 'success') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setOutcomeView('success');
        setTimeout(() => {
          finishSuccessNavigation();
        }, 1250);
      } else if (res.status === 'pending') {
        setOutcomeView('pending');
      } else if (res.status === 'error') {
        setInlineError(res.message);
      }
      // 'cancelled': silently stay on paywall with no error
    } finally {
      setPurchasing(false);
    }
  };

  const handleRestore = async () => {
    if (restoring || purchasing) return;
    Haptics.selectionAsync().catch(() => {});
    setInlineError(null);
    setRestoreNote(null);
    setRestoring(true);
    try {
      const res = await restorePurchases(source);
      if (res.restored) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setOutcomeView('success');
        setTimeout(() => {
          finishSuccessNavigation();
        }, 1250);
      } else {
        setRestoreNote(res.message);
      }
    } finally {
      setRestoring(false);
    }
  };

  const openLegalUrl = (url?: string) => {
    if (!url) return;
    Haptics.selectionAsync().catch(() => {});
    WebBrowser.openBrowserAsync(url).catch(() => {});
  };

  // Config-driven copy (never hardcoded limits or fallback prices)
  const headline = publicConfig?.paywall_headline || 'Veko Pro';
  const subhead = publicConfig?.paywall_subhead || '';
  const benefits = publicConfig?.paywall_benefits || [];
  const limitLine =
    publicConfig && publicConfig.voice_limit_hours > 0 && publicConfig.voice_limit_period
      ? `Up to ${publicConfig.voice_limit_hours} ${
          publicConfig.voice_limit_hours === 1 ? 'hour' : 'hours'
        } of live voice per ${publicConfig.voice_limit_period}`
      : null;

  const contextualLine =
    source === 'trial_end'
      ? publicConfig?.persona_trial_lines?.[vibe] || null
      : source === 'upload'
      ? publicConfig?.deck_limit_line || null
      : null;

  const storeName = Platform.OS === 'ios' ? 'Apple ID' : 'Google Play';
  const settingsName = Platform.OS === 'ios' ? 'iPhone Settings' : 'Google Play Settings';

  // ---- Outcome Views: Purchase Success & Pending (Ask to Buy / Deferred) ----
  if (outcomeView === 'success') {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={styles.outcomeWrap}>
          <Animated.View
            entering={FadeIn.duration(220)}
            style={[styles.outcomeBadge, { backgroundColor: colors.accentSoft }]}
          >
            <CheckCircle2 size={38} color={colors.accent} strokeWidth={2} />
          </Animated.View>
          <Text
            style={[styles.outcomeTitle, { color: colors.ink }]}
            accessibilityRole="header"
          >
            You’re on Veko Pro
          </Text>
          <Text style={[styles.outcomeBody, { color: colors.inkSecondary }]}>
            {resumeDeckId
              ? 'Your subscription is active. Heading right back into your study session.'
              : 'Your subscription is active and synced across your account.'}
          </Text>
          {devState ? (
            <SpringButton
              label="Done"
              onPress={dismissToDesk}
              style={{ marginTop: SPACING.lg, minWidth: 180 }}
            />
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  if (outcomeView === 'pending') {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={styles.topBar}>
          <View style={styles.topSpacer} />
          <Pressable
            onPress={dismissToDesk}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
          >
            <X size={20} color={colors.ink} strokeWidth={2.2} />
          </Pressable>
        </View>
        <View style={styles.outcomeWrap}>
          <View style={[styles.outcomeBadge, { backgroundColor: colors.surfaceSubtle }]}>
            <Clock size={34} color={colors.accent} strokeWidth={2} />
          </View>
          <Text
            style={[styles.outcomeTitle, { color: colors.ink }]}
            accessibilityRole="header"
          >
            Awaiting Approval
          </Text>
          <Text style={[styles.outcomeBody, { color: colors.inkSecondary }]}>
            Your purchase is pending approval (for example, Ask to Buy). Once approved, Veko Pro
            unlocks automatically — you can keep reviewing your decks and notes in the meantime.
          </Text>
          <SpringButton
            label="Back to Study Desk"
            onPress={dismissToDesk}
            style={{ marginTop: SPACING.lg, width: '100%' }}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      {/* Top Bar with 44pt accessible Close (X) button */}
      <View style={styles.topBar}>
        {devState ? (
          <View style={[styles.devPill, { backgroundColor: colors.surfaceSubtle }]}>
            <Text style={[styles.devPillText, { color: colors.inkSecondary }]}>
              DEV · {devState}
            </Text>
          </View>
        ) : (
          <View style={styles.topSpacer} />
        )}
        <Pressable
          onPress={dismissToDesk}
          accessibilityRole="button"
          accessibilityLabel="Close subscription screen"
          accessibilityHint="Returns to your Study Desk without subscribing"
          style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
        >
          <X size={20} color={colors.ink} strokeWidth={2.2} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Contextual Persona / Upload Opener */}
        {source === 'trial_end' ? (
          <Animated.View entering={FadeIn.duration(220)} style={styles.personaWrap}>
            <VekoCompanion mood={vibe as VekoMood} size={74} speaking={false} />
            {contextualLine ? (
              <GroupedCard style={styles.personaBubble}>
                <Text style={[styles.personaText, { color: colors.ink }]}>{contextualLine}</Text>
              </GroupedCard>
            ) : null}
          </Animated.View>
        ) : contextualLine ? (
          <GroupedCard style={styles.contextCard}>
            <Text style={[styles.contextText, { color: colors.ink }]}>{contextualLine}</Text>
          </GroupedCard>
        ) : null}

        {/* Clear iOS Typography Hierarchy */}
        <View style={styles.headerBlock}>
          <Text
            style={[styles.headline, { color: colors.ink }]}
            accessibilityRole="header"
          >
            {headline}
          </Text>
          {subhead ? (
            <Text style={[styles.subhead, { color: colors.inkSecondary }]}>{subhead}</Text>
          ) : null}
          {limitLine ? (
            <View style={[styles.limitPill, { backgroundColor: colors.accentSoft }]}>
              <Text style={[styles.limitPillText, { color: colors.accent }]}>{limitLine}</Text>
            </View>
          ) : null}
        </View>

        {/* Config-driven Benefits */}
        {benefits.length > 0 ? (
          <GroupedCard style={styles.benefitsCard}>
            <View style={styles.benefitsList}>
              {benefits.map((item, idx) => (
                <View key={idx} style={styles.benefitRow}>
                  <View style={[styles.checkDot, { backgroundColor: colors.accentSoft }]}>
                    <Check size={13} color={colors.accent} strokeWidth={2.8} />
                  </View>
                  <Text style={[styles.benefitText, { color: colors.ink }]}>{item}</Text>
                </View>
              ))}
            </View>
          </GroupedCard>
        ) : null}

        {/* Adaptive Plan Cards (1, 2, or 3 plans from RevenueCat offerings) */}
        <View style={styles.plansSection} accessibilityRole="radiogroup">
          {effectiveOfferingsState === 'loading' ? (
            <View style={styles.skeletonStack} accessibilityLabel="Loading subscription plans">
              {[0, 1].map((i) => (
                <View
                  key={i}
                  style={[
                    styles.skeletonCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.skelLineShort, { backgroundColor: colors.surfaceSubtle }]} />
                  <View style={[styles.skelLineWide, { backgroundColor: colors.surfaceSubtle }]} />
                </View>
              ))}
            </View>
          ) : effectiveOfferingsState === 'error' ? (
            <GroupedCard style={styles.errorCard}>
              <Text style={[styles.errorTitle, { color: colors.ink }]}>
                Couldn’t load plans right now
              </Text>
              <Text style={[styles.errorBody, { color: colors.inkSecondary }]}>
                {offeringsError || 'Check your connection and try again to see live store pricing.'}
              </Text>
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  refreshOfferings();
                }}
                accessibilityRole="button"
                accessibilityLabel="Retry loading subscription plans"
                style={[styles.retryBtn, { backgroundColor: colors.surfaceSubtle }]}
              >
                <RefreshCw size={15} color={colors.ink} strokeWidth={2.2} />
                <Text style={[styles.retryText, { color: colors.ink }]}>Try Again</Text>
              </Pressable>
            </GroupedCard>
          ) : (
            <View style={styles.planList}>
              {effectivePlans.map((plan, idx) => {
                const isSelected = selectedProductId === plan.productId;
                const configBadge = publicConfig?.plan_badges?.[plan.productId] || null;
                const savingsPct = computeSavingsPercent(plan, effectivePlans);
                const badgeLabel =
                  configBadge?.label || (savingsPct ? `Save ${savingsPct}%` : null);
                const badgeIsAccent =
                  configBadge ? configBadge.style === 'accent' : Boolean(savingsPct);

                const a11yLabel = [
                  plan.title,
                  `${plan.priceString} per ${plan.periodLabel}`,
                  plan.introText || '',
                  badgeLabel || '',
                ]
                  .filter(Boolean)
                  .join(', ');

                return (
                  <Animated.View
                    key={plan.productId || plan.id}
                    entering={FadeInDown.delay(idx * 45).duration(220)}
                  >
                    <Pressable
                      onPress={() => handleSelectPlan(plan)}
                      disabled={purchasing}
                      accessibilityRole="radio"
                      accessibilityLabel={a11yLabel}
                      accessibilityState={{ selected: isSelected, disabled: purchasing }}
                      style={[
                        styles.planCard,
                        {
                          backgroundColor: isSelected ? colors.accentSoft : colors.surface,
                          borderColor: isSelected ? colors.accent : colors.borderStrong,
                          borderWidth: isSelected ? 2 : StyleSheet.hairlineWidth,
                        },
                      ]}
                    >
                      <View style={styles.planTopRow}>
                        <View style={styles.planTitleRow}>
                          <View
                            style={[
                              styles.radioOuter,
                              {
                                borderColor: isSelected ? colors.accent : colors.inkTertiary,
                                backgroundColor: isSelected ? colors.accent : 'transparent',
                              },
                            ]}
                          >
                            {isSelected ? (
                              <Check size={12} color={colors.accentInk} strokeWidth={3} />
                            ) : null}
                          </View>
                          <Text style={[styles.planTitle, { color: colors.ink }]}>
                            {plan.title}
                          </Text>
                        </View>

                        {badgeLabel ? (
                          <View
                            style={[
                              styles.planBadge,
                              {
                                backgroundColor: badgeIsAccent
                                  ? colors.accent
                                  : colors.surfaceSubtle,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.planBadgeText,
                                { color: badgeIsAccent ? colors.accentInk : colors.inkSecondary },
                              ]}
                            >
                              {badgeLabel}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.priceRow}>
                        <Text style={[styles.priceMain, { color: colors.ink }]}>
                          {plan.priceString}
                        </Text>
                        <Text style={[styles.pricePeriod, { color: colors.inkSecondary }]}>
                          / {plan.periodLabel}
                        </Text>
                      </View>

                      {plan.introText ? (
                        <Text style={[styles.introTerms, { color: colors.accent }]}>
                          {plan.introText}
                        </Text>
                      ) : null}
                    </Pressable>
                  </Animated.View>
                );
              })}
            </View>
          )}
        </View>

        {/* Inline error or restore status */}
        {inlineError ? (
          <View
            style={[
              styles.feedbackBanner,
              { backgroundColor: colors.surface, borderColor: colors.danger },
            ]}
            accessibilityLiveRegion="polite"
          >
            <Text style={[styles.feedbackText, { color: colors.danger }]}>{inlineError}</Text>
          </View>
        ) : null}

        {restoreNote ? (
          <View
            style={[
              styles.feedbackBanner,
              { backgroundColor: colors.surface, borderColor: colors.borderStrong },
            ]}
            accessibilityLiveRegion="polite"
          >
            <Text style={[styles.feedbackText, { color: colors.inkSecondary }]}>{restoreNote}</Text>
          </View>
        ) : null}

        {/* Apple Review Legal Disclosure & Links (all >= 44pt tap targets) */}
        <View style={styles.legalBlock}>
          <Text style={[styles.disclosureText, { color: colors.inkTertiary }]}>
            Payment will be charged to your {storeName} account at confirmation of purchase.
            Subscriptions renew automatically unless cancelled at least 24 hours before the end of
            the current period. Manage or cancel anytime in {settingsName}.
          </Text>

          <View style={styles.legalLinksRow}>
            <Pressable
              onPress={handleRestore}
              disabled={restoring || purchasing}
              accessibilityRole="button"
              accessibilityLabel="Restore Purchases"
              style={styles.legalLinkBtn}
            >
              {restoring ? (
                <ActivityIndicator size="small" color={colors.inkSecondary} />
              ) : (
                <Text style={[styles.legalLinkText, { color: colors.inkSecondary }]}>
                  Restore Purchases
                </Text>
              )}
            </Pressable>

            {publicConfig?.terms_url ? (
              <Pressable
                onPress={() => openLegalUrl(publicConfig.terms_url)}
                accessibilityRole="link"
                accessibilityLabel="Terms of Service"
                style={styles.legalLinkBtn}
              >
                <Text style={[styles.legalLinkText, { color: colors.inkSecondary }]}>Terms</Text>
              </Pressable>
            ) : null}

            {publicConfig?.privacy_url ? (
              <Pressable
                onPress={() => openLegalUrl(publicConfig.privacy_url)}
                accessibilityRole="link"
                accessibilityLabel="Privacy Policy"
                style={styles.legalLinkBtn}
              >
                <Text style={[styles.legalLinkText, { color: colors.inkSecondary }]}>Privacy</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </ScrollView>

      {/* Sticky Footer with Single Primary CTA */}
      <View style={[styles.footer, { backgroundColor: colors.bg, borderTopColor: colors.border }]}>
        <SpringButton
          label={
            selectedPlan
              ? `Continue · ${selectedPlan.priceString}/${selectedPlan.periodLabel}`
              : 'Select a Plan'
          }
          accessibilityLabel={
            selectedPlan
              ? `Continue with ${selectedPlan.title} plan for ${selectedPlan.priceString} per ${selectedPlan.periodLabel}`
              : 'Select a subscription plan first'
          }
          onPress={handleContinue}
          disabled={!selectedPlan || effectiveOfferingsState !== 'ready'}
          loading={purchasing}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.xs,
  },
  topSpacer: {
    width: 44,
    height: 44,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  devPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  devPillText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xl,
    gap: SPACING.md,
  },
  personaWrap: {
    alignItems: 'center',
    gap: SPACING.sm,
  },
  personaBubble: {
    width: '100%',
    padding: 14,
  },
  personaText: {
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
    fontWeight: '500',
  },
  contextCard: {
    padding: 14,
  },
  contextText: {
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '500',
  },
  headerBlock: {
    gap: 8,
  },
  headline: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.6,
    lineHeight: 34,
  },
  subhead: {
    fontSize: 16,
    lineHeight: 22,
  },
  limitPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    marginTop: 2,
  },
  limitPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  benefitsCard: {
    padding: 16,
  },
  benefitsList: {
    gap: 11,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  checkDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  benefitText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
  },
  plansSection: {
    marginTop: 2,
  },
  planList: {
    gap: 10,
  },
  planCard: {
    borderRadius: RADII.lg,
    paddingHorizontal: 16,
    paddingVertical: 15,
    minHeight: 76,
    gap: 6,
  },
  planTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  planTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  planBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  planBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    paddingLeft: 32,
  },
  priceMain: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  pricePeriod: {
    fontSize: 15,
    fontWeight: '500',
  },
  introTerms: {
    fontSize: 13.5,
    fontWeight: '600',
    paddingLeft: 32,
  },
  skeletonStack: {
    gap: 10,
  },
  skeletonCard: {
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    minHeight: 82,
    gap: 10,
  },
  skelLineShort: {
    width: '36%',
    height: 14,
    borderRadius: 7,
  },
  skelLineWide: {
    width: '62%',
    height: 20,
    borderRadius: 8,
  },
  errorCard: {
    alignItems: 'center',
    gap: 8,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  errorBody: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: RADII.pill,
    marginTop: 6,
  },
  retryText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  feedbackBanner: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 12,
  },
  feedbackText: {
    fontSize: 14,
    lineHeight: 19,
    textAlign: 'center',
  },
  legalBlock: {
    gap: 8,
    marginTop: 4,
  },
  disclosureText: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  legalLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 16,
  },
  legalLinkBtn: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  legalLinkText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  footer: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 12,
    paddingBottom: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  outcomeWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  outcomeBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  outcomeTitle: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
    textAlign: 'center',
    marginBottom: 10,
  },
  outcomeBody: {
    fontSize: 15.5,
    lineHeight: 22,
    textAlign: 'center',
  },
});
