'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  AUTHORITY_SYNC_CHANNEL,
  AUTHORITY_SYNC_STORAGE_KEY,
  UserRole,
} from '@milkmania/shared';
import { authApi } from './finance-api';
import {
  ApiClientError,
  isUnauthenticatedError,
  registerAuthorityDeniedHandler,
  registerUnauthorizedHandler,
  setCsrfToken,
} from './api-client';
import type { AuthUser } from './types';

export { isUnauthenticatedError };

export type AuthStatus =
  | 'loading'
  | 'authenticated'
  | 'unauthenticated'
  | 'wrong_role'
  | 'error';

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  authError: string | null;
  login: (identifier: string, password: string, totpCode?: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const FINANCE_BADGE_STORAGE_KEY = 'organic_hills_finance_badges_v1';
const FINANCE_SESSION_HINT_KEY = 'organic_hills_finance_session_hint_v1';

function setFinanceSessionHint(present: boolean): void {
  try {
    if (present) {
      window.localStorage.setItem(FINANCE_SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(FINANCE_SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function getFinanceSessionHint(): boolean {
  try {
    return window.localStorage.getItem(FINANCE_SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [authError, setAuthError] = useState<string | null>(null);

  const evaluateUser = useCallback((candidate: AuthUser | null) => {
    setAuthError(null);
    if (!candidate) {
      setFinanceSessionHint(false);
      setUser(null);
      setStatus('unauthenticated');
      return;
    }
    if (candidate.role !== UserRole.FINANCE) {
      setFinanceSessionHint(false);
      setUser(candidate);
      setStatus('wrong_role');
      return;
    }
    setFinanceSessionHint(true);
    setUser(candidate);
    setStatus('authenticated');
  }, []);

  const handleAuthCheckFailure = useCallback(
    (err: unknown) => {
      if (isUnauthenticatedError(err)) {
        evaluateUser(null);
        return;
      }
      setAuthError(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not check your session right now. Please try again.',
      );
      setStatus('error');
    },
    [evaluateUser],
  );

  const refreshUser = useCallback(async () => {
    try {
      const res = await authApi.me();
      evaluateUser(res.user);
    } catch (err) {
      handleAuthCheckFailure(err);
    }
  }, [evaluateUser, handleAuthCheckFailure]);

  useEffect(() => {
    let active = true;
    registerUnauthorizedHandler(() => {
      if (active) {
        setFinanceSessionHint(false);
        setUser(null);
        setAuthError(null);
        setStatus('unauthenticated');
      }
    });

    const isLoginRoute =
      typeof window !== 'undefined' &&
      window.location.pathname.endsWith('/login');
    if (isLoginRoute && !getFinanceSessionHint()) {
      setStatus('unauthenticated');
      return () => {
        active = false;
        registerUnauthorizedHandler(null);
      };
    }

    (async () => {
      try {
        const res = await authApi.me();
        if (active) evaluateUser(res.user);
      } catch (err) {
        if (active) handleAuthCheckFailure(err);
      }
    })();

    return () => {
      active = false;
      registerUnauthorizedHandler(null);
    };
  }, [evaluateUser, handleAuthCheckFailure]);

  // Keep live authority & session fresh instantly across tabs, window focus, 403s, and cross-device edits
  useEffect(() => {
    if (status !== 'authenticated') return;
    let lastCheck = 0;
    let inFlight = false;

    const syncNow = (force = false) => {
      if (inFlight) return;
      if (!force && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      const now = Date.now();
      if (!force && now - lastCheck < 1_500) return;
      lastCheck = now;
      inFlight = true;
      void authApi
        .me()
        .then((res) => evaluateUser(res.user))
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
        });
    };

    const onFocusOrVisible = () => syncNow(false);
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === AUTHORITY_SYNC_STORAGE_KEY) {
        syncNow(true);
      }
    };

    registerAuthorityDeniedHandler(() => syncNow(true));

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(AUTHORITY_SYNC_CHANNEL);
        channel.onmessage = () => syncNow(true);
      }
    } catch {
      channel = null;
    }

    const pollTimer = window.setInterval(() => syncNow(false), 15_000);
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    window.addEventListener('storage', onStorage);

    return () => {
      registerAuthorityDeniedHandler(null);
      window.clearInterval(pollTimer);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.removeEventListener('storage', onStorage);
      try {
        channel?.close();
      } catch {
        // Ignore close errors
      }
    };
  }, [status, evaluateUser]);

  const login = useCallback(
    async (identifier: string, password: string, totpCode?: string): Promise<AuthUser> => {
      const res = await authApi.login(identifier, password, totpCode);
      if (res.user.role !== UserRole.FINANCE) {
        await authApi.logout().catch(() => {
          setCsrfToken(null);
        });
        setUser(null);
        setAuthError(null);
        setStatus('unauthenticated');
        throw new Error(
          'This portal is only for Finance Team members. Please use the Super Admin or mobile app for your account.',
        );
      }
      setFinanceSessionHint(true);
      setUser(res.user);
      setAuthError(null);
      setStatus('authenticated');
      return res.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    await authApi.logout().catch(() => {
      setCsrfToken(null);
    });
    setFinanceSessionHint(false);
    try {
      window.sessionStorage.removeItem(FINANCE_BADGE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setUser(null);
    setAuthError(null);
    setStatus('unauthenticated');
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, status, authError, login, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider.');
  }
  return ctx;
}
