import request from 'supertest';
import { getTodayIst } from '@milkmania/shared';
import {
  clearRateLimitKeys,
  createTestApp,
  TestContext,
} from './helpers/test-app.helper';

describe('Delivery Boys CRUD & Audit Logs RBAC (e2e)', () => {
  let ctx: TestContext;
  let adminToken = '';
  let financeToken = '';
  let deliveryToken = '';
  let consumerToken = '';
  const createdUserIds: string[] = [];
  const createdProfileIds: string[] = [];

  beforeAll(async () => {
    ctx = await createTestApp();
    await clearRateLimitKeys(ctx.redis);

    const loginMobile = async (identifier: string, password: string) => {
      const res = await request(ctx.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier, password, clientType: 'mobile' })
        .expect(200);
      return res.body.accessToken as string;
    };

    adminToken = await loginMobile(
      'admin@organichills.in',
      process.env.SEED_ADMIN_PASSWORD || 'Admin@12345',
    );
    financeToken = await loginMobile(
      'finance@organichills.in',
      process.env.SEED_FINANCE_PASSWORD || 'Finance@12345',
    );
    deliveryToken = await loginMobile(
      'ramesh@organichills.in',
      process.env.SEED_DELIVERY_PASSWORD || 'Delivery@12345',
    );
    consumerToken = await loginMobile(
      'anita@organichills.in',
      process.env.SEED_CONSUMER_PASSWORD || 'Consumer@12345',
    );
  });

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0 || createdProfileIds.length > 0) {
        const profiles =
          createdUserIds.length > 0
            ? await ctx.prisma.deliveryBoyProfile.findMany({
                where: { userId: { in: createdUserIds } },
                select: { id: true },
              })
            : [];
        const profileIds = Array.from(
          new Set([...createdProfileIds, ...profiles.map((p) => p.id)]),
        );

        await ctx.prisma.auditLog.deleteMany({
          where: {
            OR: [
              ...(createdUserIds.length > 0
                ? [{ actorUserId: { in: createdUserIds } }]
                : []),
              ...(profileIds.length > 0
                ? [{ entityId: { in: profileIds } }]
                : []),
            ],
          },
        });
        await ctx.prisma.deliveryBoyProfile.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await ctx.prisma.userSession.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await ctx.prisma.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }
      await clearRateLimitKeys(ctx.redis);
    } finally {
      await ctx.app.close();
    }
  });

  it('rejects unauthenticated requests (401) and non-SUPER_ADMIN roles (403)', async () => {
    await request(ctx.app.getHttpServer())
      .get('/api/v1/delivery-boys')
      .expect(401);

    for (const token of [financeToken, deliveryToken, consumerToken]) {
      await request(ctx.app.getHttpServer())
        .get('/api/v1/delivery-boys')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);

      await request(ctx.app.getHttpServer())
        .post('/api/v1/delivery-boys')
        .set('Authorization', `Bearer ${token}`)
        .send({
          fullName: 'Blocked Attempt',
          phone: '+919999888877',
          password: 'Password@1234',
        })
        .expect(403);
    }
  });

  it('performs full SUPER_ADMIN CRUD, pagination, session revocation & AuditLog recording', async () => {
    const suffix = Date.now().toString().slice(-6);
    const phone = `+919700${suffix}`;
    const email = `suresh.${suffix}@organichills.in`;

    // Reject mass assignment (role)
    await request(ctx.app.getHttpServer())
      .post('/api/v1/delivery-boys')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Bad Role Field',
        phone: `+919701${suffix}`,
        password: 'Password@1234',
        role: 'SUPER_ADMIN',
      })
      .expect(400);

    // Reject whitespace-only fullName and employeeCode on POST -> 400 VALIDATION_ERROR
    const blankNameCreate = await request(ctx.app.getHttpServer())
      .post('/api/v1/delivery-boys')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: '   ',
        phone: `+919702${suffix}`,
        password: 'Password@1234',
      })
      .expect(400);
    expect(blankNameCreate.body.code).toBe('VALIDATION_ERROR');

    const blankCodeCreate = await request(ctx.app.getHttpServer())
      .post('/api/v1/delivery-boys')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Valid Name',
        phone: `+919703${suffix}`,
        password: 'Password@1234',
        employeeCode: '  ',
      })
      .expect(400);
    expect(blankCodeCreate.body.code).toBe('VALIDATION_ERROR');

    for (const badPhone of ['----------', '()()()()()', '- () - () - ()']) {
      const punctPhoneCreate = await request(ctx.app.getHttpServer())
        .post('/api/v1/delivery-boys')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Punct Phone Boy',
          phone: badPhone,
          password: 'Password@1234',
        })
        .expect(400);
      expect(punctPhoneCreate.body.code).toBe('VALIDATION_ERROR');
    }

    const blankPasswordCreate = await request(ctx.app.getHttpServer())
      .post('/api/v1/delivery-boys')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Blank Pass Boy',
        phone: `+919704${suffix}`,
        password: '          ',
      })
      .expect(400);
    expect(blankPasswordCreate.body.code).toBe('VALIDATION_ERROR');

    // Create delivery boy -> 201
    const createRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/delivery-boys')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Suresh Nair',
        phone,
        email,
        password: 'Delivery@98765',
        vehicleNumber: 'MH-12-MM-2002',
      })
      .expect(201);

    const createdId = createRes.body.id as string;
    const createdUserId = createRes.body.userId as string;
    createdProfileIds.push(createdId);
    createdUserIds.push(createdUserId);

    expect(createRes.body.user.passwordHash).toBeUndefined();
    expect(createRes.body.user.role).toBe('DELIVERY_BOY');

    // Duplicate phone -> 409
    await request(ctx.app.getHttpServer())
      .post('/api/v1/delivery-boys')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Duplicate Phone',
        phone,
        password: 'Delivery@98765',
      })
      .expect(409);

    // Pagination & search & sort allowlist
    const listRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/delivery-boys')
      .query({
        page: 1,
        limit: 10,
        search: 'Suresh',
        isActive: 'true',
        sortBy: 'fullName',
        sortOrder: 'asc',
      })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(listRes.body.items.length).toBeGreaterThanOrEqual(1);
    expect(listRes.body.meta).toMatchObject({ page: 1, limit: 10 });

    // Pagination bounds & invalid sortBy
    await request(ctx.app.getHttpServer())
      .get('/api/v1/delivery-boys')
      .query({ limit: 101 })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    await request(ctx.app.getHttpServer())
      .get('/api/v1/delivery-boys')
      .query({ sortBy: 'passwordHash' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    // Single lookup + invalid entity ID + missing entity ID
    const getOne = await request(ctx.app.getHttpServer())
      .get(`/api/v1/delivery-boys/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(getOne.body.id).toBe(createdId);

    await request(ctx.app.getHttpServer())
      .get('/api/v1/delivery-boys/bad!id')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    await request(ctx.app.getHttpServer())
      .get('/api/v1/delivery-boys/db_missing_999999')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);

    // Reject whitespace-only & explicit null on non-nullable fields during PATCH -> 400
    const blankNamePatch = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/delivery-boys/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: '   ' })
      .expect(400);
    expect(blankNamePatch.body.code).toBe('VALIDATION_ERROR');

    const blankCodePatch = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/delivery-boys/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ employeeCode: '   ' })
      .expect(400);
    expect(blankCodePatch.body.code).toBe('VALIDATION_ERROR');

    for (const nullFieldPayload of [
      { fullName: null },
      { phone: null },
      { password: null },
      { employeeCode: null },
      { isActive: null },
    ]) {
      const nullRes = await request(ctx.app.getHttpServer())
        .patch(`/api/v1/delivery-boys/${createdId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(nullFieldPayload)
        .expect(400);
      expect(nullRes.body.code).toBe('VALIDATION_ERROR');
    }

    // Reject punctuation-only phone and whitespace-only password during PATCH -> 400 VALIDATION_ERROR & users.phone unchanged
    for (const badPhone of ['----------', '()()()()()', '- () - () - ()']) {
      const punctPhonePatch = await request(ctx.app.getHttpServer())
        .patch(`/api/v1/delivery-boys/${createdId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ phone: badPhone })
        .expect(400);
      expect(punctPhonePatch.body.code).toBe('VALIDATION_ERROR');
    }

    const blankPassPatch = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/delivery-boys/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ password: '          ' })
      .expect(400);
    expect(blankPassPatch.body.code).toBe('VALIDATION_ERROR');

    const userAfterBadPhone = await ctx.prisma.user.findUnique({
      where: { id: createdUserId },
      select: { phone: true },
    });
    expect(userAfterBadPhone?.phone).toBe(phone);

    // Login as new delivery boy, then deactivate via PATCH -> existing session revoked immediately
    const boyLogin = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: phone,
        password: 'Delivery@98765',
        clientType: 'mobile',
      })
      .expect(200);
    const boyToken = boyLogin.body.accessToken as string;

    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/delivery-boys/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false, vehicleNumber: 'MH-12-MM-2099' })
      .expect(200);

    await request(ctx.app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${boyToken}`)
      .expect(401);

    // Soft delete via DELETE -> excluded from list & findOne returns 404
    await request(ctx.app.getHttpServer())
      .delete(`/api/v1/delivery-boys/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(ctx.app.getHttpServer())
      .get(`/api/v1/delivery-boys/${createdId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);

    // Verify audit logs accessible to SUPER_ADMIN & FINANCE, forbidden to DELIVERY_BOY & CONSUMER
    const auditAdmin = await request(ctx.app.getHttpServer())
      .get('/api/v1/audit-logs')
      .query({ entityType: 'DeliveryBoyProfile', limit: 10, sortOrder: 'desc' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const actions = auditAdmin.body.items.map((i: { action: string }) => i.action);
    expect(actions).toContain('DELIVERY_BOY_CREATED');
    expect(actions).toContain('DELIVERY_BOY_UPDATED');
    expect(actions).toContain('DELIVERY_BOY_DEACTIVATED');
    expect(auditAdmin.body.meta).toMatchObject({ page: 1, limit: 10 });
    expect(JSON.stringify(auditAdmin.body.items)).not.toContain('Delivery@98765');
    expect(JSON.stringify(auditAdmin.body.items)).not.toContain('passwordHash');
    expect(JSON.stringify(auditAdmin.body.items)).not.toContain('Delivery@98765');
    expect(JSON.stringify(auditAdmin.body.items)).not.toContain('$argon2id$');

    await request(ctx.app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);

    // Reject impossible calendar dates in audit-logs query (strict ISO-8601)
    const invalidDateAudit = await request(ctx.app.getHttpServer())
      .get('/api/v1/audit-logs')
      .query({ fromDate: '2026-02-30' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
    expect(invalidDateAudit.body.code).toBe('VALIDATION_ERROR');

    const invalidToDateAudit = await request(ctx.app.getHttpServer())
      .get('/api/v1/audit-logs')
      .query({ toDate: '2026-04-31' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
    expect(invalidToDateAudit.body.code).toBe('VALIDATION_ERROR');

    // Same-day YYYY-MM-DD IST filter includes today's audit entries; inverted range returns 400 INVALID_DATE_RANGE
    const todayIst = getTodayIst();
    const sameDayAudit = await request(ctx.app.getHttpServer())
      .get('/api/v1/audit-logs')
      .query({ fromDate: todayIst, toDate: todayIst, entityType: 'DeliveryBoyProfile' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(sameDayAudit.body.meta.total).toBeGreaterThanOrEqual(1);

    const invertedDateAudit = await request(ctx.app.getHttpServer())
      .get('/api/v1/audit-logs')
      .query({ fromDate: '2026-12-10', toDate: '2026-12-01' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
    expect(invertedDateAudit.body.code).toBe('INVALID_DATE_RANGE');

    await request(ctx.app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .expect(403);

    await request(ctx.app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${consumerToken}`)
      .expect(403);

    // Verify AuditService redacts sensitive keys before storing
    const auditLogsBody = JSON.stringify(auditAdmin.body.items);
    expect(auditLogsBody).not.toContain('Delivery@98765');
  });
});
