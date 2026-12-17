import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { useFocusEffect, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  ChevronRight,
  Coffee,
  FileText,
  Flame,
  LogOut,
  Mail,
  Moon,
  Pencil,
  Shield,
  ShieldCheck,
  Target,
  Trash2,
  Zap,
} from 'lucide-react-native';

import { api, TutorVibe } from '@/api/client';
import { MiniWaveform } from '@/components/onboarding/MiniWaveform';
import { GroupedCard } from '@/components/ui/GroupedCard';
import { VekoCompanion, VekoMood } from '@/components/veko/VekoCompanion';
import { useAuth } from '@/context/AuthContext';
import { useSubscription } from '@/context/SubscriptionContext';
import {
  cancelAllScheduledReminders,
  DEFAULT_NOTIFICATION_PREFS,
  loadNotificationPrefs,
  NotificationPrefs,
  registerPushTokenIfPermitted,
  requestNotificationPermission,
  saveNotificationPrefs,
  syncDailyStudyReminder,
  unregisterPushTokenOnSignOut,
} from '@/services/notifications';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

const VIBES: {
  id: TutorVibe;
  label: string;
  quote: string;
  icon: typeof Coffee;
}[] = [
  {
    id: 'chill',
    label: 'Chill',
    quote: '“Calm pace, zero judgment. We’ll get through this.”',
    icon: Coffee,
  },
  {
    id: 'savage',
    label: 'Savage',
    quote: '“Playful roasts, zero excuses. You’re passing this.”',
    icon: Flame,
  },
  {
    id: 'brainrot',
    label: 'Brainrot',
    quote: '“Wild analogies, maximum aura, zero boredom.”',
    icon: Zap,
  },
];

export default function ProfileScreen() {
  const router = useRouter();
  const { colors, mode, toggleMode } = useTheme();
  const { token, user, saveOnboarding, signOut, deleteAccount } = useAuth();
  const { entitlement, publicConfig, refreshEntitlement } = useSubscription();

  const [deckCount, setDeckCount] = useState(0);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => {
    loadNotificationPrefs().then(setNotifPrefs).catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      api
        .listDecks(token)
        .then((list) => setDeckCount(list.length))
        .catch(() => {});
      refreshEntitlement();
    }, [refreshEntitlement, token])
  );

  const openManageSubscriptions = () => {
    Haptics.selectionAsync().catch(() => {});
    const url =
      Platform.OS === 'ios'
        ? 'https://apps.apple.com/account/subscriptions'
        : 'https://play.google.com/store/account/subscriptions';
    Linking.openURL(url).catch(() => {});
  };

  const GOAL_DISPLAY: Record<string, string> = {
    'Cramming last minute': 'Ace an upcoming exam',
    'Zoning out reading PDFs': 'Stop zoning out on PDFs',
    'Blanking during exams': 'Stop blanking on tests',
    'Dense complex concepts': 'Make hard topics click',
  };
  const focusDisplay =
    (user?.study_struggle && GOAL_DISPLAY[user.study_struggle]) ||
    user?.study_struggle ||
    'Active Recall';
  const activeVibe: TutorVibe = user?.default_vibe || 'chill';
  const activeVibeObj = VIBES.find((v) => v.id === activeVibe) || VIBES[0];

  const freeRemainingMins = Math.max(
    0,
    Math.ceil(
      (entitlement?.remaining_seconds ?? publicConfig?.free_daily_voice_seconds ?? 300) / 60
    )
  );
  const voiceAllowanceText =
    'Longer live voice study sessions, adaptive quizzes, and Coach Reviews.';
  const renewalLabel = (() => {
    if (!entitlement?.current_period_end) return null;
    const dt = new Date(entitlement.current_period_end);
    if (Number.isNaN(dt.getTime())) return null;
    try {
      return `Renews ${dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    } catch {
      return null;
    }
  })();
  const planNameLabel = (() => {
    const pid = (entitlement?.product_id || entitlement?.plan_id || '').toLowerCase();
    if (pid.includes('year') || pid.includes('annual')) return 'Yearly Plan';
    if (pid.includes('month')) return 'Monthly Plan';
    if (pid.includes('week')) return 'Weekly Plan';
    if (pid.includes('lifetime')) return 'Lifetime Access';
    return 'Pro Membership';
  })();

  const handleToggleDark = () => {
    Haptics.selectionAsync().catch(() => {});
    const next = mode === 'paper' ? 'dark' : 'paper';
    toggleMode();
    saveOnboarding({ theme_preference: next }).catch(() => {});
  };

  const handleSwitchVibe = (next: TutorVibe) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    saveOnboarding({ default_vibe: next }).catch(() => {});
    if (notifPrefs.dailyEnabled && notifPrefs.studyReminders) {
      syncDailyStudyReminder(notifPrefs, next).catch(() => {});
    }
  };

  const notificationsEnabled =
    notifPrefs.studyReminders || notifPrefs.cooldownAlerts || notifPrefs.dailyEnabled;

  const handleToggleNotifications = async (nextVal: boolean) => {
    Haptics.selectionAsync().catch(() => {});
    if (nextVal) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        Alert.alert(
          'Notifications are off',
          'Enable notifications for Veko in Settings to receive study reminders and voice-ready alerts.',
          [
            { text: 'Not Now', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) },
          ]
        );
        return;
      }
      if (token) {
        registerPushTokenIfPermitted(token).catch(() => {});
      }
    }

    const updated: NotificationPrefs = {
      ...notifPrefs,
      studyReminders: nextVal,
      cooldownAlerts: nextVal,
      dailyEnabled: nextVal,
    };
    setNotifPrefs(updated);
    await saveNotificationPrefs(updated);
    if (nextVal) {
      await syncDailyStudyReminder(updated, activeVibe);
    } else {
      await cancelAllScheduledReminders();
    }
  };

  const SUPPORT_EMAIL = 'winnerbrown9@gmail.com';
  const SUPPORT_URL = 'https://veko.buildwithwinner.name.ng/support';
  const privacyUrl =
    publicConfig?.privacy_url || 'https://veko.buildwithwinner.name.ng/privacy';
  const termsUrl =
    publicConfig?.terms_url || 'https://veko.buildwithwinner.name.ng/terms';

  const openLegalPage = (url: string) => {
    Haptics.selectionAsync().catch(() => {});
    WebBrowser.openBrowserAsync(url).catch(() => {
      Linking.openURL(url).catch(() => {});
    });
  };

  const handleContactSupport = async () => {
    Haptics.selectionAsync().catch(() => {});
    const appVer = Constants.expoConfig?.version || '1.0.0';
    const subject = encodeURIComponent('Veko Support');
    const body = encodeURIComponent(
      `\n\n---\nApp: Veko ${appVer} (${Platform.OS} ${Platform.Version})\nAccount: ${
        user?.email || user?.id || 'Unknown'
      }`
    );
    const mailto = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
    try {
      await Linking.openURL(mailto);
    } catch {
      Alert.alert(
        'Contact Support',
        `Email us anytime at ${SUPPORT_EMAIL}`,
        [
          {
            text: 'Open Support Page',
            onPress: () => openLegalPage(SUPPORT_URL),
          },
          {
            text: 'OK',
            style: 'cancel',
          },
        ]
      );
    }
  };

  const handleSignOut = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await unregisterPushTokenOnSignOut(token);
    await signOut();
    router.replace('/auth?mode=login');
  };

  const confirmDeleteAccount = () => {
    if (deletingAccount) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const subNote = entitlement?.entitled
      ? ' If you have an active Veko Pro subscription, cancel it in your device Settings so it does not renew.'
      : '';
    Alert.alert(
      'Delete Account?',
      `This permanently deletes your profile, study decks, session history, and progress. This cannot be undone.${subNote}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            setDeletingAccount(true);
            try {
              await unregisterPushTokenOnSignOut(token);
              await cancelAllScheduledReminders();
              await deleteAccount();
              router.replace('/auth?mode=login');
            } catch (err) {
              Alert.alert(
                'Could not delete account',
                err instanceof Error ? err.message : 'Please check your connection and try again.'
              );
            } finally {
              setDeletingAccount(false);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Open-Canvas Character Identity Header (Duolingo + Gentler Streak style) */}
        <Animated.View entering={FadeIn.duration(260)} style={styles.heroHeader}>
          <VekoCompanion mood={activeVibe as VekoMood} size={94} speaking />

          <View style={styles.nameRow}>
            <Text style={[styles.nameTitle, { color: colors.ink }]}>
              {user?.name || 'Student'}
            </Text>
            {entitlement?.entitled ? (
              <View
                style={[styles.heroProPill, { backgroundColor: colors.accent }]}
                accessibilityLabel="Veko Pro Member"
              >
                <Text style={[styles.heroProText, { color: colors.accentInk }]}>PRO</Text>
              </View>
            ) : null}
          </View>

          <Text style={[styles.schoolSub, { color: colors.inkSecondary }]}>
            {[
              user?.department && user.department !== 'General Studies' ? user.department : '',
              user?.education_level,
            ]
              .filter(Boolean)
              .join(' · ') || 'Veko Learner'}
          </Text>

          {user?.email ? (
            <View style={[styles.syncedPill, { backgroundColor: colors.surface }]}>
              <ShieldCheck size={13} color={colors.accent} strokeWidth={2.2} />
              <Text style={[styles.syncedPillText, { color: colors.inkSecondary }]}>
                {user.email}
              </Text>
            </View>
          ) : null}
        </Animated.View>

        {/* Live Tutor Vibe Card — morphs the top Veko character live */}
        <Animated.View entering={FadeInDown.delay(60).duration(260)}>
          <GroupedCard style={styles.vibeCard}>
            <View style={[styles.segmentedBar, { backgroundColor: colors.surfaceSubtle }]}>
              {VIBES.map((item) => {
                const Icon = item.icon;
                const selected = activeVibe === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => handleSwitchVibe(item.id)}
                    style={[
                      styles.segmentItem,
                      selected ? { backgroundColor: colors.surface } : null,
                    ]}
                  >
                    <Icon
                      size={14}
                      color={selected ? colors.accent : colors.inkSecondary}
                      strokeWidth={2}
                    />
                    <Text
                      style={[
                        styles.segmentText,
                        {
                          color: selected ? colors.ink : colors.inkSecondary,
                          fontWeight: selected ? '600' : '500',
                        },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Animated.View key={activeVibe} entering={FadeIn.duration(220)} style={styles.quoteRow}>
              <MiniWaveform active color={colors.accent} />
              <Text style={[styles.quoteText, { color: colors.inkSecondary }]}>
                {activeVibeObj.quote}
              </Text>
            </Animated.View>
          </GroupedCard>
        </Animated.View>

        {/* 2-Column Study Identity Cards (reusing onboarding context) */}
        <Animated.View entering={FadeInDown.delay(110).duration(260)} style={styles.identityGrid}>
          <GroupedCard style={styles.identityTile}>
            <View style={[styles.tileBadge, { backgroundColor: colors.accentSoft }]}>
              <BookOpen size={16} color={colors.accent} strokeWidth={2} />
            </View>
            <Text style={[styles.tileBigVal, { color: colors.ink }]}>{deckCount}</Text>
            <Text style={[styles.tileLabel, { color: colors.inkSecondary }]}>
              {deckCount === 1 ? 'Saved Lecture' : 'Saved Lectures'}
            </Text>
          </GroupedCard>

          <GroupedCard style={styles.identityTile}>
            <View style={[styles.tileBadge, { backgroundColor: colors.accentSoft }]}>
              <Target size={16} color={colors.accent} strokeWidth={2} />
            </View>
            <Text style={[styles.tileFocusVal, { color: colors.ink }]} numberOfLines={2}>
              {focusDisplay}
            </Text>
            <Text style={[styles.tileLabel, { color: colors.inkSecondary }]}>Main Goal</Text>
          </GroupedCard>
        </Animated.View>

        {/* Gentle Billing Issue / Grace Period Banner (does not block access during grace) */}
        {entitlement?.billing_issue ? (
          <Animated.View entering={FadeInDown.delay(140).duration(240)}>
            <GroupedCard
              padded={false}
              style={[
                styles.billingBanner,
                { borderColor: colors.warning, borderWidth: 1 },
              ]}
            >
              <View style={styles.billingBannerBodyWrap}>
                <View style={styles.billingBannerTop}>
                  <View
                    style={[
                      styles.billingIconWrap,
                      { backgroundColor: 'rgba(245, 158, 11, 0.14)' },
                    ]}
                  >
                    <AlertTriangle size={16} color={colors.warning} strokeWidth={2.2} />
                  </View>
                  <Text style={[styles.billingTitle, { color: colors.ink }]}>
                    Payment needs attention
                  </Text>
                </View>
                <Text style={[styles.billingBody, { color: colors.inkSecondary }]}>
                  Your Veko Pro access remains active during the grace period. Update your payment
                  method in Settings so it isn’t interrupted.
                </Text>
              </View>
              <View style={[styles.cardHairline, { backgroundColor: colors.border }]} />
              <Pressable
                onPress={openManageSubscriptions}
                accessibilityRole="link"
                accessibilityLabel="Update payment method in store settings"
                style={({ pressed }) => [
                  styles.billingActionRow,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <Text style={[styles.billingFixText, { color: colors.warning }]}>
                  Update Payment Method
                </Text>
                <ChevronRight size={17} color={colors.warning} strokeWidth={2} />
              </Pressable>
            </GroupedCard>
          </Animated.View>
        ) : null}

        {/* Minimal Native iOS Preferences */}
        <Animated.View entering={FadeInDown.delay(160).duration(260)}>
          <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>SUBSCRIPTION</Text>
          {entitlement?.entitled ? (
            <View
              style={[
                styles.proPassCard,
                {
                  backgroundColor: mode === 'dark' ? '#0F1D18' : '#F2FBF7',
                  borderColor:
                    mode === 'dark' ? 'rgba(24, 199, 139, 0.28)' : 'rgba(15, 169, 116, 0.24)',
                },
              ]}
            >
              <Pressable
                onPress={openManageSubscriptions}
                accessibilityRole="button"
                accessibilityLabel={`Veko Pro Active. ${planNameLabel}. Manage Subscription`}
                style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
              >
                <View style={styles.proCardTop}>
                  <View style={styles.proHeaderRow}>
                    <Text style={[styles.proPassTitle, { color: colors.ink }]}>Veko Pro</Text>
                    <View
                      style={[
                        styles.activeBadgePill,
                        { backgroundColor: colors.accentSoft },
                      ]}
                    >
                      <View style={[styles.activeDot, { backgroundColor: colors.accent }]} />
                      <Text style={[styles.activeBadgeText, { color: colors.accent }]}>
                        Active
                      </Text>
                    </View>
                  </View>

                  <Text style={[styles.proPassMeta, { color: colors.inkSecondary }]}>
                    {[planNameLabel, renewalLabel].filter(Boolean).join(' · ')}
                  </Text>

                  <Text style={[styles.proCardSub, { color: colors.inkSecondary }]}>
                    Live voice tutoring, adaptive quizzes, and Coach Reviews unlocked.
                  </Text>
                </View>

                <View
                  style={[
                    styles.cardHairline,
                    {
                      backgroundColor:
                        mode === 'dark'
                          ? 'rgba(24, 199, 139, 0.2)'
                          : 'rgba(15, 169, 116, 0.16)',
                    },
                  ]}
                />

                <View style={styles.proActionRow}>
                  <Text style={[styles.proActionText, { color: colors.accent }]}>
                    Manage Subscription
                  </Text>
                  <ChevronRight size={17} color={colors.accent} strokeWidth={2.2} />
                </View>
              </Pressable>
            </View>
          ) : entitlement ? (
            <GroupedCard padded={false} style={styles.proCard}>
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  router.push({
                    pathname: '/paywall',
                    params: { source: 'settings', vibe: activeVibe },
                  });
                }}
                accessibilityRole="button"
                accessibilityLabel={`Upgrade to Veko Pro. ${freeRemainingMins} minutes of free voice left this week`}
                accessibilityHint="Opens Veko Pro plans and pricing"
                style={({ pressed }) => [{ opacity: pressed ? 0.82 : 1 }]}
              >
                <View style={styles.proCardTop}>
                  <View style={styles.proHeaderRow}>
                    <Text style={[styles.proCardTitle, { color: colors.ink }]}>Veko Pro</Text>
                    <Text style={[styles.proStatusLabel, { color: colors.inkSecondary }]}>
                      {freeRemainingMins > 0
                        ? `${freeRemainingMins} min left this week`
                        : 'Free limit used'}
                    </Text>
                  </View>

                  <Text style={[styles.proCardSub, { color: colors.inkSecondary }]}>
                    {voiceAllowanceText}
                  </Text>
                </View>

                <View style={[styles.cardHairline, { backgroundColor: colors.border }]} />

                <View style={styles.proActionRow}>
                  <Text style={[styles.proActionText, { color: colors.accent }]}>See Plans</Text>
                  <ChevronRight size={17} color={colors.accent} strokeWidth={2.2} />
                </View>
              </Pressable>
            </GroupedCard>
          ) : (
            <GroupedCard style={styles.proLoadingCard}>
              <View style={[styles.proSkelBar, { backgroundColor: colors.surfaceSubtle }]} />
              <View style={[styles.proSkelBarSub, { backgroundColor: colors.surfaceSubtle }]} />
            </GroupedCard>
          )}

          <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>PREFERENCES</Text>
          <GroupedCard padded={false} style={styles.settingsCard}>
            <View style={styles.settingRow}>
              <View style={[styles.iosIcon, { backgroundColor: '#5856D6' }]}>
                <Moon size={15} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <Text style={[styles.settingTitle, { color: colors.ink }]}>Midnight Mode</Text>
              <Switch
                value={mode === 'dark'}
                onValueChange={handleToggleDark}
                trackColor={{ false: colors.surfaceSubtle, true: colors.accent }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <View style={styles.settingRow}>
              <View style={[styles.iosIcon, { backgroundColor: '#FF9500' }]}>
                <Bell size={15} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <Text style={[styles.settingTitle, { color: colors.ink }]}>Notifications</Text>
              <Switch
                value={notificationsEnabled}
                onValueChange={handleToggleNotifications}
                trackColor={{ false: colors.surfaceSubtle, true: colors.accent }}
                thumbColor="#FFFFFF"
                accessibilityLabel="Notifications"
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                router.push('/edit-profile');
              }}
              accessibilityRole="button"
              accessibilityLabel="Edit Study Profile"
              style={styles.settingRow}
            >
              <View style={[styles.iosIcon, { backgroundColor: '#0FA974' }]}>
                <Pencil size={14} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <Text style={[styles.settingTitle, { color: colors.ink }]}>Edit Study Profile</Text>
              <ChevronRight size={17} color={colors.inkTertiary} strokeWidth={2} />
            </Pressable>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <Pressable onPress={handleSignOut} style={styles.settingRow}>
              <View style={[styles.iosIcon, { backgroundColor: colors.inkSecondary }]}>
                <LogOut size={15} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <Text style={[styles.settingTitle, { color: colors.ink }]}>Sign Out</Text>
            </Pressable>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <Pressable
              onPress={confirmDeleteAccount}
              disabled={deletingAccount}
              accessibilityRole="button"
              accessibilityLabel="Delete Account"
              style={({ pressed }) => [
                styles.settingRow,
                { opacity: deletingAccount ? 0.55 : pressed ? 0.7 : 1 },
              ]}
            >
              <View style={[styles.iosIcon, { backgroundColor: colors.danger }]}>
                <Trash2 size={14} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <Text style={[styles.settingTitle, { color: colors.danger }]}>
                {deletingAccount ? 'Deleting Account...' : 'Delete Account'}
              </Text>
              {deletingAccount ? (
                <ActivityIndicator size="small" color={colors.danger} />
              ) : null}
            </Pressable>
          </GroupedCard>

          <Text style={[styles.sectionLabel, { color: colors.inkTertiary }]}>
            SUPPORT &amp; LEGAL
          </Text>
          <GroupedCard padded={false} style={styles.settingsCard}>
            <Pressable
              onPress={handleContactSupport}
              accessibilityRole="button"
              accessibilityLabel="Contact Support"
              style={styles.settingRow}
            >
              <View style={[styles.iosIcon, { backgroundColor: '#0A84FF' }]}>
                <Mail size={14} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <Text style={[styles.settingTitle, { color: colors.ink }]}>Contact Support</Text>
              <ChevronRight size={17} color={colors.inkTertiary} strokeWidth={2} />
            </Pressable>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <Pressable
              onPress={() => openLegalPage(privacyUrl)}
              accessibilityRole="button"
              accessibilityLabel="Privacy Policy"
              style={styles.settingRow}
            >
              <View style={[styles.iosIcon, { backgroundColor: '#636366' }]}>
                <Shield size={14} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <Text style={[styles.settingTitle, { color: colors.ink }]}>Privacy Policy</Text>
              <ChevronRight size={17} color={colors.inkTertiary} strokeWidth={2} />
            </Pressable>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <Pressable
              onPress={() => openLegalPage(termsUrl)}
              accessibilityRole="button"
              accessibilityLabel="Terms of Use"
              style={styles.settingRow}
            >
              <View style={[styles.iosIcon, { backgroundColor: '#636366' }]}>
                <FileText size={14} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <Text style={[styles.settingTitle, { color: colors.ink }]}>Terms of Use</Text>
              <ChevronRight size={17} color={colors.inkTertiary} strokeWidth={2} />
            </Pressable>
          </GroupedCard>
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 130,
  },

  // Character Identity Header
  heroHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 2,
  },
  nameTitle: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.7,
  },
  heroProPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  heroProText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  schoolSub: {
    fontSize: 14,
    marginTop: 3,
    marginBottom: 14,
  },
  backupPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  backupPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  syncedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  syncedPillText: {
    fontSize: 13,
    fontWeight: '500',
  },

  // Live Vibe Card
  vibeCard: {
    borderRadius: 22,
    padding: 14,
    gap: 12,
    marginBottom: 12,
  },
  segmentedBar: {
    flexDirection: 'row',
    padding: 3.5,
    borderRadius: 12,
    gap: 3,
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8.5,
    borderRadius: 9.5,
  },
  segmentText: {
    fontSize: 13,
  },
  quoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
  },
  quoteText: {
    flex: 1,
    fontSize: 13.5,
    fontStyle: 'italic',
    lineHeight: 18,
  },

  // 2-Column Identity Cards
  identityGrid: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 8,
  },
  identityTile: {
    flex: 1,
    borderRadius: 20,
    padding: 16,
    justifyContent: 'space-between',
    minHeight: 122,
  },
  tileBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  tileBigVal: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.7,
    marginBottom: 2,
  },
  tileFocusVal: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.25,
    lineHeight: 20,
    marginBottom: 4,
  },
  tileLabel: {
    fontSize: 12,
    fontWeight: '500',
  },

  // Minimal Settings
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    marginTop: 18,
    marginBottom: 9,
    marginLeft: 4,
  },
  settingsCard: {
    borderRadius: 20,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 13,
    minHeight: 48,
    gap: 13,
  },
  settingSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  billingBanner: {
    marginTop: 10,
    borderRadius: 20,
    overflow: 'hidden',
  },
  billingBannerBodyWrap: {
    padding: 16,
    gap: 8,
  },
  billingBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  billingIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  billingTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  billingBody: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  cardHairline: {
    height: StyleSheet.hairlineWidth,
  },
  billingActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  billingFixText: {
    fontSize: 15,
    fontWeight: '600',
  },
  proPassCard: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  proPassTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  proPassMeta: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  activeBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  activeDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 3.5,
  },
  activeBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  proLoadingCard: {
    borderRadius: 20,
    gap: 10,
    paddingVertical: 18,
  },
  proSkelBar: {
    width: '38%',
    height: 15,
    borderRadius: 7,
  },
  proSkelBarSub: {
    width: '72%',
    height: 12,
    borderRadius: 6,
  },
  proCard: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  proCardTop: {
    padding: 16,
    gap: 5,
  },
  proHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  proStatusLabel: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  proCardTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  proCardSub: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  proActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  proActionText: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.15,
  },
  iosIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingTitle: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 58,
  },

  // Liquid Glass Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.52)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 34,
    overflow: 'hidden',
  },
  handle: {
    width: 36,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginBottom: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSub: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  modalInput: {
    height: 50,
    paddingHorizontal: 15,
    fontSize: 15.5,
  },
  modalDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 15,
  },
  errMsg: {
    marginTop: 10,
    fontSize: 13.5,
  },
  modalBtn: {
    marginTop: 18,
  },
});
