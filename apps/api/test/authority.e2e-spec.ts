import request from 'supertest';
import { BANNED_UI_TERMS } from '@milkmania/shared';
import {
  clearRateLimitKeys,
  createTestApp,
  TestContext,
} from './helpers/test-app.helper';

function assertPlainUserMessage(body: Record<string, unknown>) {
  const msg = String(body.userMessage ?? body.message ?? '');
  expect(msg.length).toBeGreaterThan(3);
  for (const banned of BANNED_UI_TERMS) {
    expect(msg.toLowerCase()).not.toContain(banned.toLowerCase());
  }
}

interface SectionRow {
  key: string;
  grant: { read: boolean; write: boolean; edit: boolean; delete: boolean };
}

describe('Super Admin Authority Matrix & Live Enforcement (e2e)', () => {
  let ctx: TestContext;
  let adminToken = '';
  let financeToken = '';
  let vendorToken = '';
  let deliveryToken = '';
  let consumerToken = '';

  let adminUserId = '';
  let vendorUserId = '';
  let deliveryUserId = '';

  beforeAll(async () => {
    ctx = await createTestApp();
    await clearRateLimitKeys(ctx.redis);

    const loginMobile = async (identifier: string, password: string) => {
      const res = await request(ctx.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier, password, clientType: 'mobile' })
        .expect(200);
      return {
        token: res.body.accessToken as string,
        userId: res.body.user.id as string,
      };
    };

    const admin = await loginMobile(
      'admin@organichills.in',
      process.env.SEED_ADMIN_PASSWORD || 'Admin@12345',
    );
    adminToken = admin.token;
    adminUserId = admin.userId;

    const finance = await loginMobile(
      'finance@organichills.in',
      process.env.SEED_FINANCE_PASSWORD || 'Finance@12345',
    );
    financeToken = finance.token;

    const vendor = await loginMobile(
      'vendor@organichills.in',
      process.env.SEED_VENDOR_PASSWORD || 'Vendor@12345',
    );
    vendorToken = vendor.token;
    vendorUserId = vendor.userId;

    const delivery = await loginMobile(
      'ramesh@organichills.in',
      process.env.SEED_DELIVERY_PASSWORD || 'Delivery@12345',
    );
    deliveryToken = delivery.token;
    deliveryUserId = delivery.userId;

    const consumer = await loginMobile(
      'anita@organichills.in',
      process.env.SEED_CONSUMER_PASSWORD || 'Consumer@12345',
    );
    consumerToken = consumer.token;
  });

  afterAll(async () => {
    try {
      await request(ctx.app.getHttpServer())
        .delete(`/api/v1/authority/users/${vendorUserId}/overrides`)
        .set('Authorization', `Bearer ${adminToken}`);
      await request(ctx.app.getHttpServer())
        .delete(`/api/v1/authority/users/${deliveryUserId}/overrides`)
        .set('Authorization', `Bearer ${adminToken}`);
      await request(ctx.app.getHttpServer())
        .put('/api/v1/authority/panels/FINANCE')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          updates: [
            {
              sectionKey: 'finance_cod_cash',
              read: true,
              write: true,
              edit: false,
              delete: false,
            },
          ],
        });
      await clearRateLimitKeys(ctx.redis);
    } finally {
      await ctx.app.close();
    }
  });

  it('locks /api/v1/authority/* strictly to SUPER_ADMIN', async () => {
    await request(ctx.app.getHttpServer())
      .get('/api/v1/authority/overview')
      .expect(401);

    for (const token of [financeToken, vendorToken, deliveryToken, consumerToken]) {
      const res = await request(ctx.app.getHttpServer())
        .get('/api/v1/authority/overview')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      assertPlainUserMessage(res.body);

      await request(ctx.app.getHttpServer())
        .put('/api/v1/authority/panels/FINANCE')
        .set('Authorization', `Bearer ${token}`)
        .send({
          updates: [{ sectionKey: 'finance_cod_cash', read: false }],
        })
        .expect(403);
    }
  });

  it('prevents restricting SUPER_ADMIN accounts', async () => {
    const res = await request(ctx.app.getHttpServer())
      .put(`/api/v1/authority/users/${adminUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        updates: [{ sectionKey: 'admin_customers', read: false }],
      })
      .expect(400);
    expect(res.body.code).toBe('CANNOT_RESTRICT_SUPER_ADMIN');
    assertPlainUserMessage(res.body);
  });

  it('returns overview and panel matrix for SUPER_ADMIN', async () => {
    const overviewRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/authority/overview')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(Array.isArray(overviewRes.body.panels)).toBe(true);
    expect(overviewRes.body.panels).toHaveLength(4);

    const vendorPanelRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/authority/panels/VENDOR')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(vendorPanelRes.body.panel.key).toBe('VENDOR');
    expect(vendorPanelRes.body.sections.length).toBeGreaterThanOrEqual(8);
    expect(
      vendorPanelRes.body.people.some(
        (p: { userId: string }) => p.userId === vendorUserId,
      ),
    ).toBe(true);
  });

  it('immediately enforces per-person Vendor Write toggle while keeping Read allowed, and restores on reset', async () => {
    const toggleRes = await request(ctx.app.getHttpServer())
      .put(`/api/v1/authority/users/${vendorUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        updates: [
          {
            sectionKey: 'vendor_customers',
            read: true,
            write: false,
            edit: true,
            delete: false,
          },
        ],
      })
      .expect(200);

    const custSec = (toggleRes.body.sections as SectionRow[]).find(
      (s) => s.key === 'vendor_customers',
    );
    expect(custSec?.grant).toEqual({
      read: true,
      write: false,
      edit: true,
      delete: false,
    });

    // Vendor can still READ customers
    await request(ctx.app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${vendorToken}`)
      .expect(200);

    // Vendor is immediately blocked from WRITE (POST /customers)
    const blockedRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({
        fullName: 'Authority Blocked Household',
        phone: '+919555001122',
        addressLine: '101 Blocked Lane',
      })
      .expect(403);
    expect(blockedRes.body.code).toBe('AUTHORITY_WRITE_DENIED');
    assertPlainUserMessage(blockedRes.body);

    // Reset to Default restores Write authority immediately
    const resetRes = await request(ctx.app.getHttpServer())
      .delete(`/api/v1/authority/users/${vendorUserId}/overrides`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const restoredSec = (resetRes.body.sections as SectionRow[]).find(
      (s) => s.key === 'vendor_customers',
    );
    expect(restoredSec?.grant.write).toBe(true);

    // Confirm /auth/me reflects restored Write authority
    const meRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${vendorToken}`)
      .expect(200);
    expect(meRes.body.user.effectiveAuthority.vendor_customers.write).toBe(true);
  });

  it('immediately enforces Panel Default Rules on Finance portal and invalidates cache on restore', async () => {
    await request(ctx.app.getHttpServer())
      .put('/api/v1/authority/panels/FINANCE')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        updates: [
          {
            sectionKey: 'finance_cod_cash',
            read: true,
            write: false,
            edit: false,
            delete: false,
          },
        ],
      })
      .expect(200);

    // Finance user can still read balances
    await request(ctx.app.getHttpServer())
      .get('/api/v1/cod-cash/balances')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);

    // Finance user cannot confirm a handover
    const blocked = await request(ctx.app.getHttpServer())
      .post('/api/v1/cod-cash/handovers')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({
        deliveryBoyId: 'db_boy_01',
        amountMinor: 10000,
      })
      .expect(403);
    expect(blocked.body.code).toBe('AUTHORITY_WRITE_DENIED');
    assertPlainUserMessage(blocked.body);

    const meBlocked = await request(ctx.app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(meBlocked.body.user.effectiveAuthority.finance_cod_cash.write).toBe(false);

    // Re-enable finance_cod_cash Write
    await request(ctx.app.getHttpServer())
      .put('/api/v1/authority/panels/FINANCE')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        updates: [
          {
            sectionKey: 'finance_cod_cash',
            read: true,
            write: true,
            edit: false,
            delete: false,
          },
        ],
      })
      .expect(200);

    const meRestored = await request(ctx.app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(meRestored.body.user.effectiveAuthority.finance_cod_cash.write).toBe(true);
  });

  it('enforces Read dependency rule for Delivery Partner and records immutable AuditLogs', async () => {
    const res = await request(ctx.app.getHttpServer())
      .put(`/api/v1/authority/users/${deliveryUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        updates: [
          {
            sectionKey: 'delivery_add_customer',
            read: false,
            write: true,
            edit: false,
            delete: false,
          },
        ],
      })
      .expect(200);

    const addSec = (res.body.sections as SectionRow[]).find(
      (s) => s.key === 'delivery_add_customer',
    );
    expect(addSec?.grant).toEqual({
      read: false,
      write: false,
      edit: false,
      delete: false,
    });

    const denied = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers/submit')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({
        fullName: 'Blocked Submission',
        phone: '+919555009988',
        addressLine: '44 Green Park',
      })
      .expect(403);
    expect(denied.body.code).toBe('AUTHORITY_WRITE_DENIED');
    assertPlainUserMessage(denied.body);

    const logs = await ctx.prisma.auditLog.findMany({
      where: {
        actorUserId: adminUserId,
        action: {
          in: [
            'AUTHORITY_PANEL_POLICY_UPDATED',
            'AUTHORITY_USER_OVERRIDE_UPDATED',
            'AUTHORITY_USER_RESET_TO_DEFAULT',
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    expect(logs.length).toBeGreaterThanOrEqual(3);
    expect(logs.some((l) => l.action === 'AUTHORITY_PANEL_POLICY_UPDATED')).toBe(true);
    expect(logs.some((l) => l.action === 'AUTHORITY_USER_OVERRIDE_UPDATED')).toBe(true);
    expect(logs.some((l) => l.action === 'AUTHORITY_USER_RESET_TO_DEFAULT')).toBe(true);
  });
});
