import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

import { api, TutorVibe } from '@/api/client';

export interface NotificationPrefs {
  studyReminders: boolean;
  cooldownAlerts: boolean;
  dailyEnabled: boolean;
  dailyHour: number;
  dailyMinute: number;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  studyReminders: true,
  cooldownAlerts: true,
  dailyEnabled: false,
  dailyHour: 20, // 8:00 PM
  dailyMinute: 0,
};

const PREFS_KEY = 'veko_notification_prefs_v1';
const PUSH_TOKEN_KEY = 'veko_expo_push_token';
const DAILY_REMINDER_ID = 'veko_daily_study_reminder';
const VOICE_READY_ID = 'veko_voice_ready_alert';

function deckReminderId(deckId: string): string {
  return `veko_unstudied_deck_${deckId}`;
}

function getNotificationsModule(): typeof import('expo-notifications') | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-notifications');
    if (!mod || typeof mod.getPermissionsAsync !== 'function') return null;
    return mod;
  } catch {
    return null;
  }
}

function getDeviceModule(): typeof import('expo-device') | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-device');
  } catch {
    return null;
  }
}

let handlerInitialized = false;

export function initNotificationPresentation(): void {
  if (handlerInitialized) return;
  const Notifications = getNotificationsModule();
  if (!Notifications) return;
  handlerInitialized = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      Notifications.setNotificationChannelAsync('study-reminders', {
        name: 'Study Reminders',
        importance: Notifications.AndroidImportance.DEFAULT,
        lightColor: '#0FA974',
      }).catch(() => {});
      Notifications.setNotificationChannelAsync('voice-ready', {
        name: 'Voice Availability',
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#0FA974',
      }).catch(() => {});
    }
  } catch {
    // Native module may not exist in older dev APKs before rebuild
  }
}

export async function loadNotificationPrefs(): Promise<NotificationPrefs> {
  try {
    const raw = await SecureStore.getItemAsync(PREFS_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    return { ...DEFAULT_NOTIFICATION_PREFS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export async function saveNotificationPrefs(prefs: NotificationPrefs): Promise<void> {
  try {
    await SecureStore.setItemAsync(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export async function getNotificationPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined' | 'unavailable'> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return 'unavailable';
  try {
    const res = await Notifications.getPermissionsAsync();
    if (res.granted) return 'granted';
    return res.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return false;
  try {
    initNotificationPresentation();
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return true;
    const requested = await Notifications.requestPermissionsAsync();
    return Boolean(requested.granted);
  } catch {
    return false;
  }
}

export async function registerPushTokenIfPermitted(authToken: string | null): Promise<string | null> {
  if (!authToken) return null;
  const Notifications = getNotificationsModule();
  const Device = getDeviceModule();
  if (!Notifications || (Device && !Device.isDevice)) return null;

  try {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return null;
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ||
      (Constants as any)?.easConfig?.projectId;
    if (!projectId) return null;

    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    const expoToken = tokenRes?.data;
    if (!expoToken) return null;

    await SecureStore.setItemAsync(PUSH_TOKEN_KEY, expoToken).catch(() => {});
    await api.registerPushToken(authToken, expoToken, Platform.OS).catch(() => {});
    return expoToken;
  } catch {
    return null;
  }
}

export async function unregisterPushTokenOnSignOut(authToken: string | null): Promise<void> {
  if (!authToken) return;
  try {
    const saved = await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
    if (saved) {
      await api.unregisterPushToken(authToken, saved).catch(() => {});
    }
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Persona-Voiced Local Study & Cooldown Reminders
// ---------------------------------------------------------------------------

function unstudiedDeckCopy(title: string, vibe: TutorVibe): { title: string; body: string } {
  const shortTitle = title.length > 42 ? `${title.slice(0, 39)}...` : title;
  if (vibe === 'savage') {
    return {
      title: 'Slides aren’t going to study themselves',
      body: `You uploaded “${shortTitle}” earlier. Give me 5 minutes and let’s run through Chapter 1.`,
    };
  }
  if (vibe === 'brainrot') {
    return {
      title: 'Your notes are collecting dust',
      body: `“${shortTitle}” is waiting on the Study Desk. Hop in for a quick 5-minute lock-in.`,
    };
  }
  return {
    title: 'Ready when you are',
    body: `You uploaded “${shortTitle}” earlier — want a calm 5-minute voice walk-through?`,
  };
}

function voiceReadyCopy(
  reason: 'window_cooldown' | 'pool_exhausted' | 'trial_exhausted',
  vibe: TutorVibe,
  deckTitle?: string
): { title: string; body: string } {
  const deckSuffix = deckTitle ? ` on “${deckTitle.slice(0, 34)}”` : '';
  if (reason === 'trial_exhausted') {
    return {
      title: 'Your daily free voice is back',
      body: `Ready for another live study session${deckSuffix}? Veko is warmed up.`,
    };
  }
  if (vibe === 'savage') {
    return {
      title: 'Break’s over — voice is back',
      body: `Your live voice window just reopened${deckSuffix}. Let’s finish what you started.`,
    };
  }
  if (vibe === 'brainrot') {
    return {
      title: 'Cooldown cleared — lock back in',
      body: `Live voice is back online${deckSuffix}. Ready for the next chapter?`,
    };
  }
  return {
    title: 'Live voice is open again',
    body: `Your study break wrapped up — pick right back up${deckSuffix} whenever you’re ready.`,
  };
}

function dailyReminderCopy(vibe: TutorVibe): { title: string; body: string } {
  if (vibe === 'savage') {
    return {
      title: '5-minute recall check',
      body: 'Quick voice drill before you call it a night — future you on exam day will thank you.',
    };
  }
  if (vibe === 'brainrot') {
    return {
      title: 'Daily exam aura check',
      body: 'Slide into a quick 5-minute voice recap so your notes actually stay in your brain.',
    };
  }
  return {
    title: 'Time for a quick study check-in',
    body: 'Talk through one chapter out loud with Veko — 5 minutes is all it takes.',
  };
}

export async function scheduleUnstudiedDeckReminder(params: {
  deckId: string;
  title: string;
  vibe: TutorVibe;
  delaySeconds?: number;
  authToken?: string | null;
}): Promise<boolean> {
  const prefs = await loadNotificationPrefs();
  if (!prefs.studyReminders) return false;

  const granted = await requestNotificationPermission();
  if (!granted) return false;
  if (params.authToken) {
    registerPushTokenIfPermitted(params.authToken).catch(() => {});
  }

  const Notifications = getNotificationsModule();
  if (!Notifications) return false;

  try {
    const id = deckReminderId(params.deckId);
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
    const copy = unstudiedDeckCopy(params.title, params.vibe);
    const delaySec = Math.max(60, params.delaySeconds ?? 4 * 60 * 60); // default 4 hours
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: {
        title: copy.title,
        body: copy.body,
        sound: true,
        data: {
          route: `/deck/${params.deckId}`,
          deckId: params.deckId,
          kind: 'unstudied_deck',
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: delaySec,
        channelId: 'study-reminders',
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function cancelUnstudiedDeckReminder(deckId: string): Promise<void> {
  const Notifications = getNotificationsModule();
  if (!Notifications || !deckId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(deckReminderId(deckId));
  } catch {
    // ignore
  }
}

export async function scheduleVoiceReadyReminder(params: {
  returnsAtIso: string | null | undefined;
  reason: 'window_cooldown' | 'pool_exhausted' | 'trial_exhausted';
  vibe: TutorVibe;
  deckId?: string;
  deckTitle?: string;
  authToken?: string | null;
}): Promise<boolean> {
  if (!params.returnsAtIso) return false;
  const prefs = await loadNotificationPrefs();
  if (!prefs.cooldownAlerts) return false;

  const targetMs = new Date(params.returnsAtIso).getTime();
  if (Number.isNaN(targetMs)) return false;
  const diffSec = Math.round((targetMs - Date.now()) / 1000);
  if (diffSec < 60) return false;

  const granted = await requestNotificationPermission();
  if (!granted) return false;
  if (params.authToken) {
    registerPushTokenIfPermitted(params.authToken).catch(() => {});
  }

  const Notifications = getNotificationsModule();
  if (!Notifications) return false;

  try {
    await Notifications.cancelScheduledNotificationAsync(VOICE_READY_ID).catch(() => {});
    const copy = voiceReadyCopy(params.reason, params.vibe, params.deckTitle);
    await Notifications.scheduleNotificationAsync({
      identifier: VOICE_READY_ID,
      content: {
        title: copy.title,
        body: copy.body,
        sound: true,
        data: {
          route: params.deckId ? `/deck/${params.deckId}` : '/(tabs)',
          deckId: params.deckId || '',
          kind: 'voice_ready',
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(targetMs),
        channelId: 'voice-ready',
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function cancelVoiceReadyReminder(): Promise<void> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(VOICE_READY_ID);
  } catch {
    // ignore
  }
}

export async function cancelAllScheduledReminders(): Promise<void> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // ignore
  }
}

export async function syncDailyStudyReminder(
  prefs: NotificationPrefs,
  vibe: TutorVibe
): Promise<boolean> {
  const Notifications = getNotificationsModule();
  if (!Notifications) return false;
  try {
    await Notifications.cancelScheduledNotificationAsync(DAILY_REMINDER_ID).catch(() => {});
    if (!prefs.dailyEnabled || !prefs.studyReminders) return true;

    const granted = await requestNotificationPermission();
    if (!granted) return false;

    const copy = dailyReminderCopy(vibe);
    await Notifications.scheduleNotificationAsync({
      identifier: DAILY_REMINDER_ID,
      content: {
        title: copy.title,
        body: copy.body,
        sound: true,
        data: {
          route: '/(tabs)',
          kind: 'daily_study',
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: prefs.dailyHour,
        minute: prefs.dailyMinute,
        channelId: 'study-reminders',
      },
    });
    return true;
  } catch {
    return false;
  }
}

export function subscribeNotificationResponses(
  onNavigate: (route: string) => void
): () => void {
  const Notifications = getNotificationsModule();
  if (!Notifications) return () => {};

  const handleResponse = (resp: any) => {
    const route = resp?.notification?.request?.content?.data?.route;
    if (typeof route === 'string' && route.startsWith('/')) {
      onNavigate(route);
    }
  };

  // Handle cold-start notification tap
  Notifications.getLastNotificationResponseAsync?.()
    .then((last) => {
      if (last) handleResponse(last);
    })
    .catch(() => {});

  const sub = Notifications.addNotificationResponseReceivedListener(handleResponse);
  return () => {
    sub?.remove();
  };
}
