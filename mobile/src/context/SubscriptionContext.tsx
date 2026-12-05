import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { NativeModules, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

import {
  api,
  PaywallEventPayload,
  PublicAppConfig,
  UserEntitlement,
} from '@/api/client';
import { useAuth } from '@/context/AuthContext';

export interface PaywallPlan {
  id: string;
  productId: string;
  title: string;
  periodLabel: string;
  priceString: string;
  price: number;
  weeksInPeriod: number;
  introText: string | null;
  rcPackage: any | null;
}

export type PurchaseResult =
  | { status: 'success' }
  | { status: 'cancelled' }
  | { status: 'pending' }
  | { status: 'error'; message: string };

export interface RestoreResult {
  restored: boolean;
  message: string;
}

interface SubscriptionContextValue {
  publicConfig: PublicAppConfig | null;
  entitlement: UserEntitlement | null;
  plans: PaywallPlan[];
  offeringsState: 'loading' | 'ready' | 'error';
  offeringsError: string | null;
  sdkAvailable: boolean;
  refreshConfig: () => Promise<PublicAppConfig | null>;
  refreshEntitlement: () => Promise<UserEntitlement | null>;
  refreshOfferings: () => Promise<void>;
  purchasePlan: (plan: PaywallPlan, source: string) => Promise<PurchaseResult>;
  restorePurchases: (source: string) => Promise<RestoreResult>;
  logPaywallEvent: (payload: PaywallEventPayload) => void;
}

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

const RC_ENTITLEMENT_ID = process.env.EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID || 'veko_pro';
const RC_IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY || '';
const RC_ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY || '';
// RevenueCat strictly forbids test_ keys in release builds; gate to __DEV__ only
const RC_TEST_KEY = __DEV__ ? process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY || '' : '';

function entitlementCacheKey(userId: string): string {
  const safe = userId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `veko_entitlement_${safe}`;
}

async function readCachedEntitlement(userId: string): Promise<UserEntitlement | null> {
  try {
    const raw = await SecureStore.getItemAsync(entitlementCacheKey(userId));
    return raw ? (JSON.parse(raw) as UserEntitlement) : null;
  } catch {
    return null;
  }
}

async function writeCachedEntitlement(userId: string, ent: UserEntitlement): Promise<void> {
  try {
    await SecureStore.setItemAsync(entitlementCacheKey(userId), JSON.stringify(ent));
  } catch {
    // ignore storage errors
  }
}

function getPurchasesModule(): any | null {
  try {
    if (!NativeModules?.RNPurchases) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-purchases');
    return mod?.default || mod || null;
  } catch {
    return null;
  }
}

function inferPeriodInfo(pkg: any): { title: string; periodLabel: string; weeksInPeriod: number } {
  const pkgType = String(pkg?.packageType || '').toUpperCase();
  const pid = String(pkg?.product?.identifier || '').toLowerCase();
  const subPeriod = String(pkg?.product?.subscriptionPeriod || '').toUpperCase();

  if (pkgType === 'ANNUAL' || subPeriod === 'P1Y' || pid.includes('year') || pid.includes('annual')) {
    return { title: 'Yearly', periodLabel: 'year', weeksInPeriod: 52 };
  }
  if (pkgType === 'MONTHLY' || subPeriod === 'P1M' || pid.includes('month')) {
    return { title: 'Monthly', periodLabel: 'month', weeksInPeriod: 4.345 };
  }
  if (pkgType === 'WEEKLY' || subPeriod === 'P1W' || pid.includes('week')) {
    return { title: 'Weekly', periodLabel: 'week', weeksInPeriod: 1 };
  }
  return {
    title: pkg?.product?.title || 'Pro',
    periodLabel: 'period',
    weeksInPeriod: 1,
  };
}

function formatIntroText(product: any): string | null {
  const intro = product?.introPrice;
  if (!intro) return null;
  const unit = String(intro.periodUnit || '').toLowerCase();
  const count = Number(intro.periodNumberOfUnits || 0);
  if (!count || !unit) return null;
  const unitWord = count === 1 ? unit : `${unit}s`;
  if (Number(intro.price) === 0) {
    return `${count}-${unitWord} free trial, then ${product.priceString}`;
  }
  return `${intro.priceString} for first ${count} ${unitWord}`;
}

export function computeSavingsPercent(plan: PaywallPlan, allPlans: PaywallPlan[]): number | null {
  if (allPlans.length < 2 || plan.price <= 0 || plan.weeksInPeriod <= 1) return null;
  // Compare per-week cost against the shortest-period plan (typically Weekly)
  const baseline = [...allPlans]
    .filter((p) => p.price > 0 && p.weeksInPeriod > 0)
    .sort((a, b) => a.weeksInPeriod - b.weeksInPeriod)[0];
  if (!baseline || baseline.productId === plan.productId) return null;
  const basePerWeek = baseline.price / baseline.weeksInPeriod;
  const planPerWeek = plan.price / plan.weeksInPeriod;
  if (basePerWeek <= 0 || planPerWeek >= basePerWeek) return null;
  const pct = Math.round((1 - planPerWeek / basePerWeek) * 100);
  return pct >= 5 ? pct : null;
}

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { token, user } = useAuth();
  const [publicConfig, setPublicConfig] = useState<PublicAppConfig | null>(null);
  const [entitlement, setEntitlement] = useState<UserEntitlement | null>(null);
  const [plans, setPlans] = useState<PaywallPlan[]>([]);
  const [offeringsState, setOfferingsState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [offeringsError, setOfferingsError] = useState<string | null>(null);

  const configuredRef = useRef(false);
  const loggedInUserRef = useRef<string | null>(null);
  const tokenRef = useRef<string | null>(token);
  const userIdRef = useRef<string | null>(user?.id || null);
  const recentPurchaseAtRef = useRef<number>(0);
  const purchasesRef = useRef<any | null>(getPurchasesModule());
  const sdkAvailable = Boolean(purchasesRef.current);

  useEffect(() => {
    tokenRef.current = token;
    userIdRef.current = user?.id || null;
  }, [token, user?.id]);

  const applyEntitlement = useCallback((ent: UserEntitlement, force = false) => {
    setEntitlement((prev) => {
      // Avoid flickering back to Free right after a confirmed purchase while webhook settles
      const justPurchased = Date.now() - recentPurchaseAtRef.current < 15000;
      if (!force && justPurchased && prev?.entitled && !ent.entitled) {
        return prev;
      }
      if (userIdRef.current) {
        writeCachedEntitlement(userIdRef.current, ent);
      }
      return ent;
    });
  }, []);

  const logPaywallEvent = useCallback(
    (payload: PaywallEventPayload) => {
      if (!token) return;
      api.trackPaywallEvent(token, payload).catch(() => {});
    },
    [token]
  );

  const refreshConfig = useCallback(async () => {
    try {
      const cfg = await api.getPublicConfig();
      setPublicConfig(cfg);
      return cfg;
    } catch {
      return null;
    }
  }, []);

  const refreshEntitlement = useCallback(async () => {
    if (!token) {
      setEntitlement(null);
      return null;
    }
    try {
      const ent = await api.getEntitlement(token);
      applyEntitlement(ent);
      return ent;
    } catch {
      return null;
    }
  }, [applyEntitlement, token]);

  const ensureConfigured = useCallback(
    async (userId?: string) => {
      const Purchases = purchasesRef.current;
      if (!Purchases) return false;
      const platformKey = Platform.OS === 'ios' ? RC_IOS_KEY : RC_ANDROID_KEY;
      const apiKey = platformKey || RC_TEST_KEY;
      if (!apiKey) return false;
      if (!configuredRef.current) {
        if (__DEV__ && Purchases.LOG_LEVEL?.DEBUG && Purchases.setLogLevel) {
          Purchases.setLogLevel(Purchases.LOG_LEVEL.DEBUG);
        }
        Purchases.configure({ apiKey, appUserID: userId || undefined });
        configuredRef.current = true;
        loggedInUserRef.current = userId || null;

        if (typeof Purchases.addCustomerInfoUpdateListener === 'function') {
          Purchases.addCustomerInfoUpdateListener((info: any) => {
            const activeToken = tokenRef.current;
            if (!activeToken) return;
            const activeEnts = info?.entitlements?.active || {};
            const activeEntry = activeEnts[RC_ENTITLEMENT_ID] || Object.values(activeEnts)[0];
            if (activeEntry) {
              recentPurchaseAtRef.current = Date.now();
            }
            api
              .syncEntitlement(activeToken)
              .then((fresh) => {
                if (fresh) applyEntitlement(fresh);
              })
              .catch(() => {});
          });
        }
      } else if (userId && loggedInUserRef.current !== userId) {
        await Purchases.logIn(userId).catch(() => {});
        loggedInUserRef.current = userId;
      }
      return true;
    },
    []
  );

  const refreshOfferings = useCallback(async () => {
    setOfferingsState('loading');
    setOfferingsError(null);
    const Purchases = purchasesRef.current;
    const ready = await ensureConfigured(user?.id);
    if (!Purchases || !ready) {
      setPlans([]);
      setOfferingsState('error');
      setOfferingsError('Store plans are currently unavailable. Check your connection and try again.');
      return;
    }

    try {
      const offerings = await Purchases.getOfferings();
      const available: any[] = offerings?.current?.availablePackages || [];
      if (!available.length) {
        setPlans([]);
        setOfferingsState('error');
        setOfferingsError('No plans are available right now. Please try again shortly.');
        return;
      }

      const mapped: PaywallPlan[] = available.map((pkg) => {
        const info = inferPeriodInfo(pkg);
        return {
          id: String(pkg.identifier || pkg.product?.identifier || info.title),
          productId: String(pkg.product?.identifier || ''),
          title: info.title,
          periodLabel: info.periodLabel,
          priceString: String(pkg.product?.priceString || ''),
          price: Number(pkg.product?.price || 0),
          weeksInPeriod: info.weeksInPeriod,
          introText: formatIntroText(pkg.product),
          rcPackage: pkg,
        };
      });
      setPlans(mapped);
      setOfferingsState('ready');
    } catch (err) {
      setPlans([]);
      setOfferingsState('error');
      setOfferingsError(
        err instanceof Error && err.message
          ? 'Couldn’t load subscription options. Please try again.'
          : 'Couldn’t load subscription options.'
      );
    }
  }, [ensureConfigured, user?.id]);

  // Bootstrap config + entitlement + RevenueCat user identity
  useEffect(() => {
    refreshConfig();
  }, [refreshConfig]);

  useEffect(() => {
    if (!token || !user?.id) {
      setEntitlement(null);
      recentPurchaseAtRef.current = 0;
      if (configuredRef.current && loggedInUserRef.current) {
        loggedInUserRef.current = null;
        const Purchases = purchasesRef.current;
        if (Purchases && typeof Purchases.logOut === 'function') {
          Purchases.logOut().catch(() => {});
        }
      }
      return;
    }
    // Hydrate cached entitlement immediately so returning Pro users never flash Free
    let cancelled = false;
    readCachedEntitlement(user.id).then((cached) => {
      if (!cancelled && cached) {
        setEntitlement((prev) => prev || cached);
      }
    });
    refreshEntitlement();
    ensureConfigured(user.id).then((ok) => {
      if (ok) refreshOfferings();
    });
    return () => {
      cancelled = true;
    };
  }, [ensureConfigured, refreshEntitlement, refreshOfferings, token, user?.id]);

  const purchasePlan = useCallback(
    async (plan: PaywallPlan, source: string): Promise<PurchaseResult> => {
      logPaywallEvent({ event: 'purchase_started', source, product_id: plan.productId });
      const Purchases = purchasesRef.current;
      if (!Purchases || !plan.rcPackage) {
        logPaywallEvent({
          event: 'purchase_failed',
          source,
          product_id: plan.productId,
          outcome: 'sdk_unavailable',
        });
        return {
          status: 'error',
          message: 'In-app purchases aren’t available on this build yet.',
        };
      }

      try {
        const res = await Purchases.purchasePackage(plan.rcPackage);
        const activeEnts = res?.customerInfo?.entitlements?.active || {};
        const activeEntry: any = activeEnts[RC_ENTITLEMENT_ID] || Object.values(activeEnts)[0] || null;
        const hasPro = Boolean(activeEntry);

        if (hasPro) {
          recentPurchaseAtRef.current = Date.now();
          // Optimistically unlock Pro immediately so UI never flashes Free while backend syncs
          const optimistic: UserEntitlement = {
            entitled: true,
            tier: 'pro',
            status: 'active',
            plan_id: plan.productId || 'pro',
            product_id: plan.productId || String(activeEntry?.productIdentifier || ''),
            billing_issue: false,
            grace_period_until: null,
            current_period_end: activeEntry?.expirationDate || null,
            can_start_voice: true,
            block_reason: null,
            voice_returns_at: null,
            remaining_seconds: (publicConfig?.voice_limit_hours || 8) * 3600,
            free_decks_used: entitlement?.free_decks_used ?? 0,
            free_decks_limit: null,
          };
          applyEntitlement(optimistic, true);
        }

        if (token) {
          const synced = await api.syncEntitlement(token).catch(() => null);
          if (synced && synced.entitled) {
            applyEntitlement(synced, true);
          } else if (hasPro) {
            setTimeout(() => {
              api
                .syncEntitlement(token)
                .then((later) => {
                  if (later && later.entitled) applyEntitlement(later, true);
                })
                .catch(() => {});
            }, 1800);
          } else if (synced) {
            applyEntitlement(synced);
          }
        }
        if (hasPro) {
          logPaywallEvent({
            event: 'purchase_succeeded',
            source,
            product_id: plan.productId,
            outcome: 'active',
          });
          return { status: 'success' };
        }
        // Deferred / Ask to Buy completed without immediate active entitlement
        return { status: 'pending' };
      } catch (err: any) {
        if (err?.userCancelled || err?.code === '1' || err?.code === 1) {
          logPaywallEvent({
            event: 'purchase_cancelled',
            source,
            product_id: plan.productId,
            outcome: 'user_cancelled',
          });
          return { status: 'cancelled' };
        }
        const codeStr = String(err?.code || '').toUpperCase();
        const msgLower = String(err?.message || '').toLowerCase();
        if (
          codeStr.includes('PAYMENT_PENDING') ||
          codeStr === '20' ||
          msgLower.includes('pending') ||
          msgLower.includes('deferred') ||
          msgLower.includes('ask to buy')
        ) {
          return { status: 'pending' };
        }
        logPaywallEvent({
          event: 'purchase_failed',
          source,
          product_id: plan.productId,
          outcome: codeStr || 'unknown_error',
        });
        return {
          status: 'error',
          message: 'We couldn’t complete your purchase right now. Please try again.',
        };
      }
    },
    [logPaywallEvent, refreshEntitlement, token]
  );

  const restorePurchases = useCallback(
    async (source: string): Promise<RestoreResult> => {
      logPaywallEvent({ event: 'restore_tapped', source });
      const Purchases = purchasesRef.current;
      if (!Purchases) {
        return { restored: false, message: 'No active subscription found on this device.' };
      }
      try {
        const info = await Purchases.restorePurchases();
        const activeEnts = info?.entitlements?.active || {};
        const activeEntry: any = activeEnts[RC_ENTITLEMENT_ID] || Object.values(activeEnts)[0] || null;
        const hasPro = Boolean(activeEntry);
        if (hasPro) {
          recentPurchaseAtRef.current = Date.now();
          applyEntitlement(
            {
              entitled: true,
              tier: 'pro',
              status: 'active',
              plan_id: String(activeEntry?.productIdentifier || 'pro'),
              product_id: String(activeEntry?.productIdentifier || ''),
              billing_issue: false,
              grace_period_until: null,
              current_period_end: activeEntry?.expirationDate || null,
              can_start_voice: true,
              block_reason: null,
              voice_returns_at: null,
              remaining_seconds: (publicConfig?.voice_limit_hours || 8) * 3600,
              free_decks_used: entitlement?.free_decks_used ?? 0,
              free_decks_limit: null,
            },
            true
          );
        }
        if (token) {
          const synced = await api.syncEntitlement(token).catch(() => null);
          if (synced) applyEntitlement(synced);
        }
        if (hasPro) {
          logPaywallEvent({ event: 'restore_succeeded', source, outcome: 'restored' });
          return { restored: true, message: 'Your Veko Pro subscription has been restored.' };
        }
        return { restored: false, message: 'No active subscription was found for this account.' };
      } catch {
        return {
          restored: false,
          message: 'Couldn’t check your past purchases right now. Please try again.',
        };
      }
    },
    [logPaywallEvent, token]
  );

  const value = useMemo<SubscriptionContextValue>(
    () => ({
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
    }),
    [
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
    ]
  );

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}

export function useSubscription() {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) {
    throw new Error('useSubscription must be used inside SubscriptionProvider');
  }
  return ctx;
}
