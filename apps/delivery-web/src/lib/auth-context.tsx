'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { UserRole } from '@milkmania/shared';
import {
  ApiClientError,
  markDeliveryTokenFresh,
  proactiveDeliveryRefresh,
  registerUnauthorizedHandler,
  setCsrfToken,
} from './api-client';
import { deliveryAuthApi, type DeliveryAuthUser } from './delivery-api';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error';

interface AuthContextValue {
  status: AuthStatus;
  user: DeliveryAuthUser | null;
  authError: string | null;
  login: (identifier: string, password: string) => Promise<DeliveryAuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<DeliveryAuthUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const evaluateUser = useCallback((u: DeliveryAuthUser | null) => {
    if (!u || u.role !== UserRole.DELIVERY_BOY) {
      setUser(null);
      setStatus('unauthenticated');
      return;
    }
    setUser(u);
    setAuthError(null);
    setStatus('authenticated');
    markDeliveryTokenFresh();
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await deliveryAuthApi.me();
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

    void refreshUser();
    return () => {
      active = false;
      registerUnauthorizedHandler(null);
    };
  }, [refreshUser]);

  // Keep the 15-minute access cookie fresh in the background so idle tabs don't hit 401
  useEffect(() => {
    if (status !== 'authenticated') return;
    const interval = window.setInterval(() => {
      void proactiveDeliveryRefresh();
    }, 11 * 60 * 1000);
    const onFocusOrVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void proactiveDeliveryRefresh();
      void deliveryAuthApi
        .me()
        .then((res) => evaluateUser(res.user))
        .catch(() => undefined);
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [status]);

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await deliveryAuthApi.login(identifier, password);
    if (res.user.role !== UserRole.DELIVERY_BOY) {
      await deliveryAuthApi.logout().catch(() => setCsrfToken(null));
      setUser(null);
      setStatus('unauthenticated');
      throw new Error('This portal is only for Delivery Partners. Please use the right panel for your account.');
    }
    setUser(res.user);
    setAuthError(null);
    setStatus('authenticated');
    markDeliveryTokenFresh();
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await deliveryAuthApi.logout().catch(() => undefined);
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
