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

describe('Addons, Promo Banners & Add-on Orders (F12 e2e)', () => {
  let ctx: TestContext;
  let adminToken = '';
  let financeToken = '';
  let deliveryToken = '';
  let consumerAToken = '';
  let consumerBToken = '';
  let consumerAProfileId = '';

  const createdUserIds: string[] = [];
  const createdCustomerIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdBannerIds: string[] = [];
  const createdOrderIds: string[] = [];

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

    const createConsumer = async (tag: string, digit: string) => {
      const phone = `+9197${digit}1${suffix}`;
      const password = 'Consumer@12345';
      const res = await request(ctx.app.getHttpServer())
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: `Order Consumer ${tag} ${suffix}`,
          phone,
          email: `order_${tag}_${suffix}@organichills.in`,
          password,
          addressLine: `15 Order Street ${tag}, Pune`,
        })
        .expect(201);
      createdCustomerIds.push(res.body.id as string);
      createdUserIds.push(res.body.userId as string);
      const token = await loginMobile(phone, password);
      return { id: res.body.id as string, token };
    };

    const a = await createConsumer('A', '1');
    consumerAProfileId = a.id;
    consumerAToken = a.token;

    const b = await createConsumer('B', '2');
    consumerBToken = b.token;
  });

  afterAll(async () => {
    try {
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
      }
      if (createdBannerIds.length > 0) {
        await ctx.prisma.auditLog.deleteMany({
          where: { entityId: { in: createdBannerIds } },
        });
        await ctx.prisma.promoBanner.deleteMany({
          where: { id: { in: createdBannerIds } },
        });
      }
      if (createdProductIds.length > 0) {
        await ctx.prisma.auditLog.deleteMany({
          where: { entityId: { in: createdProductIds } },
        });
        await ctx.prisma.addonProduct.deleteMany({
          where: { id: { in: createdProductIds } },
        });
      }
      if (createdCustomerIds.length > 0) {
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

  it('enforces RBAC and CRUD on /addons and /promo-banners with active-only visibility for Consumers', async () => {
    const suffix = Date.now().toString().slice(-6);

    await request(ctx.app.getHttpServer()).get('/api/v1/addons').expect(401);
    await request(ctx.app.getHttpServer())
      .get('/api/v1/promo-banners')
      .expect(401);

    for (const token of [financeToken, deliveryToken, consumerAToken]) {
      await request(ctx.app.getHttpServer())
        .post('/api/v1/addons')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Blocked', unitLabel: '100g', priceMinor: 1000 })
        .expect(403);
      await request(ctx.app.getHttpServer())
        .post('/api/v1/promo-banners')
        .set('Authorization', `Bearer ${token}`)
        .send({ title: 'Blocked Banner' })
        .expect(403);
    }

    // Create active + inactive products
    const activeProd = await request(ctx.app.getHttpServer())
      .post('/api/v1/addons')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Bilona Butter ${suffix}`,
        unitLabel: '250g Jar',
        priceMinor: 45000,
        stockQty: 5,
        imageUrl: '/images/butter.png',
      })
      .expect(201);
    createdProductIds.push(activeProd.body.id as string);

    const inactiveProd = await request(ctx.app.getHttpServer())
      .post('/api/v1/addons')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Hidden Curd ${suffix}`,
        unitLabel: '500g Pot',
        priceMinor: 12000,
        stockQty: 10,
        isActive: false,
      })
      .expect(201);
    createdProductIds.push(inactiveProd.body.id as string);

    // Duplicate case-insensitive name -> 409
    await request(ctx.app.getHttpServer())
      .post('/api/v1/addons')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: ` bilona butter ${suffix} `,
        unitLabel: '250g',
        priceMinor: 45000,
      })
      .expect(409);

    // Consumer sees active product, cannot see inactive product
    const consumerAddons = await request(ctx.app.getHttpServer())
      .get('/api/v1/addons?activeOnly=false')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(200);
    expect(
      consumerAddons.body.items.some(
        (p: { id: string }) => p.id === activeProd.body.id,
      ),
    ).toBe(true);
    expect(
      consumerAddons.body.items.some(
        (p: { id: string }) => p.id === inactiveProd.body.id,
      ),
    ).toBe(false);

    await request(ctx.app.getHttpServer())
      .get(`/api/v1/addons/${inactiveProd.body.id}`)
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(404);

    // Promo banner pointing to active product + banner pointing to inactive product
    const bannerRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/promo-banners')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: `Fresh Butter Offer ${suffix}`,
        subtitle: 'Limited daily batch',
        targetProductId: activeProd.body.id,
      })
      .expect(201);
    createdBannerIds.push(bannerRes.body.id as string);

    const hiddenTargetBanner = await request(ctx.app.getHttpServer())
      .post('/api/v1/promo-banners')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: `Hidden Target Banner ${suffix}`,
        targetProductId: inactiveProd.body.id,
      })
      .expect(201);
    createdBannerIds.push(hiddenTargetBanner.body.id as string);

    const consumerBanners = await request(ctx.app.getHttpServer())
      .get('/api/v1/promo-banners')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(200);
    const activeBannerFound = consumerBanners.body.items.find(
      (b: { id: string }) => b.id === bannerRes.body.id,
    );
    expect(activeBannerFound?.targetProduct?.id).toBe(activeProd.body.id);

    const hiddenTargetFound = consumerBanners.body.items.find(
      (b: { id: string }) => b.id === hiddenTargetBanner.body.id,
    );
    expect(hiddenTargetFound?.targetProduct).toBeNull();
  });

  it('prevents concurrent overselling, enforces IDOR, validates state machine, and reverses stock & balance on cancellation', async () => {
    const productId = createdProductIds[0]!; // stockQty: 5, priceMinor: 45000

    // Reject duplicate addonProductId in same order
    await request(ctx.app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        items: [
          { addonProductId: productId, quantity: 1 },
          { addonProductId: productId, quantity: 1 },
        ],
      })
      .expect(400);

    // Reject inactive product
    const inactiveRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({
        items: [{ addonProductId: createdProductIds[1]!, quantity: 1 }],
      })
      .expect(400);
    expect(inactiveRes.body.code).toBe('PRODUCT_UNAVAILABLE');
    assertPlainUserMessage(inactiveRes.body);

    // 5x concurrent Promise.all orders of qty: 2 against stockQty: 5 -> exactly 2 succeed, 3 get 409 INSUFFICIENT_STOCK
    const raceResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(ctx.app.getHttpServer())
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${consumerAToken}`)
          .send({
            items: [{ addonProductId: productId, quantity: 2 }],
            deliveryNote: 'Morning gate drop',
          }),
      ),
    );
    const createdOrders = raceResults.filter((r) => r.status === 201);
    const rejectedOrders = raceResults.filter((r) => r.status === 409);
    expect(createdOrders).toHaveLength(2);
    expect(rejectedOrders).toHaveLength(3);
    assertPlainUserMessage(rejectedOrders[0]!.body);

    for (const r of createdOrders) {
      createdOrderIds.push(r.body.id as string);
    }

    const order1Id = createdOrders[0]!.body.id as string;
    const order2Id = createdOrders[1]!.body.id as string;

    const prodAfterRace = await ctx.prisma.addonProduct.findUniqueOrThrow({
      where: { id: productId },
    });
    expect(prodAfterRace.stockQty).toBe(1); // 5 - 2*2

    // Balance debited: -2 * 90000 = -180000
    const custAfterOrders = await ctx.prisma.customerProfile.findUniqueOrThrow({
      where: { id: consumerAProfileId },
    });
    expect(custAfterOrders.balanceMinor).toBe(-180000);

    // IDOR: Consumer B cannot read Order 1
    await request(ctx.app.getHttpServer())
      .get(`/api/v1/orders/${order1Id}`)
      .set('Authorization', `Bearer ${consumerBToken}`)
      .expect(404);

    // Consumer cannot update order status
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/orders/${order1Id}/status`)
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({ status: 'CONFIRMED' })
      .expect(403);

    // Valid transition chain for Order 1: PLACED -> CONFIRMED -> OUT_FOR_DELIVERY -> DELIVERED
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/orders/${order1Id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CONFIRMED' })
      .expect(200);

    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/orders/${order1Id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'OUT_FOR_DELIVERY' })
      .expect(200);

    const deliveredRes = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/orders/${order1Id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'DELIVERED' })
      .expect(200);
    expect(deliveredRes.body.statusLabel).toBe('Delivered');

    // DELIVERED -> CANCELLED rejected 409 ORDER_NOT_CANCELLABLE
    const cancelDelivered = await request(ctx.app.getHttpServer())
      .patch(`/api/v1/orders/${order1Id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CANCELLED' })
      .expect(409);
    expect(cancelDelivered.body.code).toBe('ORDER_NOT_CANCELLABLE');
    assertPlainUserMessage(cancelDelivered.body);

    // Cancel Order 2 -> restores stockQty (+2 -> 3) & credits balance (+90000 -> -90000)
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/orders/${order2Id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CANCELLED', reason: 'Customer requested cancellation' })
      .expect(200);

    const prodAfterCancel = await ctx.prisma.addonProduct.findUniqueOrThrow({
      where: { id: productId },
    });
    expect(prodAfterCancel.stockQty).toBe(3);

    const custAfterCancel = await ctx.prisma.customerProfile.findUniqueOrThrow({
      where: { id: consumerAProfileId },
    });
    expect(custAfterCancel.balanceMinor).toBe(-90000);

    // Consumer tracks orders in /orders/my
    const myOrders = await request(ctx.app.getHttpServer())
      .get('/api/v1/orders/my')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(200);
    expect(myOrders.body.items).toHaveLength(2);
  });

  it('enforces Idempotency-Key payload parity on /orders including deliveryAddress and deliveryNote', async () => {
    const productId = createdProductIds[0]!; // stockQty: 3, priceMinor: 45000
    const orderKey = `ord_idem_${Date.now()}_01`;

    const firstRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .set('Idempotency-Key', orderKey)
      .send({
        items: [{ addonProductId: productId, quantity: 1 }],
        deliveryAddress: '22 Hilltop Road, Pune',
        deliveryNote: 'Leave at gate',
      })
      .expect(201);
    createdOrderIds.push(firstRes.body.id as string);

    // Exact replay (with surrounding whitespace) returns same order without double debit
    const sameReplay = await request(ctx.app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .set('Idempotency-Key', orderKey)
      .send({
        items: [{ addonProductId: productId, quantity: 1 }],
        deliveryAddress: ' 22 Hilltop Road, Pune ',
        deliveryNote: ' Leave at gate ',
      })
      .expect(201);
    expect(sameReplay.body.id).toBe(firstRes.body.id);

    // Conflicting deliveryNote -> 409 DUPLICATE_REQUEST_CONFLICT
    const diffNoteRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .set('Idempotency-Key', orderKey)
      .send({
        items: [{ addonProductId: productId, quantity: 1 }],
        deliveryAddress: '22 Hilltop Road, Pune',
        deliveryNote: 'Ring bell twice',
      })
      .expect(409);
    expect(diffNoteRes.body.code).toBe('DUPLICATE_REQUEST_CONFLICT');
    assertPlainUserMessage(diffNoteRes.body);

    // Omitted deliveryNote (null vs 'Leave at gate') -> 409 DUPLICATE_REQUEST_CONFLICT
    const missingNoteRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .set('Idempotency-Key', orderKey)
      .send({
        items: [{ addonProductId: productId, quantity: 1 }],
        deliveryAddress: '22 Hilltop Road, Pune',
      })
      .expect(409);
    expect(missingNoteRes.body.code).toBe('DUPLICATE_REQUEST_CONFLICT');

    // Conflicting deliveryAddress -> 409 DUPLICATE_REQUEST_CONFLICT
    const diffAddressRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .set('Idempotency-Key', orderKey)
      .send({
        items: [{ addonProductId: productId, quantity: 1 }],
        deliveryAddress: '99 Another Street, Pune',
        deliveryNote: 'Leave at gate',
      })
      .expect(409);
    expect(diffAddressRes.body.code).toBe('DUPLICATE_REQUEST_CONFLICT');
    assertPlainUserMessage(diffAddressRes.body);

    // Stock and balance were modified only once
    const prodAfter = await ctx.prisma.addonProduct.findUniqueOrThrow({
      where: { id: productId },
    });
    expect(prodAfter.stockQty).toBe(2);

    const custAfter = await ctx.prisma.customerProfile.findUniqueOrThrow({
      where: { id: consumerAProfileId },
    });
    expect(custAfter.balanceMinor).toBe(-135000);
  });
});
