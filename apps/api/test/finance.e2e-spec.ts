import { rmSync } from 'node:fs';
import sharp from 'sharp';
import request from 'supertest';
import { BANNED_UI_TERMS } from '@milkmania/shared';
import { ReceiptStorageService } from '../src/common/uploads/receipt-storage.service';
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

describe('Finance Ledger & Billing (F11 e2e)', () => {
  let ctx: TestContext;
  let adminToken = '';
  let financeToken = '';
  let deliveryToken = '';
  let consumerToken = '';
  let customerId = '';
  let storageService: ReceiptStorageService;

  const createdUserIds: string[] = [];
  const createdCustomerIds: string[] = [];
  const createdPaymentIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdSupplyIds: string[] = [];
  const createdFileKeys: string[] = [];

  beforeAll(async () => {
    ctx = await createTestApp();
    await clearRateLimitKeys(ctx.redis);
    storageService = ctx.app.get(ReceiptStorageService);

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
    const phone = `+919611${suffix}`;
    const password = 'Consumer@12345';
    const created = await request(ctx.app.getHttpServer())
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: `Finance Test Consumer ${suffix}`,
        phone,
        email: `finance_cust_${suffix}@organichills.in`,
        password,
        addressLine: '77 Ledger Lane, Pune',
      })
      .expect(201);
    customerId = created.body.id as string;
    createdCustomerIds.push(customerId);
    createdUserIds.push(created.body.userId as string);
    consumerToken = await loginMobile(phone, password);

    // Set default plan: 1x pouch_1l (7500 paise/day)
    await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/my-plan')
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({ items: [{ milkPouchId: 'pouch_1l', quantity: 1 }] })
      .expect(200);

    // Add 5-day leave range in April 2027 (30 days total): 2027-04-03 .. 2027-04-07
    await request(ctx.app.getHttpServer())
      .post('/api/v1/calendar/leaves')
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({
        startDate: '2027-04-03',
        endDate: '2027-04-07',
        reason: 'Out of town',
      })
      .expect(201);

    // Add zero-quantity override on 2027-04-10 -> 30 - 5 - 1 = 24 deliverable days
    await request(ctx.app.getHttpServer())
      .put('/api/v1/calendar/override')
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({
        date: '2027-04-10',
        items: [{ milkPouchId: 'pouch_1l', quantity: 0 }],
      })
      .expect(200);

    // Add supply record for 2027-04-01
    const supplyRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/supply')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        supplyDate: '2027-04-01',
        supplierName: `April Dairy ${suffix}`,
        volumeMl: 100000,
        costMinor: 450000,
      })
      .expect(201);
    createdSupplyIds.push(supplyRes.body.id as string);

    // Submit & approve P2P payment (50000 paise) + place add-on order (85000 paise)
    const pngBuf = await sharp({
      create: {
        width: 24,
        height: 24,
        channels: 3,
        background: { r: 14, g: 122, b: 62 },
      },
    })
      .png()
      .toBuffer();

    const p2pRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerToken}`)
      .field('amountMinor', '50000')
      .attach('screenshot', pngBuf, {
        filename: 'pay.png',
        contentType: 'image/png',
      })
      .expect(201);
    createdPaymentIds.push(p2pRes.body.id as string);
    const payDb = await ctx.prisma.p2pPaymentSubmission.findUniqueOrThrow({
      where: { id: p2pRes.body.id as string },
    });
    createdFileKeys.push(payDb.screenshotFileKey);

    await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${p2pRes.body.id}/approve`)
      .set('Authorization', `Bearer ${financeToken}`)
      .send({})
      .expect(200);

    const orderRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${consumerToken}`)
      .send({
        items: [{ addonProductId: 'addon_ghee_01', quantity: 1 }],
      })
      .expect(201);
    createdOrderIds.push(orderRes.body.id as string);
  });

  afterAll(async () => {
    try {
      for (const fileKey of createdFileKeys) {
        try {
          rmSync(storageService.resolveSafeFilePath(fileKey), { force: true });
        } catch {
          // ignore
        }
      }
      if (createdOrderIds.length > 0) {
        await ctx.prisma.auditLog.deleteMany({
          where: { entityId: { in: createdOrderIds } },
        });
        await ctx.prisma.ledgerEntry.deleteMany({
          where: { addonOrderId: { in: createdOrderIds } },
        });
        await ctx.prisma.addonOrder.deleteMany({
          where: { id: { in: createdOrderIds } },
        });
        // Restore seeded ghee stock
        await ctx.prisma.addonProduct.update({
          where: { id: 'addon_ghee_01' },
          data: { stockQty: { increment: 1 } },
        });
      }
      if (createdPaymentIds.length > 0) {
        await ctx.prisma.auditLog.deleteMany({
          where: { entityId: { in: createdPaymentIds } },
        });
        await ctx.prisma.ledgerEntry.deleteMany({
          where: { p2pPaymentId: { in: createdPaymentIds } },
        });
        await ctx.prisma.p2pPaymentSubmission.deleteMany({
          where: { id: { in: createdPaymentIds } },
        });
      }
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
        await ctx.prisma.ledgerEntry.deleteMany({
          where: { customerId: { in: createdCustomerIds } },
        });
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

  it('enforces RBAC on /finance endpoints and validates date ranges', async () => {
    await request(ctx.app.getHttpServer())
      .get('/api/v1/finance/summary')
      .expect(401);

    for (const token of [consumerToken, deliveryToken]) {
      await request(ctx.app.getHttpServer())
        .get('/api/v1/finance/summary')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      await request(ctx.app.getHttpServer())
        .get('/api/v1/finance/billing')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      await request(ctx.app.getHttpServer())
        .get('/api/v1/finance/accounts')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
      await request(ctx.app.getHttpServer())
        .get('/api/v1/finance/ledger')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    }

    const badRange = await request(ctx.app.getHttpServer())
      .get('/api/v1/finance/summary?fromDate=2027-04-10&toDate=2027-04-01')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(400);
    expect(badRange.body.code).toBe('INVALID_DATE_RANGE');
    assertPlainUserMessage(badRange.body);
  });

  it('excludes leave ranges and zero overrides from /finance/billing and computes summary, accounts, and ledger accurately', async () => {
    // April 2027 billing for our isolated customer: 30 days - 5 leave days (3rd..7th) - 1 zero override (10th) = 24 days * 7500 = 180000 paise
    const billingRes = await request(ctx.app.getHttpServer())
      .get(`/api/v1/finance/billing?year=2027&month=4&customerId=${customerId}`)
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);

    expect(billingRes.body.items).toHaveLength(1);
    const row = billingRes.body.items[0];
    expect(row.customerId).toBe(customerId);
    expect(row.leaveDaysExcluded).toBe(5);
    expect(row.activeDeliveryDays).toBe(24);
    expect(row.totalMilkLitresMl).toBe(24000);
    expect(row.milkAmountMinor).toBe(180000);
    expect(billingRes.body.totals.leaveDaysExcluded).toBe(5);
    expect(billingRes.body.totals.totalMilkAmountMinor).toBe(180000);

    // Summary for April 2027 includes supply cost 450000
    const aprilSummary = await request(ctx.app.getHttpServer())
      .get('/api/v1/finance/summary?fromDate=2027-04-01&toDate=2027-04-30')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(aprilSummary.body.supplyCostMinor).toBeGreaterThanOrEqual(450000);
    expect(aprilSummary.body.leaveDaysSkippedCount).toBeGreaterThanOrEqual(5);

    // Current month summary reflects add-on order revenue & approved P2P
    const currentSummary = await request(ctx.app.getHttpServer())
      .get('/api/v1/finance/summary')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(currentSummary.body.addonOrdersRevenueMinor).toBeGreaterThanOrEqual(85000);
    expect(currentSummary.body.p2pApprovedTotalMinor).toBeGreaterThanOrEqual(50000);

    // Accounts: balance = +50000 (P2P) - 85000 (Ghee) = -35000 (DUE)
    const accountsRes = await request(ctx.app.getHttpServer())
      .get(`/api/v1/finance/accounts?balanceFilter=DUE&search=${encodeURIComponent(row.phone)}`)
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(accountsRes.body.items).toHaveLength(1);
    const acct = accountsRes.body.items[0];
    expect(acct.balanceMinor).toBe(-35000);
    expect(acct.amountDueMinor).toBe(35000);
    expect(acct.advanceCreditMinor).toBe(0);
    expect(acct.totalCreditsMinor).toBe(50000);
    expect(acct.totalDebitsMinor).toBe(85000);

    // Ledger filterable by customerId + plain entryTypeLabel
    const ledgerRes = await request(ctx.app.getHttpServer())
      .get(`/api/v1/finance/ledger?customerId=${customerId}`)
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(ledgerRes.body.items).toHaveLength(2);
    for (const entry of ledgerRes.body.items) {
      expect(entry.entryTypeLabel).not.toContain('_');
    }

    // Consumer own ledger
    const myLedger = await request(ctx.app.getHttpServer())
      .get('/api/v1/finance/ledger/my')
      .set('Authorization', `Bearer ${consumerToken}`)
      .expect(200);
    expect(myLedger.body.balanceSummary.balanceMinor).toBe(-35000);
    expect(myLedger.body.items).toHaveLength(2);
  });
});
