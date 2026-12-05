'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { UserRole } from '@milkmania/shared';
import { authApi } from './admin-api';
import {
  ApiClientError,
  isUnauthenticatedError,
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
  login: (identifier: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const ADMIN_BADGE_STORAGE_KEY = 'organic_hills_admin_badges_v1';
const ADMIN_SESSION_HINT_KEY = 'organic_hills_admin_session_hint_v1';

function setAdminSessionHint(present: boolean): void {
  try {
    if (present) {
      window.localStorage.setItem(ADMIN_SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(ADMIN_SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function getAdminSessionHint(): boolean {
  try {
    return window.localStorage.getItem(ADMIN_SESSION_HINT_KEY) === '1';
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
      setAdminSessionHint(false);
      setUser(null);
      setStatus('unauthenticated');
      return;
    }
    const isAllowedAdmin =
      candidate.role === UserRole.SUPER_ADMIN ||
      (candidate.role === UserRole.STAFF && Boolean(candidate.staffRole?.isActive));
    if (!isAllowedAdmin) {
      setAdminSessionHint(false);
      setUser(candidate);
      setStatus('wrong_role');
      return;
    }
    setAdminSessionHint(true);
    setUser(candidate);
    setStatus('authenticated');
  }, []);

  const handleAuthCheckFailure = useCallback(
    (err: unknown, isBackgroundCheck = false) => {
      if (isUnauthenticatedError(err)) {
        evaluateUser(null);
        return;
      }
      // On background window-focus checks, keep the authenticated workspace mounted
      // so transient network/rate-limit blips never wipe unsaved forms or drawers.
      if (isBackgroundCheck) {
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

  const refreshUser = useCallback(
    async (isBackgroundCheck = false) => {
      try {
        const res = await authApi.me();
        evaluateUser(res.user);
      } catch (err) {
        handleAuthCheckFailure(err, isBackgroundCheck);
      }
    },
    [evaluateUser, handleAuthCheckFailure],
  );

  useEffect(() => {
    let active = true;
    registerUnauthorizedHandler(() => {
      if (active) {
        setAdminSessionHint(false);
        setUser(null);
        setAuthError(null);
        setStatus('unauthenticated');
      }
    });

    const isLoginRoute =
      typeof window !== 'undefined' && window.location.pathname.endsWith('/login');
    if (isLoginRoute && !getAdminSessionHint()) {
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

  const login = useCallback(
    async (identifier: string, password: string): Promise<AuthUser> => {
      const res = await authApi.login(identifier, password);
      if (res.user.role !== UserRole.SUPER_ADMIN) {
        await authApi.logout().catch(() => {
          setCsrfToken(null);
        });
        setUser(null);
        setAuthError(null);
        setStatus('unauthenticated');
        throw new Error(
          'This portal is only for Super Admin team members. Please use the Finance or mobile app for your account.',
        );
      }
      setAdminSessionHint(true);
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
    setAdminSessionHint(false);
    try {
      window.sessionStorage.removeItem(ADMIN_BADGE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setUser(null);
    setAuthError(null);
    setStatus('unauthenticated');
  }, []);

  useEffect(() => {
    let lastCheck = Date.now();
    const onFocus = () => {
      if (status !== 'authenticated') return;
      const now = Date.now();
      if (now - lastCheck < 10_000) return;
      lastCheck = now;
      void refreshUser(true);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [status, refreshUser]);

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
