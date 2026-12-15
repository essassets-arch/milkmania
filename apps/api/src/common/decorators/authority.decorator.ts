import { SetMetadata } from '@nestjs/common';
import type {
  AuthorityAction,
  AuthorityPanel,
  AuthoritySectionKey,
} from '@milkmania/shared';

export interface AuthoritySingleCheck {
  section: AuthoritySectionKey;
  action: AuthorityAction;
}

export type AuthorityRequirement =
  | AuthoritySingleCheck
  | { anyOf: AuthoritySingleCheck[] };

export type RoleAuthorityMap = Partial<Record<AuthorityPanel, AuthorityRequirement>>;

export const AUTHORITY_KEY = 'required_authority';

export const RequireAuthority = (rules: RoleAuthorityMap) =>
  SetMetadata(AUTHORITY_KEY, rules);
