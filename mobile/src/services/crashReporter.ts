import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { API_BASE_URL } from '@/api/client';

let currentScreen = '';
let currentToken: string | null = null;
let globalInstalled = false;
const recentFingerprints = new Map<string, number>();

export function setCrashScreen(screen: string) {
  currentScreen = screen || '';
}

export function setCrashAuthToken(token: string | null) {
  currentToken = token;
}

function getAppVersion(): string {
  try {
    return (
      Constants.expoConfig?.version ||
      (Constants as any).nativeAppVersion ||
      '1.0.0'
    );
  } catch {
    return '1.0.0';
  }
}

export function reportCrash(
  err: unknown,
  opts: { isFatal?: boolean; screen?: string; componentStack?: string } = {}
): void {
  try {
    const errorObj = err instanceof Error ? err : new Error(String(err || 'Unknown error'));
    const errorName = (errorObj.name || 'Error').slice(0, 128);
    const message = (errorObj.message || 'Unknown error').slice(0, 2000);
    const rawStack = [errorObj.stack || '', opts.componentStack || '']
      .filter(Boolean)
      .join('\n--- Component Stack ---\n');
    const stack = rawStack.slice(0, 8000);

    // Deduplicate identical crashes within 60 seconds so loops never spam the backend
    const fp = `${errorName}:${message.slice(0, 120)}`;
    const now = Date.now();
    const last = recentFingerprints.get(fp) || 0;
    if (now - last < 60_000) return;
    recentFingerprints.set(fp, now);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (currentToken) {
      headers.Authorization = `Bearer ${currentToken}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    fetch(`${API_BASE_URL}/api/telemetry/crash`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        platform: Platform.OS,
        os_version: String(Platform.Version ?? ''),
        app_version: getAppVersion(),
        screen: (opts.screen || currentScreen || '').slice(0, 128),
        error_name: errorName,
        message,
        stack,
        is_fatal: Boolean(opts.isFatal),
      }),
      signal: controller.signal,
    })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
  } catch {
    // Crash reporting must never itself throw
  }
}

export function installGlobalCrashHandler(): void {
  if (globalInstalled) return;
  globalInstalled = true;
  try {
    const errorUtils = (globalThis as any).ErrorUtils;
    if (!errorUtils || typeof errorUtils.setGlobalHandler !== 'function') return;
    const prevHandler =
      typeof errorUtils.getGlobalHandler === 'function'
        ? errorUtils.getGlobalHandler()
        : null;
    errorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
      reportCrash(error, { isFatal: Boolean(isFatal) });
      if (typeof prevHandler === 'function') {
        prevHandler(error, isFatal);
      }
    });
  } catch {
    // ignore if ErrorUtils is unavailable
  }
}
