import request from 'supertest';
import { addDaysIst, BANNED_UI_TERMS, getTodayIst } from '@milkmania/shared';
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

describe('Dynamic Milk Pouch Parameters (F7 e2e)', () => {
  let ctx: TestContext;
  let adminToken = '';
  let financeToken = '';
  let deliveryToken = '';
  let consumerToken = '';
  const createdPouchIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdCustomerIds: string[] = [];
  const createdDeliveryRecordIds: string[] = [];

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
      if (createdDeliveryRecordIds.length > 0) {
        await ctx.prisma.dailyDeliveryRecord.deleteMany({
          where: { id: { in: createdDeliveryRecordIds } },
        });
      }
      if (createdPouchIds.length > 0) {
        await ctx.prisma.auditLog.deleteMany({
          where: { entityId: { in: createdPouchIds } },
        });
        await ctx.prisma.milkPouch.deleteMany({
          where: { id: { in: createdPouchIds } },
        });
      }
      if (createdCustomerIds.length > 0) {
        await ctx.prisma.customerProfile.deleteMany({
          where: { id: { in: createdCustomerIds } },
        });
      }
      if (createdUserIds.length > 0) {
        await ctx.prisma.userSession.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await ctx.prisma.auditLog.deleteMany({
          where: { actorUserId: { in: createdUserIds } },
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

  it('enforces RBAC and role-based activeOnly visibility on /milk-pouches', async () => {
    await request(ctx.app.getHttpServer())
      .get('/api/v1/milk-pouches')
      .expect(401);

    // Seeded 1L, 2L, 5L visible to all 4 authenticated roles
    for (const token of [adminToken, financeToken, deliveryToken, consumerToken]) {
      const res = await request(ctx.app.getHttpServer())
        .get('/api/v1/milk-pouches')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      const ids = res.body.items.map((p: { id: string }) => p.id);
      expect(ids).toEqual(
        expect.arrayContaining(['pouch_1l', 'pouch_2l', 'pouch_5l']),
      );
    }

    // Finance, Delivery Boy, Consumer blocked from write endpoints
    for (const token of [financeToken, deliveryToken, consumerToken]) {
      await request(ctx.app.getHttpServer())
        .post('/api/v1/milk-pouches')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Blocked Pouch', volumeMl: 500, priceMinor: 4000 })
        .expect(403);
      await request(ctx.app.getHttpServer())
        .patch('/api/v1/milk-pouches/pouch_1l')
        .set('Authorization', `Bearer ${token}`)
        .send({ priceMinor: 8000 })
        .expect(403);
      await request(ctx.app.getHttpServer())
        .delete('/api/v1/milk-pouches/pouch_1l')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    }
  });

  it('validates DTO constraints, handles CRUD, enforces activeOnly for consumers, and preserves historical delivery snapshots', async () => {
    const suffix = Date.now().toString().slice(-6);

    // Reject invalid ID format (400) and non-existent ID (404)
    const badIdRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/milk-pouches/bad!id')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
    assertPlainUserMessage(badIdRes.body);

    await request(ctx.app.getHttpServer())
      .patch('/api/v1/milk-pouches/pouch_nonexistent_999')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ priceMinor: 8000 })
      .expect(404);

    await request(ctx.app.getHttpServer())
      .delete('/api/v1/milk-pouches/pouch_nonexistent_999')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);

    // Reject priceMinor <= 0, volumeMl <= 0, float priceMinor, explicit null on name
    const badPrice = await request(ctx.app.getHttpServer())
      .post('/api/v1/milk-pouches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `Zero Price ${suffix}`, volumeMl: 500, priceMinor: 0 })
      .expect(400);
    assertPlainUserMessage(badPrice.body);

    await request(ctx.app.getHttpServer())
      .post('/api/v1/milk-pouches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `Zero Vol ${suffix}`, volumeMl: 0, priceMinor: 4000 })
      .expect(400);

    await request(ctx.app.getHttpServer())
      .post('/api/v1/milk-pouches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `Float Price ${suffix}`, volumeMl: 500, priceMinor: 40.5 })
      .expect(400);

    // Case-insensitive duplicate of seeded "1 Litre Pouch" -> 409
    const dupRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/milk-pouches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: ' 1 litre pouch ', volumeMl: 1000, priceMinor: 7500 })
      .expect(409);
    expect(dupRes.body.code).toBe('RESOURCE_CONFLICT');
    assertPlainUserMessage(dupRes.body);

    // Create new active 500ml pouch -> immediately visible to Consumer
    const pouchName = `500ml A2 Pouch ${suffix}`;
    const createRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/milk-pouches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: pouchName,
        volumeMl: 500,
        priceMinor: 4200,
        description: 'Fresh 500 ml bottle',
        sortOrder: 4,
      })
      .expect(201);
    const pouchId = createRes.body.id as string;
    createdPouchIds.push(pouchId);
    expect(createRes.body.priceMinor).toBe(4200);
    expect(createRes.body.priceFormatted).toContain('42.00');

    const consumerList1 = await request(ctx.app.getHttpServer())
      .get('/api/v1/milk-pouches')
      .set('Authorization', `Bearer ${consumerToken}`)
      .expect(200);
    expect(
      consumerList1.body.items.some((p: { id: string }) => p.id === pouchId),
    ).toBe(true);

    // Create a historical DailyDeliveryRecord snapshot referencing this pouch
    const custRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Snapshot Customer',
        phone: `+919411${suffix}`,
        addressLine: '10 Snapshot Lane, Pune',
      })
      .expect(201);
    createdCustomerIds.push(custRes.body.id as string);
    createdUserIds.push(custRes.body.userId as string);

    const record = await ctx.prisma.dailyDeliveryRecord.create({
      data: {
        deliveryDate: new Date('2026-11-28T00:00:00.000Z'),
        customerId: custRes.body.id as string,
        deliveryBoyId: 'db_boy_01',
        milkPouchId: pouchId,
        pouchNameSnapshot: pouchName,
        volumeMlSnapshot: 500,
        quantity: 2,
        unitPriceMinor: 4200,
        totalAmountMinor: 8400,
        status: 'DELIVERED',
        isBilled: true,
      },
    });
    createdDeliveryRecordIds.push(record.id);

    // Reject explicit null on PATCH name -> 400
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/milk-pouches/${pouchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: null })
      .expect(400);

    // Update price to 4800 paise and deactivate -> Consumer no longer sees it even with activeOnly=false
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/milk-pouches/${pouchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ priceMinor: 4800, isActive: false })
      .expect(200);

    const consumerList2 = await request(ctx.app.getHttpServer())
      .get('/api/v1/milk-pouches?activeOnly=false')
      .set('Authorization', `Bearer ${consumerToken}`)
      .expect(200);
    expect(
      consumerList2.body.items.some((p: { id: string }) => p.id === pouchId),
    ).toBe(false);

    await request(ctx.app.getHttpServer())
      .get(`/api/v1/milk-pouches/${pouchId}`)
      .set('Authorization', `Bearer ${deliveryToken}`)
      .expect(404);

    // Admin & Finance still see inactive non-deleted pouch
    const adminList = await request(ctx.app.getHttpServer())
      .get('/api/v1/milk-pouches')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      adminList.body.items.some((p: { id: string }) => p.id === pouchId),
    ).toBe(true);

    // Historical DailyDeliveryRecord snapshot remains 100% intact
    const snapshotAfterEdit = await ctx.prisma.dailyDeliveryRecord.findUniqueOrThrow({
      where: { id: record.id },
    });
    expect(snapshotAfterEdit.pouchNameSnapshot).toBe(pouchName);
    expect(snapshotAfterEdit.unitPriceMinor).toBe(4200);
    expect(snapshotAfterEdit.totalAmountMinor).toBe(8400);

    // Soft-delete frees the pouch name and hides it from all GET endpoints
    await request(ctx.app.getHttpServer())
      .delete(`/api/v1/milk-pouches/${pouchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(ctx.app.getHttpServer())
      .get(`/api/v1/milk-pouches/${pouchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);

    // Re-creating a pouch with the exact same name succeeds because old row was soft-deleted
    const recreateRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/milk-pouches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: pouchName, volumeMl: 500, priceMinor: 5000 })
      .expect(201);
    createdPouchIds.push(recreateRes.body.id as string);

    // Historical record STILL intact
    const snapshotAfterDelete =
      await ctx.prisma.dailyDeliveryRecord.findUniqueOrThrow({
        where: { id: record.id },
      });
    expect(snapshotAfterDelete.unitPriceMinor).toBe(4200);
  });

  it('supports effectiveFromDate on PATCH /milk-pouches/:id and preserves historical billing snapshots in /finance/billing', async () => {
    const suffix = Date.now().toString().slice(-6);
    const custRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: `Hist Billing Consumer ${suffix}`,
        phone: `+919422${suffix}`,
        password: 'Consumer@12345',
        addressLine: '22 Price History Lane, Pune',
      })
      .expect(201);
    const custId = custRes.body.id as string;
    createdCustomerIds.push(custId);
    createdUserIds.push(custRes.body.userId as string);

    const custLogin = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: `+919422${suffix}`,
        password: 'Consumer@12345',
        clientType: 'mobile',
      })
      .expect(200);
    const custToken = custLogin.body.accessToken as string;

    const pouchRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/milk-pouches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Hist Snapshot Pouch ${suffix}`,
        volumeMl: 1000,
        priceMinor: 7000,
        effectiveFromDate: '2027-05-01',
      })
      .expect(201);
    const histPouchId = pouchRes.body.id as string;
    createdPouchIds.push(histPouchId);

    await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/override')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        date: '2027-05-01',
        items: [{ milkPouchId: histPouchId, quantity: 1 }],
      })
      .expect(200);

    await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/override')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        date: '2027-05-02',
        items: [{ milkPouchId: histPouchId, quantity: 1 }],
      })
      .expect(200);

    // Update price effective 2027-05-02 to 8000 paise
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/milk-pouches/${histPouchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ priceMinor: 8000, effectiveFromDate: '2027-05-02' })
      .expect(200);

    // Reject effectiveFromDate without priceMinor -> 400
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/milk-pouches/${histPouchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveFromDate: '2027-05-03' })
      .expect(400);

    const day1Bill = await request(ctx.app.getHttpServer())
      .get(`/api/v1/finance/billing?fromDate=2027-05-01&toDate=2027-05-01&customerId=${custId}`)
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(day1Bill.body.items[0]?.milkAmountMinor).toBe(7000);

    const day2Bill = await request(ctx.app.getHttpServer())
      .get(`/api/v1/finance/billing?fromDate=2027-05-02&toDate=2027-05-02&customerId=${custId}`)
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(day2Bill.body.items[0]?.milkAmountMinor).toBe(8000);

    const rangeBill = await request(ctx.app.getHttpServer())
      .get(`/api/v1/finance/billing?fromDate=2027-05-01&toDate=2027-05-02&customerId=${custId}`)
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(rangeBill.body.items[0]?.milkAmountMinor).toBe(15000);

    // Clean up overrides before afterAll deletes customer & pouch
    await ctx.prisma.milkCalendarOverride.deleteMany({
      where: { customerId: custId },
    });
  });

  it('keeps live priceMinor synced to today IST active price on future & backdated effectiveFromDate and rejects page=1e20', async () => {
    const suffix = Date.now().toString().slice(-6);
    const todayYmd = getTodayIst();
    const futureYmd = addDaysIst(todayYmd, 30);

    // Extreme page exponent must return 400 VALIDATION_ERROR (never 500)
    const extremePageRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/milk-pouches?page=1e20&limit=25')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
    expect(extremePageRes.body.code).toBe('VALIDATION_ERROR');
    assertPlainUserMessage(extremePageRes.body);

    const custRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: `Tier5 Price Consumer ${suffix}`,
        phone: `+919433${suffix}`,
        password: 'Consumer@12345',
        addressLine: '44 Effective Date Lane, Pune',
      })
      .expect(201);
    const custId = custRes.body.id as string;
    createdCustomerIds.push(custId);
    createdUserIds.push(custRes.body.userId as string);

    const custLogin = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: `+919433${suffix}`,
        password: 'Consumer@12345',
        clientType: 'mobile',
      })
      .expect(200);
    const custToken = custLogin.body.accessToken as string;

    const createRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/milk-pouches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Tier5 Effective Pouch ${suffix}`,
        volumeMl: 1000,
        priceMinor: 7000,
        effectiveFromDate: '2026-01-01',
      })
      .expect(201);
    const pouchId = createRes.body.id as string;
    createdPouchIds.push(pouchId);

    await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/my-plan')
      .set('Authorization', `Bearer ${custToken}`)
      .send({ items: [{ milkPouchId: pouchId, quantity: 1 }] })
      .expect(200);

    // Schedule future price change -> today's priceMinor must stay 7000 across all endpoints
    const futurePatch = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/milk-pouches/${pouchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ priceMinor: 9500, effectiveFromDate: futureYmd })
      .expect(200);
    expect(futurePatch.body.priceMinor).toBe(7000);

    const getOneFuture = await request(ctx.app.getHttpServer())
      .get(`/api/v1/milk-pouches/${pouchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(getOneFuture.body.priceMinor).toBe(7000);

    const listFuture = await request(ctx.app.getHttpServer())
      .get('/api/v1/milk-pouches?limit=100')
      .set('Authorization', `Bearer ${consumerToken}`)
      .expect(200);
    const listedFuture = (listFuture.body.items as Array<{ id: string; priceMinor: number }>).find(
      (p) => p.id === pouchId,
    );
    expect(listedFuture?.priceMinor).toBe(7000);

    const planFuture = await request(ctx.app.getHttpServer())
      .get('/api/v1/calendar/my-plan')
      .set('Authorization', `Bearer ${custToken}`)
      .expect(200);
    expect(planFuture.body.items[0]?.priceMinor).toBe(7000);

    // Update active rate from 2026-11-01 -> 7500, then backdate 2026-06-01 -> 6000
    const activePatch = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/milk-pouches/${pouchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ priceMinor: 7500, effectiveFromDate: '2026-11-01' })
      .expect(200);
    expect(activePatch.body.priceMinor).toBe(7500);

    const backdatedPatch = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/milk-pouches/${pouchId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ priceMinor: 6000, effectiveFromDate: '2026-06-01' })
      .expect(200);
    expect(backdatedPatch.body.priceMinor).toBe(7500);

    const planAfterBackdate = await request(ctx.app.getHttpServer())
      .get('/api/v1/calendar/my-plan')
      .set('Authorization', `Bearer ${custToken}`)
      .expect(200);
    expect(planAfterBackdate.body.items[0]?.priceMinor).toBe(7500);

    // Historical billing on 2026-06-15 resolves backdated 6000 while 2026-11-15 resolves 7500
    const juneBill = await request(ctx.app.getHttpServer())
      .get(`/api/v1/finance/billing?fromDate=2026-06-15&toDate=2026-06-15&customerId=${custId}`)
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(juneBill.body.items[0]?.milkAmountMinor).toBe(6000);

    const novBill = await request(ctx.app.getHttpServer())
      .get(`/api/v1/finance/billing?fromDate=2026-11-15&toDate=2026-11-15&customerId=${custId}`)
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(novBill.body.items[0]?.milkAmountMinor).toBe(7500);

    await ctx.prisma.customerMilkPlan.deleteMany({
      where: { customerId: custId },
    });
  });
});
