import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { api, OnboardingPayload, UserProfile } from '@/api/client';
import { useTheme } from '@/theme/ThemeProvider';

const TOKEN_STORAGE_KEY = 'veko_jwt_token';
const PENDING_ONBOARDING_KEY = 'veko_pending_onboarding';

interface AuthContextValue {
  token: string | null;
  user: UserProfile | null;
  pendingOnboarding: OnboardingPayload | null;
  initializing: boolean;
  error: string | null;
  refreshUser: () => Promise<void>;
  savePendingOnboarding: (payload: OnboardingPayload) => Promise<void>;
  saveOnboarding: (payload: OnboardingPayload) => Promise<UserProfile | null>;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (email: string, password: string, name?: string) => Promise<UserProfile>;
  loginWithToken: (jwtToken: string) => Promise<UserProfile>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setMode } = useTheme();
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [pendingOnboarding, setPendingOnboarding] = useState<OnboardingPayload | null>(null);
  const pendingRef = useRef<OnboardingPayload | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const persistSession = useCallback(
    async (nextToken: string, nextUser: UserProfile) => {
      setToken(nextToken);
      setUser(nextUser);
      if (nextUser.theme_preference === 'dark' || nextUser.theme_preference === 'paper') {
        setMode(nextUser.theme_preference);
      }
      await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, nextToken).catch(() => {});
    },
    [setMode]
  );

  const clearPendingOnboarding = useCallback(async () => {
    pendingRef.current = null;
    setPendingOnboarding(null);
    await SecureStore.deleteItemAsync(PENDING_ONBOARDING_KEY).catch(() => {});
  }, []);

  const flushPendingOnboarding = useCallback(
    async (authToken: string, currentUser: UserProfile): Promise<UserProfile> => {
      let pending = pendingRef.current;
      if (!pending) {
        const raw = await SecureStore.getItemAsync(PENDING_ONBOARDING_KEY).catch(() => null);
        if (raw) {
          try {
            pending = JSON.parse(raw) as OnboardingPayload;
          } catch {
            pending = null;
          }
        }
      }
      if (!pending) {
        return currentUser;
      }
      try {
        const updated = await api.updateOnboarding(authToken, {
          ...pending,
          onboarding_completed: true,
        });
        setUser(updated);
        if (updated.theme_preference === 'dark' || updated.theme_preference === 'paper') {
          setMode(updated.theme_preference);
        }
        await clearPendingOnboarding();
        return updated;
      } catch {
        // Keep pending onboarding so it can retry later if network blipped
        return currentUser;
      }
    },
    [clearPendingOnboarding, setMode]
  );

  const bootstrap = useCallback(async () => {
    setInitializing(true);
    setError(null);
    try {
      const rawPending = await SecureStore.getItemAsync(PENDING_ONBOARDING_KEY).catch(() => null);
      if (rawPending) {
        try {
          const parsed = JSON.parse(rawPending) as OnboardingPayload;
          pendingRef.current = parsed;
          setPendingOnboarding(parsed);
          if (parsed.theme_preference === 'dark' || parsed.theme_preference === 'paper') {
            setMode(parsed.theme_preference);
          }
        } catch {
          // ignore malformed local cache
        }
      }

      const savedToken = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY).catch(() => null);
      if (!savedToken) {
        setToken(null);
        setUser(null);
        return;
      }

      try {
        const me = await api.getMe(savedToken);
        // Guest mode is retired: clear any legacy guest token so the user creates a real account
        if (me.is_guest || !me.email) {
          await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY).catch(() => {});
          setToken(null);
          setUser(null);
          return;
        }
        await persistSession(savedToken, me);
        if (pendingRef.current && !me.onboarding_completed) {
          await flushPendingOnboarding(savedToken, me);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('401') || msg.includes('invalid') || msg.includes('expired')) {
          await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY).catch(() => {});
          setToken(null);
          setUser(null);
        } else {
          setError(err instanceof Error ? err.message : 'Unable to reach Veko server.');
        }
      }
    } finally {
      setInitializing(false);
    }
  }, [flushPendingOnboarding, persistSession, setMode]);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const refreshUser = useCallback(async () => {
    if (!token) {
      await bootstrap();
      return;
    }
    const me = await api.getMe(token);
    setUser(me);
  }, [token, bootstrap]);

  const savePendingOnboarding = useCallback(
    async (payload: OnboardingPayload) => {
      const merged = { ...(pendingRef.current || {}), ...payload };
      pendingRef.current = merged;
      setPendingOnboarding(merged);
      if (merged.theme_preference === 'dark' || merged.theme_preference === 'paper') {
        setMode(merged.theme_preference);
      }
      await SecureStore.setItemAsync(PENDING_ONBOARDING_KEY, JSON.stringify(merged)).catch(() => {});
    },
    [setMode]
  );

  const saveOnboarding = useCallback(
    async (payload: OnboardingPayload) => {
      if (!token) {
        await savePendingOnboarding(payload);
        return null;
      }
      const updated = await api.updateOnboarding(token, payload);
      setUser(updated);
      if (updated.theme_preference === 'dark' || updated.theme_preference === 'paper') {
        setMode(updated.theme_preference);
      }
      return updated;
    },
    [token, savePendingOnboarding, setMode]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login(email, password);
      await persistSession(res.token, res.user);
      return await flushPendingOnboarding(res.token, res.user);
    },
    [flushPendingOnboarding, persistSession]
  );

  const register = useCallback(
    async (email: string, password: string, name = '') => {
      const chosenName = name.trim() || pendingRef.current?.name || user?.name || '';
      const res = await api.register(email, password, chosenName);
      await persistSession(res.token, res.user);
      return await flushPendingOnboarding(res.token, res.user);
    },
    [flushPendingOnboarding, persistSession, user?.name]
  );

  const loginWithToken = useCallback(
    async (jwtToken: string) => {
      const me = await api.getMe(jwtToken);
      await persistSession(jwtToken, me);
      return await flushPendingOnboarding(jwtToken, me);
    },
    [flushPendingOnboarding, persistSession]
  );

  const signOut = useCallback(async () => {
    await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY).catch(() => {});
    await clearPendingOnboarding();
    setToken(null);
    setUser(null);
  }, [clearPendingOnboarding]);

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      user,
      pendingOnboarding,
      initializing,
      error,
      refreshUser,
      savePendingOnboarding,
      saveOnboarding,
      login,
      register,
      loginWithToken,
      signOut,
    }),
    [
      token,
      user,
      pendingOnboarding,
      initializing,
      error,
      refreshUser,
      savePendingOnboarding,
      saveOnboarding,
      login,
      register,
      loginWithToken,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
