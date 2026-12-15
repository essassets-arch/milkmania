import 'reflect-metadata';
import {
  Controller,
  Get,
  INestApplication,
  Post,
  ValidationPipe,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AuthorityPanel as PrismaAuthorityPanel, UserRole } from '@prisma/client';
import request from 'supertest';
import { BANNED_UI_TERMS } from '@milkmania/shared';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { AuthorityGuard } from '../../common/guards/authority.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { AuditService } from '../audit/audit.service';
import { AuthorityController } from './authority.controller';
import { AuthorityService } from './authority.service';

@Controller('probe')
class ProbeOperationsController {
  @Get('vendor-customers')
  @Roles(UserRole.SUPER_ADMIN, UserRole.VENDOR)
  @RequireAuthority({ VENDOR: { section: 'vendor_customers', action: 'READ' } })
  listVendorCustomers() {
    return { ok: true, op: 'READ' };
  }

  @Post('vendor-customers')
  @Roles(UserRole.SUPER_ADMIN, UserRole.VENDOR)
  @RequireAuthority({ VENDOR: { section: 'vendor_customers', action: 'WRITE' } })
  createVendorCustomer() {
    return { ok: true, op: 'WRITE' };
  }

  @Post('finance-handovers')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE)
  @RequireAuthority({ FINANCE: { section: 'finance_cod_cash', action: 'WRITE' } })
  confirmFinanceHandover() {
    return { ok: true, op: 'HANDOVER' };
  }
}

interface StoredPolicy {
  panel: PrismaAuthorityPanel;
  sectionKey: string;
  canRead: boolean;
  canWrite: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

interface StoredOverride extends StoredPolicy {
  userId: string;
}

function assertPlainMessage(body: Record<string, unknown>) {
  const msg = String(body.message ?? '');
  expect(msg.length).toBeGreaterThan(3);
  for (const term of BANNED_UI_TERMS) {
    expect(msg.toLowerCase()).not.toContain(term.toLowerCase());
  }
}

describe('Authority HTTP Pipeline Integration (Guards + Redis Cache + Controller)', () => {
  let app: INestApplication;
  const panelPolicies = new Map<string, StoredPolicy>();
  const userOverrides = new Map<string, StoredOverride>();
  const redisStore = new Map<string, string>();
  const auditLogs: Array<{ action: string; entityId?: string }> = [];

  const users = [
    {
      id: 'usr_super_admin_01',
      role: UserRole.SUPER_ADMIN,
      fullName: 'Super Admin',
      phone: '+919000000001',
      email: 'admin@organichills.in',
      isActive: true,
      deletedAt: null,
      lastLoginAt: null,
      vendorProfile: null,
      deliveryBoyProfile: null,
      staffRole: null,
    },
    {
      id: 'usr_finance_01',
      role: UserRole.FINANCE,
      fullName: 'Finance Lead',
      phone: '+919000000002',
      email: 'finance@organichills.in',
      isActive: true,
      deletedAt: null,
      lastLoginAt: null,
      vendorProfile: null,
      deliveryBoyProfile: null,
      staffRole: null,
    },
    {
      id: 'usr_vendor_01',
      role: UserRole.VENDOR,
      fullName: 'Gir Dairy Vendor',
      phone: '+919000000005',
      email: 'vendor@organichills.in',
      isActive: true,
      deletedAt: null,
      lastLoginAt: null,
      vendorProfile: { id: 'vp_01', companyName: 'Gir Dairy Farm' },
      deliveryBoyProfile: null,
      staffRole: null,
    },
  ];

  const prismaMock = {
    panelAuthorityPolicy: {
      findMany: jest.fn(({ where }: { where?: { panel?: PrismaAuthorityPanel } } = {}) => {
        const list = [...panelPolicies.values()];
        return Promise.resolve(
          where?.panel ? list.filter((r) => r.panel === where.panel) : list,
        );
      }),
      upsert: jest.fn(({ where, update, create }: any) => {
        const key = `${where.panel_sectionKey.panel}:${where.panel_sectionKey.sectionKey}`;
        const existing = panelPolicies.get(key);
        const next: StoredPolicy = existing
          ? { ...existing, ...update }
          : {
              panel: create.panel,
              sectionKey: create.sectionKey,
              canRead: create.canRead,
              canWrite: create.canWrite,
              canEdit: create.canEdit,
              canDelete: create.canDelete,
            };
        panelPolicies.set(key, next);
        return Promise.resolve(next);
      }),
    },
    userAuthorityOverride: {
      findMany: jest.fn(({ where }: { where?: { userId?: string; panel?: PrismaAuthorityPanel } } = {}) => {
        let list = [...userOverrides.values()];
        if (where?.userId) list = list.filter((r) => r.userId === where.userId);
        if (where?.panel) list = list.filter((r) => r.panel === where.panel);
        return Promise.resolve(list);
      }),
      upsert: jest.fn(({ where, update, create }: any) => {
        const id = where.userId_panel_sectionKey;
        const key = `${id.userId}:${id.panel}:${id.sectionKey}`;
        const existing = userOverrides.get(key);
        const next: StoredOverride = existing
          ? { ...existing, ...update }
          : {
              userId: create.userId,
              panel: create.panel,
              sectionKey: create.sectionKey,
              canRead: create.canRead,
              canWrite: create.canWrite,
              canEdit: create.canEdit,
              canDelete: create.canDelete,
            };
        userOverrides.set(key, next);
        return Promise.resolve(next);
      }),
      deleteMany: jest.fn(({ where }: { where?: { userId?: string; panel?: PrismaAuthorityPanel; sectionKey?: string } } = {}) => {
        let count = 0;
        for (const [key, val] of userOverrides.entries()) {
          const matchUser = !where?.userId || val.userId === where.userId;
          const matchPanel = !where?.panel || val.panel === where.panel;
          const matchSec = !where?.sectionKey || val.sectionKey === where.sectionKey;
          if (matchUser && matchPanel && matchSec) {
            userOverrides.delete(key);
            count += 1;
          }
        }
        return Promise.resolve({ count });
      }),
    },
    user: {
      findFirst: jest.fn(({ where }: { where?: { id?: string } }) => {
        const found = users.find((u) => u.id === where?.id);
        if (!found) return Promise.resolve(null);
        return Promise.resolve({
          ...found,
          authorityOverrides: [...userOverrides.values()].filter(
            (o) => o.userId === found.id,
          ),
        });
      }),
      findMany: jest.fn(({ where }: { where?: { role?: UserRole } } = {}) => {
        const filtered = where?.role
          ? users.filter((u) => u.role === where.role)
          : users;
        return Promise.resolve(
          filtered.map((u) => ({
            ...u,
            authorityOverrides: [...userOverrides.values()].filter(
              (o) => o.userId === u.id,
            ),
          })),
        );
      }),
    },
    runInTransaction: jest.fn((cb: (tx: unknown) => unknown) => cb(prismaMock)),
  };

  const redisMock = {
    client: {
      get: jest.fn((key: string) => Promise.resolve(redisStore.get(key) ?? null)),
      set: jest.fn((key: string, val: string) => {
        redisStore.set(key, val);
        return Promise.resolve('OK');
      }),
      del: jest.fn((...keys: string[]) => {
        for (const k of keys) redisStore.delete(k);
        return Promise.resolve(keys.length);
      }),
      incr: jest.fn((key: string) => {
        const next = Number(redisStore.get(key) ?? '1') + 1;
        redisStore.set(key, String(next));
        return Promise.resolve(next);
      }),
    },
  };

  const auditMock = {
    log: jest.fn((entry: { action: string; entityId?: string }) => {
      auditLogs.push({ action: entry.action, entityId: entry.entityId });
      return Promise.resolve(undefined);
    }),
  };

  const loggerMock = {
    error: jest.fn(),
    warn: jest.fn(),
    log: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AuthorityController, ProbeOperationsController],
      providers: [
        AuthorityService,
        Reflector,
        { provide: PrismaService, useValue: prismaMock },
        { provide: RedisService, useValue: redisMock },
        { provide: AuditService, useValue: auditMock },
        { provide: AppLoggerService, useValue: loggerMock },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },
        { provide: APP_GUARD, useClass: AuthorityGuard },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use((req: any, _res: any, next: () => void) => {
      req.requestId = 'req_int_01';
      const roleHeader = req.headers['x-test-role'] as UserRole | undefined;
      const userIdHeader = req.headers['x-test-userid'] as string | undefined;
      if (roleHeader && userIdHeader) {
        req.user = {
          userId: userIdHeader,
          role: roleHeader,
          sessionId: 'sess_test',
        };
      }
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    panelPolicies.clear();
    userOverrides.clear();
    redisStore.clear();
    auditLogs.length = 0;
  });

  it('blocks non-SUPER_ADMIN from calling /authority endpoints', async () => {
    const res = await request(app.getHttpServer())
      .get('/authority/overview')
      .set('x-test-role', UserRole.VENDOR)
      .set('x-test-userid', 'usr_vendor_01')
      .expect(403);
    assertPlainMessage(res.body);
  });

  it('enforces per-person Vendor Write toggle immediately via Redis cache invalidation and restores on reset', async () => {
    // Baseline: Vendor can both READ and WRITE
    await request(app.getHttpServer())
      .get('/probe/vendor-customers')
      .set('x-test-role', UserRole.VENDOR)
      .set('x-test-userid', 'usr_vendor_01')
      .expect(200);
    await request(app.getHttpServer())
      .post('/probe/vendor-customers')
      .set('x-test-role', UserRole.VENDOR)
      .set('x-test-userid', 'usr_vendor_01')
      .expect(201);

    // Super Admin turns OFF Write for this Vendor person (Read stays ON)
    await request(app.getHttpServer())
      .put('/authority/users/usr_vendor_01')
      .set('x-test-role', UserRole.SUPER_ADMIN)
      .set('x-test-userid', 'usr_super_admin_01')
      .send({
        updates: [
          { sectionKey: 'vendor_customers', read: true, write: false },
        ],
      })
      .expect(200);

    // Vendor can still READ
    await request(app.getHttpServer())
      .get('/probe/vendor-customers')
      .set('x-test-role', UserRole.VENDOR)
      .set('x-test-userid', 'usr_vendor_01')
      .expect(200);

    // Vendor is IMMEDIATELY blocked on WRITE with plain-language 403
    const denied = await request(app.getHttpServer())
      .post('/probe/vendor-customers')
      .set('x-test-role', UserRole.VENDOR)
      .set('x-test-userid', 'usr_vendor_01')
      .expect(403);
    expect(denied.body.code).toBe('AUTHORITY_WRITE_DENIED');
    assertPlainMessage(denied.body);

    // Super Admin unconditionally retains access even when Vendor is restricted
    await request(app.getHttpServer())
      .post('/probe/vendor-customers')
      .set('x-test-role', UserRole.SUPER_ADMIN)
      .set('x-test-userid', 'usr_super_admin_01')
      .expect(201);

    // Reset to Default immediately restores Vendor WRITE
    await request(app.getHttpServer())
      .delete('/authority/users/usr_vendor_01/overrides')
      .set('x-test-role', UserRole.SUPER_ADMIN)
      .set('x-test-userid', 'usr_super_admin_01')
      .expect(200);

    await request(app.getHttpServer())
      .post('/probe/vendor-customers')
      .set('x-test-role', UserRole.VENDOR)
      .set('x-test-userid', 'usr_vendor_01')
      .expect(201);

    expect(auditLogs.map((a) => a.action)).toEqual([
      'AUTHORITY_USER_OVERRIDE_UPDATED',
      'AUTHORITY_USER_RESET_TO_DEFAULT',
    ]);
  });

  it('enforces Panel Default Rules on Finance portal and invalidates panel version in Redis', async () => {
    // Baseline allowed (populates Redis cache)
    await request(app.getHttpServer())
      .post('/probe/finance-handovers')
      .set('x-test-role', UserRole.FINANCE)
      .set('x-test-userid', 'usr_finance_01')
      .expect(201);

    // Super Admin turns OFF finance_cod_cash Write at Panel Default level
    const panelUpdateRes = await request(app.getHttpServer())
      .put('/authority/panels/FINANCE')
      .set('x-test-role', UserRole.SUPER_ADMIN)
      .set('x-test-userid', 'usr_super_admin_01')
      .send({
        updates: [{ sectionKey: 'finance_cod_cash', read: true, write: false }],
      })
      .expect(200);
    expect(Array.isArray(panelUpdateRes.body.sections)).toBe(true);
    const updatedCodRow = panelUpdateRes.body.sections.find(
      (s: { key: string }) => s.key === 'finance_cod_cash',
    );
    expect(updatedCodRow?.grant).toEqual({
      read: true,
      write: false,
      edit: false,
      delete: false,
    });

    // Finance user is immediately blocked even though their prior grant was cached
    const blocked = await request(app.getHttpServer())
      .post('/probe/finance-handovers')
      .set('x-test-role', UserRole.FINANCE)
      .set('x-test-userid', 'usr_finance_01')
      .expect(403);
    expect(blocked.body.code).toBe('AUTHORITY_WRITE_DENIED');
    assertPlainMessage(blocked.body);

    // Re-enable panel default -> immediately allowed again
    await request(app.getHttpServer())
      .put('/authority/panels/FINANCE')
      .set('x-test-role', UserRole.SUPER_ADMIN)
      .set('x-test-userid', 'usr_super_admin_01')
      .send({
        updates: [{ sectionKey: 'finance_cod_cash', read: true, write: true }],
      })
      .expect(200);

    await request(app.getHttpServer())
      .post('/probe/finance-handovers')
      .set('x-test-role', UserRole.FINANCE)
      .set('x-test-userid', 'usr_finance_01')
      .expect(201);

    expect(auditLogs.filter((l) => l.action === 'AUTHORITY_PANEL_POLICY_UPDATED')).toHaveLength(2);
  });
});
