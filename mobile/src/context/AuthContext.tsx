import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { api, OnboardingPayload, UserProfile } from '@/api/client';
import { useTheme } from '@/theme/ThemeProvider';

const TOKEN_STORAGE_KEY = 'veko_jwt_token';

interface AuthContextValue {
  token: string | null;
  user: UserProfile | null;
  initializing: boolean;
  error: string | null;
  refreshUser: () => Promise<void>;
  saveOnboarding: (payload: OnboardingPayload) => Promise<UserProfile>;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (email: string, password: string, name?: string) => Promise<UserProfile>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setMode } = useTheme();
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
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

  const bootstrap = useCallback(async () => {
    setInitializing(true);
    setError(null);
    try {
      const savedToken = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY).catch(() => null);
      if (savedToken) {
        try {
          const me = await api.getMe(savedToken);
          await persistSession(savedToken, me);
          return;
        } catch {
          // Token expired or invalid — fall through to fresh guest session
        }
      }
      const guest = await api.createGuest();
      await persistSession(guest.token, guest.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Veko server.');
    } finally {
      setInitializing(false);
    }
  }, [persistSession]);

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

  const saveOnboarding = useCallback(
    async (payload: OnboardingPayload) => {
      let activeToken = token;
      if (!activeToken) {
        const guest = await api.createGuest();
        activeToken = guest.token;
        await persistSession(guest.token, guest.user);
      }
      const updated = await api.updateOnboarding(activeToken, payload);
      setUser(updated);
      if (updated.theme_preference === 'dark' || updated.theme_preference === 'paper') {
        setMode(updated.theme_preference);
      }
      return updated;
    },
    [token, persistSession, setMode]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login(email, password);
      await persistSession(res.token, res.user);
      return res.user;
    },
    [persistSession]
  );

  const register = useCallback(
    async (email: string, password: string, name = '') => {
      const res = await api.register(email, password, name || user?.name || '', token);
      await persistSession(res.token, res.user);
      return res.user;
    },
    [persistSession, token, user?.name]
  );

  const signOut = useCallback(async () => {
    await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY).catch(() => {});
    const guest = await api.createGuest();
    await persistSession(guest.token, guest.user);
  }, [persistSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      user,
      initializing,
      error,
      refreshUser,
      saveOnboarding,
      login,
      register,
      signOut,
    }),
    [token, user, initializing, error, refreshUser, saveOnboarding, login, register, signOut]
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
