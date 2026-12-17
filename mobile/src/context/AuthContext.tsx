import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { api, OnboardingPayload, UserProfile } from '@/api/client';
import { useTheme } from '@/theme/ThemeProvider';

const TOKEN_STORAGE_KEY = 'veko_jwt_token';
const USER_CACHE_KEY = 'veko_cached_user';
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
  loginWithApple: (identityToken: string, fullName?: string) => Promise<UserProfile>;
  loginWithToken: (jwtToken: string) => Promise<UserProfile>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setMode } = useTheme();
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [pendingOnboarding, setPendingOnboarding] = useState<OnboardingPayload | null>(null);
  const pendingRef = useRef<OnboardingPayload | null>(null);
  const sessionGenRef = useRef(0);
  const [initializing, setInitializing] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cacheUser = useCallback(async (nextUser: UserProfile) => {
    await SecureStore.setItemAsync(USER_CACHE_KEY, JSON.stringify(nextUser)).catch(() => {});
  }, []);

  const clearStoredAuth = useCallback(async () => {
    await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY).catch(() => {});
    await SecureStore.deleteItemAsync(USER_CACHE_KEY).catch(() => {});
  }, []);

  const persistSession = useCallback(
    async (nextToken: string, nextUser: UserProfile) => {
      setToken(nextToken);
      setUser(nextUser);
      setError(null);
      if (nextUser.theme_preference === 'dark' || nextUser.theme_preference === 'paper') {
        setMode(nextUser.theme_preference);
      }
      await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, nextToken).catch(() => {});
      await cacheUser(nextUser);
    },
    [cacheUser, setMode]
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
        await cacheUser(updated);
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
    [cacheUser, clearPendingOnboarding, setMode]
  );

  const bootstrap = useCallback(async () => {
    const gen = ++sessionGenRef.current;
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

      // If we have a cached profile, let the user straight into the app and
      // verify/refresh /api/me quietly in the background so a 1s DNS blip on
      // startup never blocks them on an error screen.
      let cachedUser: UserProfile | null = null;
      const rawCachedUser = await SecureStore.getItemAsync(USER_CACHE_KEY).catch(() => null);
      if (rawCachedUser) {
        try {
          const parsed = JSON.parse(rawCachedUser) as UserProfile;
          if (parsed && !parsed.is_guest && parsed.email) {
            cachedUser = parsed;
          }
        } catch {
          cachedUser = null;
        }
      }

      const syncProfile = async (blocking: boolean) => {
        try {
          const me = await api.getMe(savedToken);
          if (sessionGenRef.current !== gen) return;
          // Guest mode is retired: clear any legacy guest token so the user creates a real account
          if (me.is_guest || !me.email) {
            await clearStoredAuth();
            setToken(null);
            setUser(null);
            return;
          }
          await persistSession(savedToken, me);
          if (pendingRef.current && !me.onboarding_completed) {
            await flushPendingOnboarding(savedToken, me);
          }
        } catch (err) {
          if (sessionGenRef.current !== gen) return;
          const msg = err instanceof Error ? err.message.toLowerCase() : '';
          if (msg.includes('401') || msg.includes('invalid') || msg.includes('expired')) {
            await clearStoredAuth();
            setToken(null);
            setUser(null);
          } else if (blocking) {
            setError(
              err instanceof Error ? err.message : 'Check your internet connection and try again.'
            );
          }
        }
      };

      if (cachedUser) {
        setToken(savedToken);
        setUser(cachedUser);
        if (cachedUser.theme_preference === 'dark' || cachedUser.theme_preference === 'paper') {
          setMode(cachedUser.theme_preference);
        }
        syncProfile(false);
        return;
      }

      await syncProfile(true);
    } finally {
      setInitializing(false);
    }
  }, [clearStoredAuth, flushPendingOnboarding, persistSession, setMode]);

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
    await cacheUser(me);
  }, [token, bootstrap, cacheUser]);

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
      await cacheUser(updated);
      if (updated.theme_preference === 'dark' || updated.theme_preference === 'paper') {
        setMode(updated.theme_preference);
      }
      return updated;
    },
    [token, cacheUser, savePendingOnboarding, setMode]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      sessionGenRef.current += 1;
      const res = await api.login(email, password);
      await persistSession(res.token, res.user);
      return await flushPendingOnboarding(res.token, res.user);
    },
    [flushPendingOnboarding, persistSession]
  );

  const register = useCallback(
    async (email: string, password: string, name = '') => {
      sessionGenRef.current += 1;
      const chosenName = name.trim() || pendingRef.current?.name || user?.name || '';
      const res = await api.register(email, password, chosenName);
      await persistSession(res.token, res.user);
      return await flushPendingOnboarding(res.token, res.user);
    },
    [flushPendingOnboarding, persistSession, user?.name]
  );

  const loginWithApple = useCallback(
    async (identityToken: string, fullName = '') => {
      sessionGenRef.current += 1;
      const chosenName = fullName.trim() || pendingRef.current?.name || user?.name || '';
      const res = await api.loginWithApple(identityToken, chosenName);
      await persistSession(res.token, res.user);
      return await flushPendingOnboarding(res.token, res.user);
    },
    [flushPendingOnboarding, persistSession, user?.name]
  );

  const loginWithToken = useCallback(
    async (jwtToken: string) => {
      sessionGenRef.current += 1;
      const me = await api.getMe(jwtToken);
      await persistSession(jwtToken, me);
      return await flushPendingOnboarding(jwtToken, me);
    },
    [flushPendingOnboarding, persistSession]
  );

  const signOut = useCallback(async () => {
    sessionGenRef.current += 1;
    await clearStoredAuth();
    await clearPendingOnboarding();
    setToken(null);
    setUser(null);
  }, [clearPendingOnboarding, clearStoredAuth]);

  const deleteAccount = useCallback(async () => {
    if (!token) {
      throw new Error('You must be signed in to delete your account.');
    }
    const uid = user?.id;
    await api.deleteAccount(token);
    sessionGenRef.current += 1;
    if (uid) {
      const safe = uid.replace(/[^a-zA-Z0-9._-]/g, '_');
      await SecureStore.deleteItemAsync(`veko_entitlement_${safe}`).catch(() => {});
    }
    await clearStoredAuth();
    await clearPendingOnboarding();
    setToken(null);
    setUser(null);
  }, [clearPendingOnboarding, clearStoredAuth, token, user?.id]);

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
      loginWithApple,
      loginWithToken,
      signOut,
      deleteAccount,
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
      loginWithApple,
      loginWithToken,
      signOut,
      deleteAccount,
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
