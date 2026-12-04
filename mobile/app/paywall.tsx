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
import {
  AudioLines,
  Brain,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react-native';

import { TutorVibe } from '@/api/client';
import { MiniWaveform } from '@/components/onboarding/MiniWaveform';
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

const BENEFIT_ICONS = [AudioLines, CheckCircle2, Brain, Flame] as const;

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
  return `${symbol}${perWeek.toFixed(2)}/wk equivalent`;
}

function SkeletonPlanCard() {
  const { colors } = useTheme();
  const pulse = useSharedValue(0.45);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(0.92, { duration: 750, easing: Easing.out(Easing.ease) }),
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
  allPlans: PaywallPlan[];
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
  const sublineParts = [plan.introText, perWeekSub].filter(Boolean);

  const a11yLabel = [
    plan.title,
    `${plan.priceString} per ${plan.periodLabel}`,
    plan.introText || '',
    perWeekSub || '',
    badgeLabel || '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <AnimatedPressable
      onPress={onSelect}
      onPressIn={() => {
        if (!disabled) scale.value = withSpring(0.98, SPRING_CONFIG);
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
          backgroundColor: selected ? colors.accentSoft : colors.surface,
          borderColor: selected ? colors.accent : colors.borderStrong,
          borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
        },
        pressStyle,
      ]}
    >
      <View style={styles.planLeftCol}>
        <View
          style={[
            styles.radioOuter,
            {
              borderColor: selected ? colors.accent : colors.inkTertiary,
              backgroundColor: selected ? colors.accent : 'transparent',
            },
          ]}
        >
          {selected ? <Check size={12} color={colors.accentInk} strokeWidth={3} /> : null}
        </View>

        <View style={styles.planMetaCol}>
          <View style={styles.planTitleRow}>
            <Text style={[styles.planTitle, { color: colors.ink }]}>{plan.title}</Text>
            {badgeLabel ? (
              <View
                style={[
                  styles.planBadge,
                  {
                    backgroundColor: badgeAccent ? colors.accent : colors.surfaceSubtle,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.planBadgeText,
                    { color: badgeAccent ? colors.accentInk : colors.inkSecondary },
                  ]}
                >
                  {badgeLabel}
                </Text>
              </View>
            ) : null}
          </View>

          {sublineParts.length > 0 ? (
            <Text
              style={[
                styles.planSubline,
                { color: plan.introText ? colors.accent : colors.inkSecondary },
              ]}
            >
              {sublineParts.join(' · ')}
            </Text>
          ) : (
            <Text style={[styles.planSubline, { color: colors.inkSecondary }]}>
              Billed every {plan.periodLabel}
            </Text>
          )}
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
      }, 600);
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
    ? 'Choose a plan above to see exact billing details.'
    : selectedPlan.introText
    ? `${selectedPlan.introText} · Cancel anytime in ${settingsName}.`
    : `${selectedPlan.priceString} billed every ${selectedPlan.periodLabel} · Cancel anytime.`;

  // ---- Outcome Views: Purchase Success & Pending (Ask to Buy) ----
  if (outcomeView === 'success') {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={styles.outcomeWrap}>
          <Animated.View entering={FadeIn.duration(220)} style={styles.heroAvatarAnchor}>
            <View style={[styles.heroHalo, { backgroundColor: colors.accentSoft }]} />
            <VekoCompanion mood={vibe as VekoMood} size={92} speaking={false} />
          </Animated.View>

          <View style={[styles.statusBadge, { backgroundColor: colors.accentSoft }]}>
            <CheckCircle2 size={15} color={colors.accent} strokeWidth={2.5} />
            <Text style={[styles.statusBadgeText, { color: colors.accent }]}>VEKO PRO ACTIVE</Text>
          </View>

          <Text style={[styles.outcomeTitle, { color: colors.ink }]} accessibilityRole="header">
            You’re all set
          </Text>
          <Text style={[styles.outcomeBody, { color: colors.inkSecondary }]}>
            {resumeDeckId
              ? 'Your subscription is active. Taking you right back into your live study session.'
              : 'Your Veko Pro subscription is active and synced across your account.'}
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
            <Clock size={30} color={colors.accent} strokeWidth={2} />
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
      {/* Subtle Native iOS Modal Grabber */}
      <View style={styles.grabberRow}>
        <View style={[styles.grabber, { backgroundColor: colors.borderStrong }]} />
      </View>

      {/* Top Navigation Bar: Brand Pill + 44pt Accessible Close (X) */}
      <View style={styles.topBar}>
        <View style={[styles.brandPill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <MiniWaveform active color={colors.accent} />
          <Text style={[styles.brandPillText, { color: colors.ink }]}>VEKO PRO</Text>
        </View>

        <Pressable
          onPress={dismissToDesk}
          accessibilityRole="button"
          accessibilityLabel="Close subscription screen"
          accessibilityHint="Returns to your Study Desk without subscribing"
          style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
        >
          <X size={19} color={colors.ink} strokeWidth={2.3} />
        </Pressable>
      </View>

      {/* Dev-only state preview strip (never rendered in production builds) */}
      {PAYWALL_DEV_TOOLS_ENABLED ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.devSwitcherRow}
          style={styles.devSwitcherScroll}
        >
          {(['three_plans', 'one_plan', 'loading', 'error', 'pending', 'success'] as const).map(
            (st) => {
              const active = devState === st;
              return (
                <Pressable
                  key={st}
                  onPress={() => applyDevState(st)}
                  accessibilityRole="button"
                  accessibilityLabel={`Preview paywall state ${st}`}
                  style={[
                    styles.devSwitchChip,
                    {
                      backgroundColor: active ? colors.accentSoft : colors.surface,
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.devSwitchText,
                      { color: active ? colors.accent : colors.inkSecondary },
                    ]}
                  >
                    {st}
                  </Text>
                </Pressable>
              );
            }
          )}
        </ScrollView>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Editorial Hero: Veko Character + Clear Apple Title Hierarchy */}
        <Animated.View entering={FadeIn.duration(220)} style={styles.heroSection}>
          <View style={styles.heroAvatarAnchor}>
            <View style={[styles.heroHalo, { backgroundColor: colors.accentSoft }]} />
            <VekoCompanion mood={vibe as VekoMood} size={78} speaking={false} />
          </View>

          <Text style={[styles.headline, { color: colors.ink }]} accessibilityRole="header">
            {headline}
          </Text>

          {subhead ? (
            <Text style={[styles.subhead, { color: colors.inkSecondary }]}>{subhead}</Text>
          ) : null}

          {contextualLine ? (
            <View
              style={[
                styles.contextBubble,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.contextBubbleText, { color: colors.ink }]}>
                {source === 'trial_end' ? `“${contextualLine}”` : contextualLine}
              </Text>
            </View>
          ) : null}
        </Animated.View>

        {/* Plan Selector Section (Put High Up So Pricing Is Clear Without Endless Scrolling) */}
        <View style={styles.sectionBlock} accessibilityRole="radiogroup">
          <Text style={[styles.sectionEyebrow, { color: colors.inkTertiary }]}>
            CHOOSE YOUR PLAN
          </Text>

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
                    entering={FadeInDown.delay(idx * 45).duration(220)}
                  >
                    <PlanOptionCard
                      plan={plan}
                      allPlans={effectivePlans}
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

        {/* What You Get — Native Apple Inset Grouped Card */}
        {benefits.length > 0 || limitLine ? (
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionEyebrow, { color: colors.inkTertiary }]}>
              WHAT’S INCLUDED
            </Text>
            <GroupedCard padded={false}>
              {benefits.map((item, idx) => {
                const IconComp = BENEFIT_ICONS[idx % BENEFIT_ICONS.length];
                return (
                  <View key={idx}>
                    <View style={styles.benefitRow}>
                      <View style={[styles.benefitIconBox, { backgroundColor: colors.accentSoft }]}>
                        <IconComp size={16} color={colors.accent} strokeWidth={2.1} />
                      </View>
                      <Text style={[styles.benefitText, { color: colors.ink }]}>{item}</Text>
                    </View>
                    {idx < benefits.length - 1 ? (
                      <View style={[styles.insetDivider, { backgroundColor: colors.border }]} />
                    ) : null}
                  </View>
                );
              })}

              {/* Calm, Honest Allowance Footer Strip inside the Included Card */}
              {limitLine ? (
                <View
                  style={[
                    styles.allowanceStrip,
                    {
                      backgroundColor: colors.accentSoft,
                      borderTopColor: colors.border,
                    },
                  ]}
                >
                  <ShieldCheck size={16} color={colors.accent} strokeWidth={2.2} />
                  <View style={styles.allowanceTextCol}>
                    <Text style={[styles.allowanceTitle, { color: colors.ink }]}>{limitLine}</Text>
                    <Text style={[styles.allowanceSub, { color: colors.inkSecondary }]}>
                      Includes Chill, Savage & Brainrot vibes, live diagrams, PDF zoom, and quizzes.
                    </Text>
                  </View>
                </View>
              ) : null}
            </GroupedCard>
          </View>
        ) : null}

        {/* Plain-English Fine Print (Honest, Scannable, Apple Review Compliant) */}
        <View style={styles.finePrintSection}>
          <Text style={[styles.sectionEyebrow, { color: colors.inkTertiary }]}>
            GOOD TO KNOW
          </Text>
          <GroupedCard style={styles.finePrintCard}>
            <View style={styles.finePrintRow}>
              <Text style={[styles.finePrintLabel, { color: colors.ink }]}>Transparent billing</Text>
              <Text style={[styles.finePrintBody, { color: colors.inkSecondary }]}>
                Payment is charged to your {storeName} account at confirmation. Any free trial shown
                on a plan converts to the billed price above unless cancelled at least 24 hours
                before the trial ends.
              </Text>
            </View>
            <View style={[styles.fullDivider, { backgroundColor: colors.border }]} />
            <View style={styles.finePrintRow}>
              <Text style={[styles.finePrintLabel, { color: colors.ink }]}>Cancel anytime</Text>
              <Text style={[styles.finePrintBody, { color: colors.inkSecondary }]}>
                Subscriptions renew automatically at the same rate unless turned off at least 24
                hours before renewal. You can manage or cancel anytime in {settingsName}.
              </Text>
            </View>
          </GroupedCard>
        </View>
      </ScrollView>

      {/* Translucent Frosted-Glass Apple Checkout Dock */}
      <View style={[styles.dockOuter, { borderTopColor: colors.border }]}>
        <BlurView intensity={85} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
        <View
          style={[
            styles.dockInner,
            {
              backgroundColor:
                colors.mode === 'dark' ? 'rgba(18, 18, 20, 0.72)' : 'rgba(242, 242, 247, 0.78)',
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  grabberRow: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 2,
  },
  grabber: {
    width: 36,
    height: 4.5,
    borderRadius: 3,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 4,
  },
  topSpacer: {
    width: 44,
    height: 44,
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  brandPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  devSwitcherScroll: {
    flexGrow: 0,
    marginBottom: 4,
  },
  devSwitcherRow: {
    paddingHorizontal: SPACING.md,
    gap: 7,
  },
  devSwitchChip: {
    minHeight: 32,
    paddingHorizontal: 11,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  devSwitchText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  scrollContent: {
    paddingHorizontal: SPACING.md + 2,
    paddingTop: 4,
    paddingBottom: 24,
    gap: 20,
  },

  // Editorial Hero
  heroSection: {
    alignItems: 'center',
    paddingTop: 4,
    gap: 8,
  },
  heroAvatarAnchor: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  heroHalo: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
  },
  headline: {
    fontSize: 27,
    fontWeight: '700',
    letterSpacing: -0.7,
    lineHeight: 33,
    textAlign: 'center',
  },
  subhead: {
    fontSize: 15.5,
    lineHeight: 21.5,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  contextBubble: {
    width: '100%',
    marginTop: 6,
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  contextBubbleText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    fontWeight: '500',
  },

  // Sections
  sectionBlock: {
    gap: 8,
  },
  sectionEyebrow: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.7,
    marginLeft: 4,
  },

  // Plan Cards
  planList: {
    gap: 10,
  },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: RADII.lg,
    paddingHorizontal: 15,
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
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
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
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  planBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  planSubline: {
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '500',
  },
  planPriceCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  priceMain: {
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  pricePeriod: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 1,
  },

  // Skeleton
  skeletonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: RADII.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 15,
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
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  skelBarMed: {
    width: '48%',
    height: 15,
    borderRadius: 7,
  },
  skelBarShort: {
    width: '68%',
    height: 11,
    borderRadius: 5,
  },
  skelPrice: {
    width: 64,
    height: 20,
    borderRadius: 7,
  },
  skelPeriod: {
    width: 44,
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
    marginTop: 4,
  },
  retryText: {
    fontSize: 14.5,
    fontWeight: '600',
  },

  // Feedback
  feedbackBanner: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 12,
  },
  feedbackText: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
  },

  // What's Included (iOS Inset List)
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  benefitIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  benefitText: {
    flex: 1,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '500',
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 59,
  },
  allowanceStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    paddingHorizontal: 15,
    paddingVertical: 13,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  allowanceTextCol: {
    flex: 1,
    gap: 2,
  },
  allowanceTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.15,
  },
  allowanceSub: {
    fontSize: 12.5,
    lineHeight: 17.5,
  },

  // Fine Print
  finePrintSection: {
    gap: 8,
  },
  finePrintCard: {
    padding: 15,
    gap: 12,
  },
  finePrintRow: {
    gap: 3,
  },
  finePrintLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  finePrintBody: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  fullDivider: {
    height: StyleSheet.hairlineWidth,
  },

  // Frosted Glass Sticky Checkout Dock
  dockOuter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  dockInner: {
    paddingHorizontal: SPACING.md + 2,
    paddingTop: 11,
    paddingBottom: Platform.OS === 'ios' ? 26 : 14,
    gap: 8,
  },
  dockSummary: {
    fontSize: 12.5,
    lineHeight: 17,
    textAlign: 'center',
    fontWeight: '500',
  },
  legalLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 14,
  },
  legalLinkBtn: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  legalLinkText: {
    fontSize: 12.5,
    fontWeight: '600',
  },

  // Outcomes (Success / Pending)
  outcomeWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    marginTop: 14,
    marginBottom: 10,
  },
  statusBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  pendingIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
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
  },
});
