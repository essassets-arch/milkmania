import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { AUTHORITY_KEY } from '../decorators/authority.decorator';
import { AuthorityGuard } from './authority.guard';

function makeContext(user: Record<string, unknown> | undefined) {
  const handler = () => undefined;
  class DummyController {}
  return {
    getHandler: () => handler,
    getClass: () => DummyController,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as never;
}

describe('AuthorityGuard', () => {
  it('always allows SUPER_ADMIN regardless of section rules', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue({
        FINANCE: { section: 'finance_payments', action: 'EDIT' },
      }),
    } as unknown as Reflector;
    const authorityService = {
      resolveEffectiveAuthorityForUser: jest.fn(),
    };
    const guard = new AuthorityGuard(reflector, authorityService as never);

    await expect(
      guard.canActivate(makeContext({ userId: 'u_admin', role: UserRole.SUPER_ADMIN })),
    ).resolves.toBe(true);
    expect(authorityService.resolveEffectiveAuthorityForUser).not.toHaveBeenCalled();
  });

  it('throws 403 AUTHORITY_WRITE_DENIED when WRITE is turned off for a VENDOR user', async () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === AUTHORITY_KEY
          ? { VENDOR: { section: 'vendor_customers', action: 'WRITE' } }
          : undefined,
      ),
    } as unknown as Reflector;
    const authorityService = {
      resolveEffectiveAuthorityForUser: jest.fn().mockResolvedValue({
        vendor_customers: { read: true, write: false, edit: false, delete: false },
      }),
    };
    const guard = new AuthorityGuard(reflector, authorityService as never);

    try {
      await guard.canActivate(
        makeContext({ userId: 'u_vendor', role: UserRole.VENDOR }),
      );
      throw new Error('Expected ForbiddenException');
    } catch (err) {
      expect(err).toBeInstanceOf(ForbiddenException);
      const res = (err as ForbiddenException).getResponse() as {
        code?: string;
        userMessage?: string;
      };
      expect(res.code).toBe('AUTHORITY_WRITE_DENIED');
      expect(res.userMessage).toContain('view-only');
    }
  });

  it('supports anyOf lookup rules so shared GET endpoints remain accessible when any allowed section permits READ', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue({
        VENDOR: {
          anyOf: [
            { section: 'vendor_zones', action: 'READ' },
            { section: 'vendor_customers', action: 'READ' },
          ],
        },
      }),
    } as unknown as Reflector;
    const authorityService = {
      resolveEffectiveAuthorityForUser: jest.fn().mockResolvedValue({
        vendor_zones: { read: false, write: false, edit: false, delete: false },
        vendor_customers: { read: true, write: true, edit: true, delete: false },
      }),
    };
    const guard = new AuthorityGuard(reflector, authorityService as never);

    await expect(
      guard.canActivate(makeContext({ userId: 'u_vendor', role: UserRole.VENDOR })),
    ).resolves.toBe(true);
  });

  it('allows CONSUMER on shared routes without an authority panel restriction', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue({
        FINANCE: { section: 'finance_payments', action: 'READ' },
      }),
    } as unknown as Reflector;
    const authorityService = {
      resolveEffectiveAuthorityForUser: jest.fn(),
    };
    const guard = new AuthorityGuard(reflector, authorityService as never);

    await expect(
      guard.canActivate(
        makeContext({ userId: 'u_consumer', role: UserRole.CONSUMER }),
      ),
    ).resolves.toBe(true);
    expect(authorityService.resolveEffectiveAuthorityForUser).not.toHaveBeenCalled();
  });

  it('blocks unauthenticated requests when authority rules are present', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue({
        FINANCE: { section: 'finance_payments', action: 'READ' },
      }),
    } as unknown as Reflector;
    const guard = new AuthorityGuard(reflector, {} as never);
    await expect(guard.canActivate(makeContext(undefined))).rejects.toThrow(
      ForbiddenException,
    );
    expect(BadRequestException).toBeDefined();
  });
});
