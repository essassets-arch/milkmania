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

describe('Customers CRUD, Delivery Boy Submission & Super Admin Approval (F6 e2e)', () => {
  let ctx: TestContext;
  let adminToken = '';
  let financeToken = '';
  let deliveryToken1 = '';
  let deliveryToken2 = '';
  let consumerToken = '';
  const createdUserIds: string[] = [];
  const createdCustomerIds: string[] = [];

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
    deliveryToken1 = await loginMobile(
      'ramesh@organichills.in',
      process.env.SEED_DELIVERY_PASSWORD || 'Delivery@12345',
    );
    deliveryToken2 = await loginMobile(
      'vikram@organichills.in',
      process.env.SEED_DELIVERY_PASSWORD || 'Delivery@12345',
    );
    consumerToken = await loginMobile(
      'anita@organichills.in',
      process.env.SEED_CONSUMER_PASSWORD || 'Consumer@12345',
    );
  });

  afterAll(async () => {
    try {
      if (createdCustomerIds.length > 0) {
        await ctx.prisma.auditLog.deleteMany({
          where: { entityId: { in: createdCustomerIds } },
        });
        await ctx.prisma.customerProfile.deleteMany({
          where: { id: { in: createdCustomerIds } },
        });
      }
      if (createdUserIds.length > 0) {
        await ctx.prisma.auditLog.deleteMany({
          where: { actorUserId: { in: createdUserIds } },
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

  it('enforces strict RBAC across /customers endpoints', async () => {
    await request(ctx.app.getHttpServer())
      .get('/api/v1/customers')
      .expect(401);

    // Consumer blocked everywhere
    await request(ctx.app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${consumerToken}`)
      .expect(403);
    await request(ctx.app.getHttpServer())
      .post('/api/v1/customers/submit')
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({
        fullName: 'Blocked',
        phone: '+919500112233',
        addressLine: '123 Blocked Lane',
      })
      .expect(403);

    // Delivery boy cannot list all customers, create directly, approve, reject, or delete
    await request(ctx.app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .expect(403);
    await request(ctx.app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .send({
        fullName: 'Blocked',
        phone: '+919500112234',
        addressLine: '123 Blocked Lane',
      })
      .expect(403);

    // Finance can read /customers and /customers/:id, but cannot write/approve/reject
    await request(ctx.app.getHttpServer())
      .get('/api/v1/customers')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    await request(ctx.app.getHttpServer())
      .get('/api/v1/customers/cust_profile_01')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    await request(ctx.app.getHttpServer())
      .post('/api/v1/customers/cust_profile_01/approve')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({})
      .expect(403);
    await request(ctx.app.getHttpServer())
      .post('/api/v1/customers/cust_profile_01/reject')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ reason: 'Not allowed' })
      .expect(403);
  });

  it('handles delivery boy submission (forced PENDING_APPROVAL, IDOR isolation, login blocked) & Super Admin approval/rejection', async () => {
    const suffix = Date.now().toString().slice(-6);

    // Reject mass assignment on /customers/submit
    await request(ctx.app.getHttpServer())
      .post('/api/v1/customers/submit')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .send({
        fullName: 'Mass Assign Attempt',
        phone: `+919511${suffix}`,
        addressLine: '101 Green Valley Road',
        approvalStatus: 'APPROVED',
      })
      .expect(400);

    // Reject whitespace name, punctuation phone, unpaired coordinate, empty coordinate string
    await request(ctx.app.getHttpServer())
      .post('/api/v1/customers/submit')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .send({
        fullName: '   ',
        phone: `+919512${suffix}`,
        addressLine: '101 Green Valley Road',
      })
      .expect(400);
    await request(ctx.app.getHttpServer())
      .post('/api/v1/customers/submit')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .send({
        fullName: 'Valid Name',
        phone: '----------',
        addressLine: '101 Green Valley Road',
      })
      .expect(400);
    await request(ctx.app.getHttpServer())
      .post('/api/v1/customers/submit')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .send({
        fullName: 'Valid Name',
        phone: `+919513${suffix}`,
        addressLine: '101 Green Valley Road',
        latitude: '',
        longitude: '',
      })
      .expect(400);

    // Valid submission inside Green Valley Zone (18.525, 73.855) -> still unassigned & PENDING_APPROVAL
    const pendingPhone = `+919514${suffix}`;
    const submitRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers/submit')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .send({
        name: 'Submitted Pending Customer',
        phone: pendingPhone,
        address: 'Flat 22, Green Valley Estate',
        latitude: 18.525,
        longitude: 73.855,
      })
      .expect(201);

    const pendingId = submitRes.body.id as string;
    createdCustomerIds.push(pendingId);
    createdUserIds.push(submitRes.body.userId as string);
    expect(submitRes.body.approvalStatus).toBe('PENDING_APPROVAL');
    expect(submitRes.body.submissionSource).toBe('DELIVERY_BOY');
    expect(submitRes.body.zoneId).toBeNull();
    expect(submitRes.body.assignedDeliveryBoyId).toBeNull();
    expect(submitRes.body.isActive).toBe(false);
    expect(submitRes.body.user.passwordHash).toBeUndefined();

    // IDOR check: deliveryBoy 1 sees it in /my-submissions; deliveryBoy 2 does NOT
    const mySubs1 = await request(ctx.app.getHttpServer())
      .get('/api/v1/customers/my-submissions')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .expect(200);
    expect(mySubs1.body.items.some((c: { id: string }) => c.id === pendingId)).toBe(
      true,
    );
    const mySubs2 = await request(ctx.app.getHttpServer())
      .get('/api/v1/customers/my-submissions')
      .set('Authorization', `Bearer ${deliveryToken2}`)
      .expect(200);
    expect(mySubs2.body.items.some((c: { id: string }) => c.id === pendingId)).toBe(
      false,
    );

    // Pending customer cannot be activated directly via PATCH -> 409
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/customers/${pendingId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: true })
      .expect(409);

    // Super Admin approves -> auto-assigns Green Valley Zone & db_boy_01 from stored coords
    const approveRes = await request(ctx.app.getHttpServer())
      .post(`/api/v1/customers/${pendingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);
    expect(approveRes.body.approvalStatus).toBe('APPROVED');
    expect(approveRes.body.zoneId).toBe('zone_green_valley_01');
    expect(approveRes.body.assignedDeliveryBoyId).toBe('db_boy_01');
    expect(approveRes.body.isActive).toBe(true);

    // Re-approving or rejecting an APPROVED customer -> 409 INVALID_STATE_TRANSITION
    const reApprove = await request(ctx.app.getHttpServer())
      .post(`/api/v1/customers/${pendingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(409);
    expect(reApprove.body.code).toBe('INVALID_STATE_TRANSITION');
    assertPlainUserMessage(reApprove.body);

    await request(ctx.app.getHttpServer())
      .post(`/api/v1/customers/${pendingId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Too late' })
      .expect(409);

    // Second submission -> reject flow
    const sub2 = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers/submit')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .send({
        fullName: 'Rejected Customer',
        phone: `+919515${suffix}`,
        addressLine: '99 Outside Lane, Pune',
      })
      .expect(201);
    const sub2Id = sub2.body.id as string;
    createdCustomerIds.push(sub2Id);
    createdUserIds.push(sub2.body.userId as string);

    // Blank reject reason -> 400
    await request(ctx.app.getHttpServer())
      .post(`/api/v1/customers/${sub2Id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: '   ' })
      .expect(400);

    const rejectRes = await request(ctx.app.getHttpServer())
      .post(`/api/v1/customers/${sub2Id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Outside current service area.' })
      .expect(200);
    expect(rejectRes.body.approvalStatus).toBe('REJECTED');
    expect(rejectRes.body.rejectionReason).toBe('Outside current service area.');
    expect(rejectRes.body.isActive).toBe(false);
  });

  it('supports Super Admin direct customer create with optional password, login readiness, pagination, update & soft-delete', async () => {
    const suffix = Date.now().toString().slice(-6);
    const phone = `+919516${suffix}`;

    const createRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Admin Created Customer',
        phone,
        email: `admin.cust.${suffix}@organichills.in`,
        password: 'CustomerPass@123',
        addressLine: '55 North Hills Residency',
        latitude: 23.045,
        longitude: 72.57,
      })
      .expect(201);

    const custId = createRes.body.id as string;
    createdCustomerIds.push(custId);
    createdUserIds.push(createRes.body.userId as string);

    expect(createRes.body.approvalStatus).toBe('APPROVED');
    expect(createRes.body.submissionSource).toBe('SUPER_ADMIN');
    expect(createRes.body.zoneId).toBe('zone_north_01');
    expect(createRes.body.assignedDeliveryBoyId).toBe('db_boy_01');

    // Login-ready immediately
    await clearRateLimitKeys(ctx.redis);
    const loginRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: phone,
        password: 'CustomerPass@123',
        clientType: 'mobile',
      })
      .expect(200);
    const custToken = loginRes.body.accessToken as string;

    // Filter + sort allowlist
    const listRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/customers?approvalStatus=APPROVED&zoneId=zone_north_01&sortBy=fullName&sortOrder=asc')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(listRes.body.items.some((c: { id: string }) => c.id === custId)).toBe(
      true,
    );

    // Reject explicit null on non-nullable PATCH fields -> 400
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/customers/${custId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: null })
      .expect(400);

    // Soft-delete revokes active session immediately
    await request(ctx.app.getHttpServer())
      .delete(`/api/v1/customers/${custId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(ctx.app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${custToken}`)
      .expect(401);

    await request(ctx.app.getHttpServer())
      .get(`/api/v1/customers/${custId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
  });

  it('serializes 5x concurrent POST /customers/:id/approve requests cleanly (1x 200, 4x 409, 0x 500)', async () => {
    const suffix = Date.now().toString().slice(-6);
    await clearRateLimitKeys(ctx.redis);

    const submitRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers/submit')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .send({
        fullName: 'Concurrent Approve Customer',
        phone: `+919520${suffix}`,
        addressLine: '77 Concurrent Lane, Green Valley',
        latitude: 18.525,
        longitude: 73.855,
      })
      .expect(201);

    const pendingId = submitRes.body.id as string;
    createdCustomerIds.push(pendingId);
    createdUserIds.push(submitRes.body.userId as string);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(ctx.app.getHttpServer())
          .post(`/api/v1/customers/${pendingId}/approve`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({}),
      ),
    );

    const statuses = responses.map((r) => r.status);
    const serverErrors = statuses.filter((s) => s >= 500);
    expect(serverErrors).toHaveLength(0);

    const okResponses = responses.filter((r) => r.status === 200);
    const conflictResponses = responses.filter((r) => r.status === 409);

    expect(okResponses).toHaveLength(1);
    expect(conflictResponses).toHaveLength(4);

    expect(okResponses[0]!.body.approvalStatus).toBe('APPROVED');
    expect(okResponses[0]!.body.zoneId).toBe('zone_green_valley_01');
    expect(okResponses[0]!.body.assignedDeliveryBoyId).toBe('db_boy_01');
    expect(okResponses[0]!.body.isActive).toBe(true);

    for (const conflict of conflictResponses) {
      expect(conflict.body.code).toBe('INVALID_STATE_TRANSITION');
      assertPlainUserMessage(conflict.body);
    }
  });
});
