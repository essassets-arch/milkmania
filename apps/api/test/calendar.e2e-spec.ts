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

describe('Consumer Calendar Overrides & Multi-Day Leave Ranges (F8 e2e)', () => {
  let ctx: TestContext;
  let adminToken = '';
  let financeToken = '';
  let deliveryToken = '';
  let consumerAToken = '';
  let consumerAId = '';
  let consumerBToken = '';
  let consumerBId = '';
  const createdUserIds: string[] = [];
  const createdCustomerIds: string[] = [];
  const createdPouchIds: string[] = [];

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

    const suffix = Date.now().toString().slice(-6);
    // Create two isolated consumers so seeded cust_profile_01 stays untouched
    const custARes = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Calendar Consumer A',
        phone: `+919311${suffix}`,
        password: 'ConsumerPass@123',
        addressLine: '11 Calendar Street, Pune',
      })
      .expect(201);
    consumerAId = custARes.body.id as string;
    createdCustomerIds.push(consumerAId);
    createdUserIds.push(custARes.body.userId as string);

    const custBRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Calendar Consumer B',
        phone: `+919312${suffix}`,
        password: 'ConsumerPass@123',
        addressLine: '12 Calendar Street, Pune',
      })
      .expect(201);
    consumerBId = custBRes.body.id as string;
    createdCustomerIds.push(consumerBId);
    createdUserIds.push(custBRes.body.userId as string);

    await clearRateLimitKeys(ctx.redis);
    consumerAToken = await loginMobile(`+919311${suffix}`, 'ConsumerPass@123');
    consumerBToken = await loginMobile(`+919312${suffix}`, 'ConsumerPass@123');
  });

  afterAll(async () => {
    try {
      if (createdCustomerIds.length > 0) {
        await ctx.prisma.customerLeaveRange.deleteMany({
          where: { customerId: { in: createdCustomerIds } },
        });
        await ctx.prisma.milkCalendarOverride.deleteMany({
          where: { customerId: { in: createdCustomerIds } },
        });
        await ctx.prisma.customerMilkPlan.deleteMany({
          where: { customerId: { in: createdCustomerIds } },
        });
        await ctx.prisma.auditLog.deleteMany({
          where: { entityId: { in: createdCustomerIds } },
        });
        await ctx.prisma.customerProfile.deleteMany({
          where: { id: { in: createdCustomerIds } },
        });
      }
      if (createdPouchIds.length > 0) {
        await ctx.prisma.milkPouch.deleteMany({
          where: { id: { in: createdPouchIds } },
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

  it('enforces RBAC on /calendar and /customers/:id/calendar', async () => {
    await request(ctx.app.getHttpServer())
      .get('/api/v1/calendar/my-plan')
      .expect(401);

    for (const token of [adminToken, financeToken, deliveryToken]) {
      await request(ctx.app.getHttpServer())
        .get('/api/v1/calendar/my-plan')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    }

    await request(ctx.app.getHttpServer())
      .get(`/api/v1/customers/${consumerAId}/calendar?year=2026&month=12`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    await request(ctx.app.getHttpServer())
      .get(`/api/v1/customers/${consumerAId}/calendar?year=2026&month=12`)
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    await request(ctx.app.getHttpServer())
      .get(`/api/v1/customers/${consumerAId}/calendar?year=2026&month=12`)
      .set('Authorization', `Bearer ${deliveryToken}`)
      .expect(403);
    await request(ctx.app.getHttpServer())
      .get(`/api/v1/customers/${consumerAId}/calendar?year=2026&month=12`)
      .set('Authorization', `Bearer ${consumerBToken}`)
      .expect(403);
  });

  it('manages default plan, overrides (including 0-qty), multi-day leave ranges (3rd-7th), IDOR isolation, and validation errors', async () => {
    // Reject inactive pouch in my-plan
    const inactiveRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/milk-pouches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Inactive Pouch ${Date.now()}`,
        volumeMl: 250,
        priceMinor: 2500,
        isActive: false,
      })
      .expect(201);
    const inactiveId = inactiveRes.body.id as string;
    createdPouchIds.push(inactiveId);

    const badPouchRes = await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/my-plan')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({ items: [{ milkPouchId: inactiveId, quantity: 1 }] })
      .expect(400);
    expect(badPouchRes.body.code).toBe('POUCH_INACTIVE');
    assertPlainUserMessage(badPouchRes.body);

    // Reject duplicate pouch IDs in my-plan
    await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/my-plan')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        items: [
          { milkPouchId: 'pouch_1l', quantity: 1 },
          { milkPouchId: 'pouch_1l', quantity: 2 },
        ],
      })
      .expect(400);

    // Set Consumer A's default plan: 1x 1L pouch (1000ml, 7500 paise/day)
    const planRes = await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/my-plan')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({ items: [{ milkPouchId: 'pouch_1l', quantity: 1 }] })
      .expect(200);
    expect(planRes.body.totalLitresMl).toBe(1000);

    // Reject impossible date in override (2026-02-30) -> 400
    await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/override')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        date: '2026-02-30',
        items: [{ milkPouchId: 'pouch_2l', quantity: 1 }],
      })
      .expect(400);

    // Override Dec 2 -> 2x 2L (4000 ml, 29000 paise)
    const ov2Res = await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/override')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        date: '2026-12-02',
        items: [{ milkPouchId: 'pouch_2l', quantity: 2 }],
      })
      .expect(200);
    expect(ov2Res.body.source).toBe('OVERRIDE');
    expect(ov2Res.body.totalLitresMl).toBe(4000);

    // Override Dec 10 -> quantity 0 suppresses default plan without falling back
    const ov10Res = await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/override')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        date: '2026-12-10',
        items: [{ milkPouchId: 'pouch_1l', quantity: 0 }],
      })
      .expect(200);
    expect(ov10Res.body.source).toBe('OVERRIDE');
    expect(ov10Res.body.isDeliverable).toBe(false);
    expect(ov10Res.body.totalLitresMl).toBe(0);

    // Reject invalid leave range (endDate < startDate) -> 400
    const badLeave = await request(ctx.app.getHttpServer())
      .post('/api/v1/calendar/leaves')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        startDate: '2026-12-07',
        endDate: '2026-12-03',
        reason: 'Reversed dates',
      })
      .expect(400);
    assertPlainUserMessage(badLeave.body);

    // Create leave range 2026-12-03 to 2026-12-07
    const leaveRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/calendar/leaves')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        startDate: '2026-12-03',
        endDate: '2026-12-07',
        reason: 'Out of town vacation',
      })
      .expect(201);
    const leaveId = leaveRes.body.id as string;

    // Reject overlapping active leave ranges -> 409 OVERLAPPING_LEAVE
    const overlapMid = await request(ctx.app.getHttpServer())
      .post('/api/v1/calendar/leaves')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        startDate: '2026-12-05',
        endDate: '2026-12-09',
        reason: 'Overlapping mid-range',
      })
      .expect(409);
    expect(overlapMid.body.code).toBe('OVERLAPPING_LEAVE');
    assertPlainUserMessage(overlapMid.body);

    const overlapEdge = await request(ctx.app.getHttpServer())
      .post('/api/v1/calendar/leaves')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        startDate: '2026-12-07',
        endDate: '2026-12-09',
        reason: 'Boundary touch overlap',
      })
      .expect(409);
    expect(overlapEdge.body.code).toBe('OVERLAPPING_LEAVE');

    // Non-overlapping adjacent leave (2026-12-08 to 2026-12-09) succeeds -> 201 (and cancel right after)
    const nonOverlapRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/calendar/leaves')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        startDate: '2026-12-08',
        endDate: '2026-12-09',
        reason: 'Adjacent non-overlapping',
      })
      .expect(201);
    await request(ctx.app.getHttpServer())
      .delete(`/api/v1/calendar/leaves/${nonOverlapRes.body.id as string}`)
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(200);

    // Also add an override on Dec 5 (inside leave) -> leave must still suppress it!
    await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/override')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        date: '2026-12-05',
        items: [{ milkPouchId: 'pouch_5l', quantity: 1 }],
      })
      .expect(200);

    // Check December 2026 calendar for Consumer A
    const monthRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/calendar/month?year=2026&month=12')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(200);
    expect(monthRes.body.days).toHaveLength(31);

    const byDate = new Map<
      string,
      {
        source: string;
        onLeave: boolean;
        isDeliverable: boolean;
        totalLitresMl: number;
      }
    >(monthRes.body.days.map((d: { date: string }) => [d.date, d] as const));

    expect(byDate.get('2026-12-01')?.source).toBe('DEFAULT_PLAN');
    expect(byDate.get('2026-12-01')?.totalLitresMl).toBe(1000);
    expect(byDate.get('2026-12-02')?.source).toBe('OVERRIDE');
    expect(byDate.get('2026-12-02')?.totalLitresMl).toBe(4000);

    for (const d of [
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
    ]) {
      expect(byDate.get(d)?.onLeave).toBe(true);
      expect(byDate.get(d)?.isDeliverable).toBe(false);
      expect(byDate.get(d)?.totalLitresMl).toBe(0);
    }

    expect(byDate.get('2026-12-08')?.source).toBe('DEFAULT_PLAN');
    expect(byDate.get('2026-12-08')?.totalLitresMl).toBe(1000);
    expect(byDate.get('2026-12-10')?.source).toBe('OVERRIDE');
    expect(byDate.get('2026-12-10')?.totalLitresMl).toBe(0);

    // Finance sees exact same month calendar via /customers/:id/calendar
    const finCal = await request(ctx.app.getHttpServer())
      .get(`/api/v1/customers/${consumerAId}/calendar?year=2026&month=12`)
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(finCal.body.summary.leaveDaysCount).toBe(5);

    // GET /calendar/leaves lists active leave and excludes cancelled leaves later
    const leavesBefore = await request(ctx.app.getHttpServer())
      .get('/api/v1/calendar/leaves')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(200);
    expect(leavesBefore.body.items).toHaveLength(1);
    expect(leavesBefore.body.items[0].id).toBe(leaveId);

    // IDOR check: Consumer B CANNOT cancel Consumer A's leave range
    await request(ctx.app.getHttpServer())
      .delete(`/api/v1/calendar/leaves/${leaveId}`)
      .set('Authorization', `Bearer ${consumerBToken}`)
      .expect(404);

    // Consumer A cancels leave -> Dec 5 now reflects its override
    await request(ctx.app.getHttpServer())
      .delete(`/api/v1/calendar/leaves/${leaveId}`)
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(200);

    const leavesAfter = await request(ctx.app.getHttpServer())
      .get('/api/v1/calendar/leaves')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(200);
    expect(leavesAfter.body.items).toHaveLength(0);

    // Re-applying leave over previously cancelled dates succeeds (201), then cancel to keep Dec 5 clean
    const reapplyRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/calendar/leaves')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        startDate: '2026-12-03',
        endDate: '2026-12-07',
        reason: 'Re-booked after cancel',
      })
      .expect(201);
    await request(ctx.app.getHttpServer())
      .delete(`/api/v1/calendar/leaves/${reapplyRes.body.id as string}`)
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(200);

    const monthAfterCancel = await request(ctx.app.getHttpServer())
      .get('/api/v1/calendar/month?year=2026&month=12')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(200);
    const dec5 = monthAfterCancel.body.days.find(
      (d: { date: string }) => d.date === '2026-12-05',
    );
    expect(dec5.onLeave).toBe(false);
    expect(dec5.totalLitresMl).toBe(5000);

    // Clearing override with items: [] reverts Dec 2 back to DEFAULT_PLAN (1000 ml)
    const clearedDec2 = await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/override')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({ date: '2026-12-02', items: [] })
      .expect(200);
    expect(clearedDec2.body.source).toBe('DEFAULT_PLAN');
    expect(clearedDec2.body.totalLitresMl).toBe(1000);

    // Deactivating an APPROVED customer via PATCH /customers/:id { isActive: false }
    // causes GET /customers/:id/calendar to return isDeliverable: false and 0 ml across all days
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/customers/${consumerAId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false })
      .expect(200);

    const deactivatedCal = await request(ctx.app.getHttpServer())
      .get(`/api/v1/customers/${consumerAId}/calendar?year=2026&month=12`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(deactivatedCal.body.summary.totalLitresMl).toBe(0);
    expect(deactivatedCal.body.summary.activeDeliveryDays).toBe(0);
    for (const day of deactivatedCal.body.days as Array<{
      isDeliverable: boolean;
      totalLitresMl: number;
      source: string;
    }>) {
      expect(day.isDeliverable).toBe(false);
      expect(day.totalLitresMl).toBe(0);
      expect(day.source).toBe('NOT_APPROVED');
    }

    // Re-enabling Consumer A restores active calendar quantities
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/customers/${consumerAId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: true })
      .expect(200);

    const reactivatedCal = await request(ctx.app.getHttpServer())
      .get(`/api/v1/customers/${consumerAId}/calendar?year=2026&month=12`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(reactivatedCal.body.summary.totalLitresMl).toBeGreaterThan(0);
    expect(reactivatedCal.body.summary.activeDeliveryDays).toBeGreaterThan(0);

    // Pending (unapproved) consumer calendar & mutation protection (403 CUSTOMER_NOT_APPROVED)
    await ctx.prisma.customerProfile.update({
      where: { id: consumerBId },
      data: { approvalStatus: 'PENDING_APPROVAL' },
    });

    const pendingAdminCal = await request(ctx.app.getHttpServer())
      .get(`/api/v1/customers/${consumerBId}/calendar?year=2026&month=12`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(pendingAdminCal.body.approvalStatus).toBe('PENDING_APPROVAL');
    expect(pendingAdminCal.body.summary.totalLitresMl).toBe(0);
    expect(pendingAdminCal.body.summary.activeDeliveryDays).toBe(0);

    const pendingPlanErr = await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/my-plan')
      .set('Authorization', `Bearer ${consumerBToken}`)
      .send({ items: [{ milkPouchId: 'pouch_1l', quantity: 1 }] })
      .expect(403);
    expect(pendingPlanErr.body.code).toBe('CUSTOMER_NOT_APPROVED');
    assertPlainUserMessage(pendingPlanErr.body);

    const pendingOverrideErr = await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/override')
      .set('Authorization', `Bearer ${consumerBToken}`)
      .send({
        date: '2026-12-12',
        items: [{ milkPouchId: 'pouch_1l', quantity: 1 }],
      })
      .expect(403);
    expect(pendingOverrideErr.body.code).toBe('CUSTOMER_NOT_APPROVED');

    const pendingLeaveErr = await request(ctx.app.getHttpServer())
      .post('/api/v1/calendar/leaves')
      .set('Authorization', `Bearer ${consumerBToken}`)
      .send({ startDate: '2026-12-15', endDate: '2026-12-16' })
      .expect(403);
    expect(pendingLeaveErr.body.code).toBe('CUSTOMER_NOT_APPROVED');
  });
});
