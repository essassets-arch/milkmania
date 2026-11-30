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

describe('Delivery Boy Daily Route Totals & Incoming Supply Reconciliation (F9 e2e)', () => {
  let ctx: TestContext;
  let adminToken = '';
  let financeToken = '';
  let deliveryToken1 = '';
  let deliveryToken2 = '';
  let consumerToken = '';
  const createdUserIds: string[] = [];
  const createdCustomerIds: string[] = [];
  const createdDeliveryBoyIds: string[] = [];
  const createdSupplyIds: string[] = [];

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
      if (createdSupplyIds.length > 0) {
        await ctx.prisma.auditLog.deleteMany({
          where: { entityId: { in: createdSupplyIds } },
        });
        await ctx.prisma.incomingMilkSupply.deleteMany({
          where: { id: { in: createdSupplyIds } },
        });
      }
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
      if (createdDeliveryBoyIds.length > 0) {
        await ctx.prisma.auditLog.deleteMany({
          where: { entityId: { in: createdDeliveryBoyIds } },
        });
        await ctx.prisma.deliveryBoyProfile.deleteMany({
          where: { id: { in: createdDeliveryBoyIds } },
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

  it('enforces RBAC on /deliveries and /supply endpoints', async () => {
    await request(ctx.app.getHttpServer())
      .get('/api/v1/deliveries/today')
      .expect(401);
    await request(ctx.app.getHttpServer()).get('/api/v1/supply').expect(401);

    for (const token of [adminToken, financeToken, consumerToken]) {
      await request(ctx.app.getHttpServer())
        .get('/api/v1/deliveries/today')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    }

    for (const token of [deliveryToken1, consumerToken]) {
      await request(ctx.app.getHttpServer())
        .get('/api/v1/supply')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      await request(ctx.app.getHttpServer())
        .get('/api/v1/supply/reconciliation?date=2027-01-10')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    }

    // Finance can read supply + reconciliation, but cannot write supply
    await request(ctx.app.getHttpServer())
      .get('/api/v1/supply')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    await request(ctx.app.getHttpServer())
      .get('/api/v1/supply/reconciliation?date=2027-01-10')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    await request(ctx.app.getHttpServer())
      .post('/api/v1/supply')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({
        supplyDate: '2027-01-10',
        supplierName: 'Blocked Supplier',
        volumeMl: 10000,
        costMinor: 50000,
      })
      .expect(403);
  });

  it('scopes delivery routes strictly to assigned APPROVED customers, excludes leaves/zero-qty overrides, and reconciles incoming supply', async () => {
    const suffix = Date.now().toString().slice(-6);

    // 0. Dedicated isolated delivery boy so route totals are unaffected by any non-test rows on seeded boys
    const routeBoyPhone = `+919210${suffix}`;
    const routeBoyRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/delivery-boys')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: `Route Boy ${suffix}`,
        phone: routeBoyPhone,
        password: 'DeliveryPass@123',
      })
      .expect(201);
    const routeBoyId = routeBoyRes.body.id as string;
    createdDeliveryBoyIds.push(routeBoyId);
    createdUserIds.push(routeBoyRes.body.userId as string);

    await clearRateLimitKeys(ctx.redis);
    const routeBoyLogin = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: routeBoyPhone,
        password: 'DeliveryPass@123',
        clientType: 'mobile',
      })
      .expect(200);
    const routeBoyToken = routeBoyLogin.body.accessToken as string;

    // 1. Approved customer assigned to isolated routeBoyId
    const routeCustRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Isolated Route Customer',
        phone: `+919211${suffix}`,
        password: 'ConsumerPass@123',
        addressLine: '10 South Valley Road',
        latitude: 23.005,
        longitude: 72.57,
        assignedDeliveryBoyId: routeBoyId,
      })
      .expect(201);
    const routeCustId = routeCustRes.body.id as string;
    createdCustomerIds.push(routeCustId);
    createdUserIds.push(routeCustRes.body.userId as string);
    expect(routeCustRes.body.assignedDeliveryBoyId).toBe(routeBoyId);

    // 2. Pending customer submitted by Ramesh (db_boy_01) -> MUST NOT appear in route or supply demand
    const pendingRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers/submit')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .send({
        fullName: 'Pending Route Customer',
        phone: `+919212${suffix}`,
        addressLine: '11 Green Valley Lane',
      })
      .expect(201);
    const pendingId = pendingRes.body.id as string;
    createdCustomerIds.push(pendingId);
    createdUserIds.push(pendingRes.body.userId as string);

    // Login as routeCust to configure plan + override + leave in Jan 2027
    await clearRateLimitKeys(ctx.redis);
    const routeCustLogin = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: `+919211${suffix}`,
        password: 'ConsumerPass@123',
        clientType: 'mobile',
      })
      .expect(200);
    const routeCustToken = routeCustLogin.body.accessToken as string;

    // Default plan: 1x 2L pouch (2000 ml)
    await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/my-plan')
      .set('Authorization', `Bearer ${routeCustToken}`)
      .send({ items: [{ milkPouchId: 'pouch_2l', quantity: 1 }] })
      .expect(200);

    // Override on 2027-01-10: 1x 5L pouch (5000 ml)
    await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/override')
      .set('Authorization', `Bearer ${routeCustToken}`)
      .send({
        date: '2027-01-10',
        items: [{ milkPouchId: 'pouch_5l', quantity: 1 }],
      })
      .expect(200);

    // Zero-quantity override on 2027-01-11
    await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/override')
      .set('Authorization', `Bearer ${routeCustToken}`)
      .send({
        date: '2027-01-11',
        items: [{ milkPouchId: 'pouch_2l', quantity: 0 }],
      })
      .expect(200);

    // Leave range 2027-01-03..2027-01-07
    await request(ctx.app.getHttpServer())
      .post('/api/v1/calendar/leaves')
      .set('Authorization', `Bearer ${routeCustToken}`)
      .send({
        startDate: '2027-01-03',
        endDate: '2027-01-07',
        reason: 'Winter trip',
      })
      .expect(201);

    // Ramesh (db_boy_01) & Vikram (db_boy_02) must NOT see routeCust or pending customer on their routes
    const rameshRoute = await request(ctx.app.getHttpServer())
      .get('/api/v1/deliveries/route?date=2027-01-10')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .expect(200);
    const rameshCustomerIds = rameshRoute.body.deliveries.map(
      (c: { customerId: string }) => c.customerId,
    );
    expect(rameshCustomerIds).not.toContain(routeCustId);
    expect(rameshCustomerIds).not.toContain(pendingId);
    expect(rameshCustomerIds).toContain('cust_profile_01');

    const vikramRoute = await request(ctx.app.getHttpServer())
      .get('/api/v1/deliveries/route?date=2027-01-10')
      .set('Authorization', `Bearer ${deliveryToken2}`)
      .expect(200);
    expect(
      vikramRoute.body.deliveries.map(
        (c: { customerId: string }) => c.customerId,
      ),
    ).not.toContain(routeCustId);

    // Isolated routeBoy on 2027-01-10 sees override 5000 ml
    const boyJan10 = await request(ctx.app.getHttpServer())
      .get('/api/v1/deliveries/route?date=2027-01-10')
      .set('Authorization', `Bearer ${routeBoyToken}`)
      .expect(200);
    expect(boyJan10.body.totalLitresMl).toBe(5000);
    expect(boyJan10.body.deliveries).toHaveLength(1);
    expect(boyJan10.body.totalsByPouch).toEqual([
      expect.objectContaining({
        milkPouchId: 'pouch_5l',
        totalQuantity: 1,
        totalVolumeMl: 5000,
      }),
    ]);

    // Isolated routeBoy on 2027-01-05 (inside leave 3rd-7th) -> excluded from deliveries & totals!
    const boyJan5 = await request(ctx.app.getHttpServer())
      .get('/api/v1/deliveries/route?date=2027-01-05')
      .set('Authorization', `Bearer ${routeBoyToken}`)
      .expect(200);
    expect(boyJan5.body.totalLitresMl).toBe(0);
    expect(boyJan5.body.deliveries).toHaveLength(0);
    expect(boyJan5.body.skippedOnLeaveCount).toBe(1);

    // Isolated routeBoy on 2027-01-11 (zero-quantity override) -> excluded from deliveries & totals!
    const boyJan11 = await request(ctx.app.getHttpServer())
      .get('/api/v1/deliveries/route?date=2027-01-11')
      .set('Authorization', `Bearer ${routeBoyToken}`)
      .expect(200);
    expect(boyJan11.body.totalLitresMl).toBe(0);
    expect(boyJan11.body.deliveries).toHaveLength(0);

    // GET /deliveries/today happy path -> 200
    const todayRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/deliveries/today')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .expect(200);
    expect(Array.isArray(todayRes.body.deliveries)).toBe(true);
    expect(typeof todayRes.body.totalLitresMl).toBe('number');

    // Invalid date on /deliveries/route -> 400
    await request(ctx.app.getHttpServer())
      .get('/api/v1/deliveries/route?date=2027-02-30')
      .set('Authorization', `Bearer ${deliveryToken1}`)
      .expect(400);

    // Invalid date on /supply/reconciliation -> 400
    const badReconDate = await request(ctx.app.getHttpServer())
      .get('/api/v1/supply/reconciliation?date=2027-02-30')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
    assertPlainUserMessage(badReconDate.body);

    // Reversed date range on /supply -> 400 INVALID_DATE_RANGE
    const badSupplyRange = await request(ctx.app.getHttpServer())
      .get('/api/v1/supply?fromDate=2027-01-10&toDate=2027-01-05')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
    expect(badSupplyRange.body.code).toBe('INVALID_DATE_RANGE');
    assertPlainUserMessage(badSupplyRange.body);

    // Supply CRUD + Decimal fatPercent + Reconciliation
    // Reject fatPercent: 100 (DECIMAL(4,2) boundary) with 400 VALIDATION_ERROR (never 500)
    const overflowFatRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/supply')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplyDate: '2027-01-10',
        supplierName: 'Overflow Fat Dairy',
        volumeMl: 1000,
        fatPercent: 100,
        costMinor: 1000,
      })
      .expect(400);
    expect(overflowFatRes.body.code).toBe('VALIDATION_ERROR');
    assertPlainUserMessage(overflowFatRes.body);

    // Reject invalid supplyDate and volumeMl <= 0
    const badSupply = await request(ctx.app.getHttpServer())
      .post('/api/v1/supply')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplyDate: '2027-01-10',
        supplierName: 'Test Dairy',
        volumeMl: 0,
        costMinor: 1000,
      })
      .expect(400);
    assertPlainUserMessage(badSupply.body);

    // fatPercent: 99.99 (max valid DECIMAL(4,2)) succeeds 201
    const maxFatRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/supply')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplyDate: '2027-01-12',
        supplierName: `Max Fat Dairy ${suffix}`,
        volumeMl: 5000,
        fatPercent: 99.99,
        costMinor: 25000,
      })
      .expect(201);
    createdSupplyIds.push(maxFatRes.body.id as string);
    expect(maxFatRes.body.fatPercent).toBe(99.99);

    // PATCH supply with fatPercent: 100 -> 400 VALIDATION_ERROR
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/supply/${maxFatRes.body.id as string}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fatPercent: 100 })
      .expect(400);

    // Before adding supply on 2027-01-10: scheduledDemandMl = Anita (1000ml) + RouteCust (5000ml) = 6000ml
    const reconBefore = await request(ctx.app.getHttpServer())
      .get('/api/v1/supply/reconciliation?date=2027-01-10')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const baselineDemandMl = reconBefore.body.scheduledDemandMl as number;
    const baselineSupplyMl = reconBefore.body.totalSupplyVolumeMl as number;
    expect(baselineDemandMl).toBeGreaterThanOrEqual(6000);

    // Add 10000 ml supply on 2027-01-10
    const supplyRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/supply')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplyDate: '2027-01-10',
        supplierName: `Sahyadri Farm ${suffix}`,
        volumeMl: 10000,
        fatPercent: 4.55,
        costMinor: 52000,
        notes: 'Morning tanker intake',
      })
      .expect(201);
    const supplyId = supplyRes.body.id as string;
    createdSupplyIds.push(supplyId);
    expect(supplyRes.body.fatPercent).toBe(4.55);

    const reconAfter = await request(ctx.app.getHttpServer())
      .get('/api/v1/supply/reconciliation?date=2027-01-10')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(reconAfter.body.totalSupplyVolumeMl).toBe(baselineSupplyMl + 10000);
    expect(reconAfter.body.scheduledDemandMl).toBe(baselineDemandMl);
    expect(reconAfter.body.varianceMl).toBe(
      baselineSupplyMl + 10000 - baselineDemandMl,
    );

    // Reconciliation on leave date (2027-01-05) excludes routeCust (on leave -> only Anita 1000ml)
    const reconJan5 = await request(ctx.app.getHttpServer())
      .get('/api/v1/supply/reconciliation?date=2027-01-05')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(reconJan5.body.onLeaveCustomerCount).toBeGreaterThanOrEqual(1);
    expect(reconJan5.body.scheduledDemandMl).toBe(baselineDemandMl - 5000);

    // PATCH supply: reject null on non-nullable costMinor, allow null on fatPercent
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/supply/${supplyId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ costMinor: null })
      .expect(400);

    const patchRes = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/supply/${supplyId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ volumeMl: 12000, fatPercent: null })
      .expect(200);
    expect(patchRes.body.volumeMl).toBe(12000);
    expect(patchRes.body.fatPercent).toBeNull();

    // Soft-delete supply removes it from list & reconciliation
    await request(ctx.app.getHttpServer())
      .delete(`/api/v1/supply/${supplyId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(ctx.app.getHttpServer())
      .get(`/api/v1/supply/${supplyId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
  });
});
