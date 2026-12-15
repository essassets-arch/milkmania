'use client';

import { useCallback } from 'react';
import {
  hasAuthority,
  type AuthorityAction,
  type AuthoritySectionKey,
} from '@milkmania/shared';
import { ApiClientError } from './api-client';
import { useAuth } from './auth-context';

export function useAuthority() {
  const { user, refreshUser } = useAuth();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const can = useCallback(
    (section: AuthoritySectionKey, action: AuthorityAction): boolean => {
      if (!user) return false;
      if (user.role === 'SUPER_ADMIN') return true;
      return hasAuthority(user.effectiveAuthority, section, action, user.role);
    },
    [user],
  );

  const canRead = useCallback(
    (section: AuthoritySectionKey) => can(section, 'READ'),
    [can],
  );
  const canWrite = useCallback(
    (section: AuthoritySectionKey) => can(section, 'WRITE'),
    [can],
  );
  const canEdit = useCallback(
    (section: AuthoritySectionKey) => can(section, 'EDIT'),
    [can],
  );
  const canDelete = useCallback(
    (section: AuthoritySectionKey) => can(section, 'DELETE'),
    [can],
  );

  const isViewOnly = useCallback(
    (section: AuthoritySectionKey): boolean => {
      if (isSuperAdmin) return false;
      return (
        can(section, 'READ') &&
        !can(section, 'WRITE') &&
        !can(section, 'EDIT') &&
        !can(section, 'DELETE')
      );
    },
    [can, isSuperAdmin],
  );

  const syncIfAuthorityError = useCallback(
    (err: unknown) => {
      if (
        err instanceof ApiClientError &&
        err.statusCode === 403 &&
        err.code.startsWith('AUTHORITY_')
      ) {
        void refreshUser();
      }
    },
    [refreshUser],
  );

  return {
    isSuperAdmin,
    authorityMap: user?.effectiveAuthority ?? null,
    can,
    canRead,
    canWrite,
    canEdit,
    canDelete,
    isViewOnly,
    syncIfAuthorityError,
  };
}
