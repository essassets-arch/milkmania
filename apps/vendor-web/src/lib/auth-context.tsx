'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { UserRole } from '@milkmania/shared';
import { ApiClientError, registerUnauthorizedHandler, setCsrfToken } from './api-client';
import { vendorAuthApi, type VendorAuthUser } from './vendor-api';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error';

interface AuthContextValue {
  status: AuthStatus;
  user: VendorAuthUser | null;
  authError: string | null;
  login: (identifier: string, password: string) => Promise<VendorAuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<VendorAuthUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const evaluateUser = useCallback((u: VendorAuthUser | null) => {
    if (!u || u.role !== UserRole.VENDOR) {
      setUser(null);
      setStatus('unauthenticated');
      return;
    }
    setUser(u);
    setAuthError(null);
    setStatus('authenticated');
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await vendorAuthApi.me();
      evaluateUser(res.user);
    } catch (err) {
      if (err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403)) {
        setUser(null);
        setStatus('unauthenticated');
        return;
      }
      setAuthError(err instanceof ApiClientError ? err.userMessage : 'Could not verify session.');
      setStatus('error');
    }
  }, [evaluateUser]);

  useEffect(() => {
    let active = true;
    registerUnauthorizedHandler(() => {
      if (active) {
        setUser(null);
        setStatus('unauthenticated');
      }
    });

    const isLogin = typeof window !== 'undefined' && window.location.pathname.endsWith('/login');
    if (isLogin) {
      setStatus('unauthenticated');
      return () => {
        active = false;
        registerUnauthorizedHandler(null);
      };
    }

    refreshUser();
    return () => {
      active = false;
      registerUnauthorizedHandler(null);
    };
  }, [refreshUser]);

  // Keep live authority fresh when returning to the Vendor tab
  useEffect(() => {
    if (status !== 'authenticated') return;
    let lastCheck = Date.now();
    const onFocusOrVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastCheck < 10_000) return;
      lastCheck = now;
      void vendorAuthApi
        .me()
        .then((res) => evaluateUser(res.user))
        .catch(() => undefined);
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [status, evaluateUser]);

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await vendorAuthApi.login(identifier, password);
    if (res.user.role !== UserRole.VENDOR) {
      await vendorAuthApi.logout().catch(() => setCsrfToken(null));
      setUser(null);
      setStatus('unauthenticated');
      throw new Error('This portal is only for Milk Vendors. Please use the right panel for your account.');
    }
    setUser(res.user);
    setAuthError(null);
    setStatus('authenticated');
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await vendorAuthApi.logout().catch(() => undefined);
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  return (
    <AuthContext.Provider value={{ status, user, authError, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
