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
import { authApi } from './admin-api';
import {
  ApiClientError,
  isUnauthenticatedError,
  markSessionFresh,
  proactiveRefreshSession,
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
      (candidate.role === UserRole.STAFF &&
        (Boolean(candidate.staffRole?.isActive) || Boolean(candidate.effectiveAuthority)));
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
        if (active) {
          markSessionFresh();
          evaluateUser(res.user);
        }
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
    async (identifier: string, password: string, totpCode?: string): Promise<AuthUser> => {
      const res = await authApi.login(identifier, password, totpCode);
      const isAllowedAdmin =
        res.user.role === UserRole.SUPER_ADMIN ||
        (res.user.role === UserRole.STAFF &&
          (Boolean(res.user.staffRole?.isActive) || Boolean(res.user.effectiveAuthority)));
      if (!isAllowedAdmin) {
        await authApi.logout().catch(() => {
          setCsrfToken(null);
        });
        setUser(null);
        setAuthError(null);
        setStatus('unauthenticated');
        throw new Error(
          'This portal is only for Super Admin and authorized Operations Staff accounts. Please use the Finance, Vendor, or Delivery portal for your account.',
        );
      }
      markSessionFresh();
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
    if (status !== 'authenticated') return;

    const PROACTIVE_REFRESH_AGE_MS = 11 * 60 * 1000;
    let lastFocusCheck = 0;

    const maybeProactiveRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void proactiveRefreshSession(PROACTIVE_REFRESH_AGE_MS).then((refreshed) => {
        if (refreshed) evaluateUser(refreshed);
      });
    };

    const interval = window.setInterval(maybeProactiveRefresh, 60_000);

    const onFocus = (force = false) => {
      const now = Date.now();
      if (!force && now - lastFocusCheck < 1_500) return;
      lastFocusCheck = now;
      void proactiveRefreshSession(PROACTIVE_REFRESH_AGE_MS).then((refreshed) => {
        if (refreshed) {
          evaluateUser(refreshed);
        } else {
          void refreshUser(true);
        }
      });
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        onFocus(false);
      }
    };

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === AUTHORITY_SYNC_STORAGE_KEY) {
        onFocus(true);
      }
    };

    registerAuthorityDeniedHandler(() => onFocus(true));

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(AUTHORITY_SYNC_CHANNEL);
        channel.onmessage = () => onFocus(true);
      }
    } catch {
      channel = null;
    }

    // Also poll live authority every 15s for Operations Staff accounts (cross-device sync)
    const staffPoll =
      user?.role === UserRole.STAFF
        ? window.setInterval(() => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
              return;
            }
            void refreshUser(true);
          }, 15_000)
        : null;

    const handleWindowFocus = () => onFocus(false);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('storage', onStorage);
    return () => {
      registerAuthorityDeniedHandler(null);
      window.clearInterval(interval);
      if (staffPoll !== null) window.clearInterval(staffPoll);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', onStorage);
      try {
        channel?.close();
      } catch {
        // Ignore close errors
      }
    };
  }, [status, user?.role, refreshUser, evaluateUser]);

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
