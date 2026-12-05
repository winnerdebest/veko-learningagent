import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Check, Clock, RefreshCw, X } from 'lucide-react-native';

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
import { RADII, SPACING, SPRING_CONFIG } from '@/theme/tokens';

export const PAYWALL_DEV_TOOLS_ENABLED =
  __DEV__ && process.env.EXPO_PUBLIC_PAYWALL_DEV_TOOLS === '1';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const DEV_STATES = [
  { id: 'three_plans', label: '3 Plans (Weekly / Monthly / Yearly)' },
  { id: 'one_plan', label: '1 Plan (Weekly Only)' },
  { id: 'loading', label: 'Loading Skeleton' },
  { id: 'error', label: 'Offerings Failed (Retry)' },
  { id: 'pending', label: 'Pending Approval (Ask to Buy)' },
  { id: 'success', label: 'Purchase Success' },
] as const;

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

function formatPerWeekSubline(plan: PaywallPlan): string | null {
  if (plan.weeksInPeriod <= 1 || plan.price <= 0) return null;
  const currencyMatch = plan.priceString.match(/^[^0-9.,\s]+/);
  const symbol = currencyMatch ? currencyMatch[0] : '$';
  const perWeek = plan.price / plan.weeksInPeriod;
  return `${symbol}${perWeek.toFixed(2)}/wk`;
}

function SkeletonPlanCard() {
  const { colors } = useTheme();
  const pulse = useSharedValue(0.45);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(0.9, { duration: 750, easing: Easing.out(Easing.ease) }),
        withTiming(0.45, { duration: 750, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
  }, [pulse]);

  const animStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <Animated.View
      style={[
        styles.skeletonCard,
        { backgroundColor: colors.surface, borderColor: colors.border },
        animStyle,
      ]}
    >
      <View style={styles.skeletonLeft}>
        <View style={[styles.skelCircle, { backgroundColor: colors.surfaceSubtle }]} />
        <View style={{ gap: 7, flex: 1 }}>
          <View style={[styles.skelBarMed, { backgroundColor: colors.surfaceSubtle }]} />
          <View style={[styles.skelBarShort, { backgroundColor: colors.surfaceSubtle }]} />
        </View>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 6 }}>
        <View style={[styles.skelPrice, { backgroundColor: colors.surfaceSubtle }]} />
        <View style={[styles.skelPeriod, { backgroundColor: colors.surfaceSubtle }]} />
      </View>
    </Animated.View>
  );
}

interface PlanOptionCardProps {
  plan: PaywallPlan;
  selected: boolean;
  disabled: boolean;
  badgeLabel: string | null;
  badgeAccent: boolean;
  isSinglePlan: boolean;
  onSelect: () => void;
}

function PlanOptionCard({
  plan,
  selected,
  disabled,
  badgeLabel,
  badgeAccent,
  isSinglePlan,
  onSelect,
}: PlanOptionCardProps) {
  const { colors } = useTheme();
  const scale = useSharedValue(1);

  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const perWeekSub = formatPerWeekSubline(plan);
  const sublineText = plan.introText
    ? perWeekSub
      ? `${plan.introText} · ${perWeekSub}`
      : plan.introText
    : perWeekSub
    ? `Billed every ${plan.periodLabel} · ${perWeekSub}`
    : `Billed every ${plan.periodLabel}`;

  const a11yLabel = [
    plan.title,
    `${plan.priceString} per ${plan.periodLabel}`,
    plan.introText || '',
    perWeekSub ? `${perWeekSub} equivalent` : '',
    badgeLabel || '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <AnimatedPressable
      onPress={onSelect}
      onPressIn={() => {
        if (!disabled) scale.value = withSpring(0.985, SPRING_CONFIG);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, SPRING_CONFIG);
      }}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={a11yLabel}
      accessibilityState={{ selected, disabled }}
      style={[
        styles.planCard,
        isSinglePlan ? styles.planCardSingle : null,
        {
          backgroundColor: colors.surface,
          borderColor: selected ? colors.accent : colors.border,
          borderWidth: selected ? 1.75 : StyleSheet.hairlineWidth,
        },
        pressStyle,
      ]}
    >
      <View style={styles.planLeftCol}>
        <View
          style={[
            styles.radioOuter,
            {
              borderColor: selected ? colors.accent : colors.borderStrong,
              backgroundColor: selected ? colors.accent : 'transparent',
            },
          ]}
        >
          {selected ? <Check size={11} color={colors.accentInk} strokeWidth={3} /> : null}
        </View>

        <View style={styles.planMetaCol}>
          <View style={styles.planTitleRow}>
            <Text style={[styles.planTitle, { color: colors.ink }]}>{plan.title}</Text>
            {badgeLabel ? (
              <View
                style={[
                  styles.planBadge,
                  {
                    backgroundColor: badgeAccent ? colors.accentSoft : colors.surfaceSubtle,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.planBadgeText,
                    { color: badgeAccent ? colors.accent : colors.inkSecondary },
                  ]}
                >
                  {badgeLabel}
                </Text>
              </View>
            ) : null}
          </View>

          <Text
            style={[
              styles.planSubline,
              { color: plan.introText ? colors.ink : colors.inkSecondary },
            ]}
          >
            {sublineText}
          </Text>
        </View>
      </View>

      {/* Dominant Apple-compliant recurring billed price on the right */}
      <View style={styles.planPriceCol}>
        <Text style={[styles.priceMain, { color: colors.ink }]}>{plan.priceString}</Text>
        <Text style={[styles.pricePeriod, { color: colors.inkSecondary }]}>
          / {plan.periodLabel}
        </Text>
      </View>
    </AnimatedPressable>
  );
}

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

  const {
    publicConfig,
    entitlement,
    plans,
    offeringsState,
    offeringsError,
    sdkAvailable,
    refreshConfig,
    refreshEntitlement,
    refreshOfferings,
    purchasePlan,
    restorePurchases,
    logPaywallEvent,
  } = useSubscription();

  const initialDevState = PAYWALL_DEV_TOOLS_ENABLED
    ? rawDevState || (!sdkAvailable ? 'three_plans' : '')
    : '';
  const [devState, setDevState] = useState<string>(initialDevState);
  const [devPickerOpen, setDevPickerOpen] = useState(false);

  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [purchasing, setPurchasing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [restoreNote, setRestoreNote] = useState<string | null>(null);
  const [outcomeView, setOutcomeView] = useState<'none' | 'success' | 'pending'>(
    initialDevState === 'success' ? 'success' : initialDevState === 'pending' ? 'pending' : 'none'
  );

  const viewedLoggedRef = useRef(false);

  const applyDevState = (next: string) => {
    Haptics.selectionAsync().catch(() => {});
    setDevState(next);
    setDevPickerOpen(false);
    setInlineError(null);
    setRestoreNote(null);
    setOutcomeView(next === 'success' ? 'success' : next === 'pending' ? 'pending' : 'none');
  };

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

  // Auto-dismiss if user is already entitled (stale navigation guard)
  useEffect(() => {
    if (!devState && entitlement?.entitled && outcomeView === 'none') {
      if (router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(tabs)');
      }
    }
  }, [devState, entitlement?.entitled, outcomeView, router]);

  // Zero pre-selected upsell when 2+ plans exist; select only when 1 plan exists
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
      }, 550);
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
      // 'cancelled': silent return to paywall, no error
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

  // Config-driven copy (zero hardcoded prices or limits)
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
  const hasFreeTrial = Boolean(selectedPlan?.introText?.toLowerCase().includes('free trial'));

  const ctaLabel = !selectedPlan
    ? 'Select a Plan'
    : hasFreeTrial
    ? 'Start Free Trial'
    : `Continue · ${selectedPlan.priceString}/${selectedPlan.periodLabel}`;

  const billingSummaryLine = !selectedPlan
    ? 'Select a plan to review billing details.'
    : selectedPlan.introText
    ? `${selectedPlan.introText} · Cancel anytime.`
    : `${selectedPlan.priceString} billed every ${selectedPlan.periodLabel} · Cancel anytime.`;

  // ---- Outcome Views: Purchase Success & Pending (Ask to Buy) ----
  if (outcomeView === 'success') {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={styles.outcomeWrap}>
          <Animated.View entering={FadeIn.duration(220)}>
            <VekoCompanion mood={vibe as VekoMood} size={84} speaking={false} />
          </Animated.View>

          <Text style={[styles.outcomeEyebrow, { color: colors.accent }]}>VEKO PRO ACTIVE</Text>
          <Text style={[styles.outcomeTitle, { color: colors.ink }]} accessibilityRole="header">
            You’re all set
          </Text>
          <Text style={[styles.outcomeBody, { color: colors.inkSecondary }]}>
            {resumeDeckId
              ? 'Your subscription is active. Taking you back into your live study session.'
              : 'Your Veko Pro subscription is active across your account.'}
          </Text>
          {devState ? (
            <SpringButton
              label="Back to Paywall"
              onPress={() => applyDevState('three_plans')}
              style={{ marginTop: SPACING.lg, minWidth: 190 }}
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
            <X size={19} color={colors.ink} strokeWidth={2.2} />
          </Pressable>
        </View>
        <View style={styles.outcomeWrap}>
          <View style={[styles.pendingIconWrap, { backgroundColor: colors.surfaceSubtle }]}>
            <Clock size={28} color={colors.accent} strokeWidth={2} />
          </View>
          <Text style={[styles.outcomeTitle, { color: colors.ink }]} accessibilityRole="header">
            Awaiting Approval
          </Text>
          <Text style={[styles.outcomeBody, { color: colors.inkSecondary }]}>
            Your purchase is waiting for store approval (such as Ask to Buy). Once approved, Veko
            Pro unlocks automatically — you can keep browsing your decks and notes right now.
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
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      {/* Minimal Top Bar: Quiet Dev Trigger (dev-only) + Accessible 44pt Close (X) */}
      <View style={styles.topBar}>
        {PAYWALL_DEV_TOOLS_ENABLED ? (
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setDevPickerOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Open paywall preview state switcher"
            style={styles.devTriggerBtn}
          >
            <Text style={[styles.devTriggerText, { color: colors.inkTertiary }]}>Preview</Text>
          </Pressable>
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
          <X size={18} color={colors.ink} strokeWidth={2.2} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Calm, Airy Editorial Hero */}
        <Animated.View entering={FadeIn.duration(220)} style={styles.heroSection}>
          <VekoCompanion mood={vibe as VekoMood} size={68} speaking={false} />

          <Text style={[styles.headline, { color: colors.ink }]} accessibilityRole="header">
            {headline}
          </Text>

          {subhead ? (
            <Text style={[styles.subhead, { color: colors.inkSecondary }]}>{subhead}</Text>
          ) : null}

          {contextualLine ? (
            <Text style={[styles.contextCaption, { color: colors.inkSecondary }]}>
              {source === 'trial_end' ? `“${contextualLine}”` : contextualLine}
            </Text>
          ) : null}
        </Animated.View>

        {/* Plan Selector — Clean, Low-Noise Rows */}
        <View style={styles.planSection} accessibilityRole="radiogroup">
          {effectiveOfferingsState === 'loading' ? (
            <View style={styles.planList} accessibilityLabel="Loading subscription plans">
              <SkeletonPlanCard />
              <SkeletonPlanCard />
            </View>
          ) : effectiveOfferingsState === 'error' ? (
            <GroupedCard style={styles.errorCard}>
              <Text style={[styles.errorTitle, { color: colors.ink }]}>
                Plans couldn’t load right now
              </Text>
              <Text style={[styles.errorBody, { color: colors.inkSecondary }]}>
                {offeringsError ||
                  'Check your internet connection and tap Try Again to load live store pricing.'}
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
                const badgeAccent = configBadge
                  ? configBadge.style === 'accent'
                  : Boolean(savingsPct);

                return (
                  <Animated.View
                    key={plan.productId || plan.id}
                    entering={FadeInDown.delay(idx * 40).duration(210)}
                  >
                    <PlanOptionCard
                      plan={plan}
                      selected={isSelected}
                      disabled={purchasing}
                      badgeLabel={badgeLabel}
                      badgeAccent={badgeAccent}
                      isSinglePlan={effectivePlans.length === 1}
                      onSelect={() => handleSelectPlan(plan)}
                    />
                  </Animated.View>
                );
              })}
            </View>
          )}
        </View>

        {/* Inline Error or Restore Notice */}
        {inlineError ? (
          <Text
            style={[styles.inlineFeedback, { color: colors.danger }]}
            accessibilityLiveRegion="polite"
          >
            {inlineError}
          </Text>
        ) : null}

        {restoreNote ? (
          <Text
            style={[styles.inlineFeedback, { color: colors.inkSecondary }]}
            accessibilityLiveRegion="polite"
          >
            {restoreNote}
          </Text>
        ) : null}

        {/* Open-Canvas Editorial Benefits (No Heavy Card Chrome) */}
        {limitLine || benefits.length > 0 ? (
          <View style={styles.benefitsSection}>
            {limitLine ? (
              <View style={styles.benefitRow}>
                <Check size={16} color={colors.accent} strokeWidth={2.5} style={styles.checkIcon} />
                <Text style={[styles.benefitLeadText, { color: colors.ink }]}>{limitLine}</Text>
              </View>
            ) : null}

            {benefits.map((item, idx) => (
              <View key={idx} style={styles.benefitRow}>
                <Check size={16} color={colors.accent} strokeWidth={2.4} style={styles.checkIcon} />
                <Text style={[styles.benefitText, { color: colors.inkSecondary }]}>{item}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Quiet Apple-Style Fine Print Directly on Canvas */}
        <View style={[styles.finePrintWrap, { borderTopColor: colors.border }]}>
          <Text style={[styles.finePrintText, { color: colors.inkTertiary }]}>
            Payment is charged to your {storeName} account at confirmation. Any free trial shown
            converts to the billed price above unless cancelled at least 24 hours before it ends.
          </Text>
          <Text style={[styles.finePrintText, { color: colors.inkTertiary }]}>
            Subscriptions renew automatically unless turned off at least 24 hours before the end of
            the current period. Manage or cancel anytime in {settingsName}.
          </Text>
        </View>
      </ScrollView>

      {/* Slim Frosted-Glass Apple Checkout Dock */}
      <View style={[styles.dockOuter, { borderTopColor: colors.border }]}>
        <BlurView intensity={80} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
        <View
          style={[
            styles.dockInner,
            {
              backgroundColor:
                colors.mode === 'dark' ? 'rgba(14, 14, 16, 0.78)' : 'rgba(242, 242, 247, 0.82)',
            },
          ]}
        >
          <Text style={[styles.dockSummary, { color: colors.inkSecondary }]}>
            {billingSummaryLine}
          </Text>

          <SpringButton
            label={ctaLabel}
            accessibilityLabel={
              selectedPlan
                ? `${ctaLabel} for ${selectedPlan.title} plan`
                : 'Select a subscription plan first'
            }
            onPress={handleContinue}
            disabled={!selectedPlan || effectiveOfferingsState !== 'ready'}
            loading={purchasing}
          />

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
      </View>

      {/* Compact Dev-Only State Switcher Modal (Never Rendered in Production) */}
      {PAYWALL_DEV_TOOLS_ENABLED ? (
        <Modal
          visible={devPickerOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setDevPickerOpen(false)}
        >
          <Pressable
            style={styles.devModalBackdrop}
            onPress={() => setDevPickerOpen(false)}
          >
            <Pressable
              onPress={() => {}}
              style={[
                styles.devModalSheet,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.devModalTitle, { color: colors.ink }]}>Preview State</Text>
              {sdkAvailable ? (
                <Pressable
                  onPress={() => applyDevState('')}
                  style={[
                    styles.devModalRow,
                    {
                      backgroundColor: devState === '' ? colors.accentSoft : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.devModalRowText,
                      { color: devState === '' ? colors.accent : colors.ink },
                    ]}
                  >
                    Live Store (RevenueCat)
                  </Text>
                  {devState === '' ? <Check size={16} color={colors.accent} strokeWidth={2.4} /> : null}
                </Pressable>
              ) : null}
              {DEV_STATES.map((item) => {
                const active = devState === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => applyDevState(item.id)}
                    style={[
                      styles.devModalRow,
                      {
                        backgroundColor: active ? colors.accentSoft : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.devModalRowText,
                        { color: active ? colors.accent : colors.ink },
                      ]}
                    >
                      {item.label}
                    </Text>
                    {active ? <Check size={16} color={colors.accent} strokeWidth={2.4} /> : null}
                  </Pressable>
                );
              })}
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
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
    paddingTop: 6,
    paddingBottom: 2,
  },
  topSpacer: {
    width: 44,
    height: 44,
  },
  devTriggerBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  devTriggerText: {
    fontSize: 13,
    fontWeight: '500',
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 4,
    paddingBottom: 28,
    gap: 24,
  },

  // Calm Editorial Hero
  heroSection: {
    alignItems: 'center',
    gap: 8,
  },
  headline: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.75,
    lineHeight: 34,
    textAlign: 'center',
    marginTop: 4,
  },
  subhead: {
    fontSize: 15.5,
    lineHeight: 22,
    textAlign: 'center',
    maxWidth: 320,
  },
  contextCaption: {
    fontSize: 13.5,
    lineHeight: 19,
    fontStyle: 'italic',
    textAlign: 'center',
    maxWidth: 310,
    marginTop: 2,
  },

  // Plan Cards
  planSection: {
    gap: 10,
  },
  planList: {
    gap: 10,
  },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 15,
    minHeight: 74,
    gap: 12,
  },
  planCardSingle: {
    paddingVertical: 18,
  },
  planLeftCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planMetaCol: {
    flex: 1,
    gap: 3,
  },
  planTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
  },
  planTitle: {
    fontSize: 16.5,
    fontWeight: '600',
    letterSpacing: -0.25,
  },
  planBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: RADII.pill,
  },
  planBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  planSubline: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  planPriceCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  priceMain: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.45,
    fontVariant: ['tabular-nums'],
  },
  pricePeriod: {
    fontSize: 12.5,
    marginTop: 1,
  },

  // Skeleton
  skeletonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 17,
    minHeight: 74,
    gap: 12,
  },
  skeletonLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  skelCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  skelBarMed: {
    width: '46%',
    height: 15,
    borderRadius: 7,
  },
  skelBarShort: {
    width: '66%',
    height: 11,
    borderRadius: 5,
  },
  skelPrice: {
    width: 62,
    height: 20,
    borderRadius: 7,
  },
  skelPeriod: {
    width: 42,
    height: 11,
    borderRadius: 5,
  },

  // Error card
  errorCard: {
    alignItems: 'center',
    gap: 8,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '600',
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
    marginTop: 4,
  },
  retryText: {
    fontSize: 14.5,
    fontWeight: '600',
  },

  // Inline feedback
  inlineFeedback: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    paddingHorizontal: 8,
  },

  // Open-Canvas Editorial Benefits
  benefitsSection: {
    paddingHorizontal: 6,
    gap: 12,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
  },
  checkIcon: {
    marginTop: 2,
  },
  benefitLeadText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  benefitText: {
    flex: 1,
    fontSize: 14.5,
    lineHeight: 20.5,
  },

  // Quiet Apple Fine Print
  finePrintWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 16,
    paddingHorizontal: 6,
    gap: 8,
  },
  finePrintText: {
    fontSize: 12,
    lineHeight: 17.5,
  },

  // Slim Frosted Checkout Dock
  dockOuter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  dockInner: {
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 24 : 12,
    gap: 8,
  },
  dockSummary: {
    fontSize: 12.5,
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
    paddingHorizontal: 6,
  },
  legalLinkText: {
    fontSize: 12.5,
    fontWeight: '500',
  },

  // Outcomes (Success / Pending)
  outcomeWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  outcomeEyebrow: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.9,
    marginTop: 14,
    marginBottom: 6,
  },
  pendingIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  outcomeTitle: {
    fontSize: 25,
    fontWeight: '700',
    letterSpacing: -0.5,
    textAlign: 'center',
    marginBottom: 8,
  },
  outcomeBody: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    maxWidth: 310,
  },

  // Dev Preview Sheet
  devModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.42)',
    justifyContent: 'flex-end',
    padding: 16,
    paddingBottom: 28,
  },
  devModalSheet: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 4,
  },
  devModalTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 6,
    paddingHorizontal: 8,
  },
  devModalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  devModalRowText: {
    fontSize: 14.5,
    fontWeight: '500',
  },
});
