import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { AuthorityController } from './authority.controller';
import { AuthorityService } from './authority.service';

function makeReq(): RequestWithContext {
  return {
    requestId: 'req_authz_01',
    header: () => 'jest',
    headers: {},
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' },
  } as unknown as RequestWithContext;
}

describe('AuthorityController & AuthorityService', () => {
  it('locks AuthorityController strictly to SUPER_ADMIN only (blocks privilege escalation)', () => {
    const controllerRoles = Reflect.getMetadata(
      ROLES_KEY,
      AuthorityController,
    ) as UserRole[];
    expect(controllerRoles).toEqual([UserRole.SUPER_ADMIN]);
  });

  it('resolves 3-tier precedence: user override > panel default > canonical default, and falls back cleanly if Redis fails', async () => {
    const prisma = {
      panelAuthorityPolicy: {
        findMany: jest.fn().mockResolvedValue([
          {
            sectionKey: 'vendor_customers',
            canRead: true,
            canWrite: true,
            canEdit: false,
            canDelete: false,
          },
        ]),
      },
      userAuthorityOverride: {
        findMany: jest.fn().mockResolvedValue([
          {
            sectionKey: 'vendor_customers',
            canRead: true,
            canWrite: false,
            canEdit: false,
            canDelete: false,
          },
        ]),
      },
    };
    const redis = {
      client: {
        get: jest.fn().mockRejectedValue(new Error('Redis offline')),
        set: jest.fn().mockRejectedValue(new Error('Redis offline')),
      },
    };
    const audit = { log: jest.fn() };

    const service = new AuthorityService(
      prisma as never,
      redis as never,
      audit as never,
    );

    const eff = await service.resolveEffectiveAuthorityForUser(
      'u_vendor_1',
      UserRole.VENDOR,
    );

    expect(eff?.vendor_customers).toEqual({
      read: true,
      write: false,
      edit: false,
      delete: false,
    });
    // Non-overridden section falls back to canonical default
    expect(eff?.vendor_dispatch).toEqual({
      read: true,
      write: true,
      edit: true,
      delete: false,
    });
  });

  it('rejects restricting a SUPER_ADMIN user with CANNOT_RESTRICT_SUPER_ADMIN', async () => {
    const prisma = {
      user: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'u_admin',
          role: UserRole.SUPER_ADMIN,
          fullName: 'Super Admin',
          phone: '+919000000001',
          email: 'admin@organichills.in',
          isActive: true,
          lastLoginAt: null,
          vendorProfile: null,
          deliveryBoyProfile: null,
          staffRole: null,
          authorityOverrides: [],
        }),
      },
    };
    const service = new AuthorityService(
      prisma as never,
      { client: {} } as never,
      { log: jest.fn() } as never,
    );

    await expect(service.getPersonAuthority('u_admin')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('normalizes Read OFF cascade, writes AuditLog, and increments panel version in Redis on updatePanelPolicy', async () => {
    const tx = {
      panelAuthorityPolicy: {
        upsert: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      panelAuthorityPolicy: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      runInTransaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    };
    const redis = {
      client: {
        incr: jest.fn().mockResolvedValue(2),
      },
    };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };

    const service = new AuthorityService(
      prisma as never,
      redis as never,
      audit as never,
    );

    const admin: AuthenticatedUser = {
      userId: 'u_admin',
      role: UserRole.SUPER_ADMIN,
      sessionId: 'sess_1',
    };

    const res = await service.updatePanelPolicy(
      'VENDOR',
      [{ sectionKey: 'vendor_customers', read: false }],
      admin,
      makeReq(),
    );

    expect(res.updated[0]?.grant).toEqual({
      read: false,
      write: false,
      edit: false,
      delete: false,
    });
    expect(tx.panelAuthorityPolicy.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          canRead: false,
          canWrite: false,
          canEdit: false,
          canDelete: false,
        }),
      }),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTHORITY_PANEL_POLICY_UPDATED',
        entityType: 'Authority',
        entityId: 'VENDOR',
      }),
      tx,
    );
    expect(redis.client.incr).toHaveBeenCalledWith('authz:pver:v1:VENDOR');
  });

  it('rejects cross-panel section keys when updating a panel policy', async () => {
    const prisma = {
      panelAuthorityPolicy: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new AuthorityService(
      prisma as never,
      { client: {} } as never,
      { log: jest.fn() } as never,
    );

    await expect(
      service.updatePanelPolicy(
        'FINANCE',
        [{ sectionKey: 'vendor_customers', read: false }],
        { userId: 'u_admin', role: UserRole.SUPER_ADMIN, sessionId: 's1' },
        makeReq(),
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
