import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { UserRole } from '@milkmania/shared';
import {
  ApiClientError,
  clearSessionTokens,
  hydrateTokens,
  isUnauthenticatedError,
  registerUnauthorizedHandler,
  setSessionTokens,
} from './api-client';
import { authApi } from './consumer-api';
import { CONSUMER_COPY } from './copy';
import type {
  AuthUser,
  MobileAuthResponse,
  RegisterConsumerInput,
} from './types';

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
  loginWithOtp: (phone: string, code: string) => Promise<AuthUser>;
  register: (input: RegisterConsumerInput) => Promise<MobileAuthResponse>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [authError, setAuthError] = useState<string | null>(null);

  const evaluateUser = useCallback((candidate: AuthUser | null) => {
    setAuthError(null);
    if (!candidate) {
      setUser(null);
      setStatus('unauthenticated');
      return;
    }
    if (candidate.role !== UserRole.CONSUMER) {
      setUser(candidate);
      setStatus('wrong_role');
      return;
    }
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
          : CONSUMER_COPY.sessionCheckErrorMessage,
      );
      setStatus('error');
    },
    [evaluateUser],
  );

  const refreshUser = useCallback(async () => {
    setStatus('loading');
    setAuthError(null);
    const tokens = await hydrateTokens();
    if (!tokens) {
      evaluateUser(null);
      return;
    }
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
        setUser(null);
        setAuthError(null);
        setStatus('unauthenticated');
      }
    });

    (async () => {
      const tokens = await hydrateTokens();
      if (!tokens) {
        if (active) evaluateUser(null);
        return;
      }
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
      await setSessionTokens({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
      });

      if (res.user.role !== UserRole.CONSUMER) {
        await authApi.logout().catch(() => undefined);
        await clearSessionTokens();
        setUser(null);
        setAuthError(null);
        setStatus('unauthenticated');
        throw new Error(CONSUMER_COPY.wrongRoleMessage);
      }

      setUser(res.user);
      setAuthError(null);
      setStatus('authenticated');
      return res.user;
    },
    [],
  );

  const loginWithOtp = useCallback(
    async (phone: string, code: string): Promise<AuthUser> => {
      const res = await authApi.verifyOtp(phone, code);
      await setSessionTokens({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
      });

      if (res.user.role !== UserRole.CONSUMER) {
        await authApi.logout().catch(() => undefined);
        await clearSessionTokens();
        setUser(null);
        setAuthError(null);
        setStatus('unauthenticated');
        throw new Error(CONSUMER_COPY.wrongRoleMessage);
      }

      setUser(res.user);
      setAuthError(null);
      setStatus('authenticated');
      return res.user;
    },
    [],
  );

  const register = useCallback(
    async (input: RegisterConsumerInput): Promise<MobileAuthResponse> => {
      const res = await authApi.register(input);
      await setSessionTokens({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
      });
      setUser(res.user);
      setAuthError(null);
      setStatus('authenticated');
      return res;
    },
    [],
  );

  const logout = useCallback(async () => {
    await authApi.logout().catch(() => undefined);
    await clearSessionTokens();
    setUser(null);
    setAuthError(null);
    setStatus('unauthenticated');
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        status,
        authError,
        login,
        loginWithOtp,
        register,
        logout,
        refreshUser,
      }}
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
