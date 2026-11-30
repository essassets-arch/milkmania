import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import {
  POINT_INSIDE_ALPHA,
  POINT_OUTSIDE_ALL,
  ZONE_ALPHA_POLYGON,
} from '../../src/fixtures/polygons.ts';
import { ApiClient, assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import {
  createFreshDeliveryBoy,
  loginAsRole,
  nextUniquePhone,
  nextUniqueSuffix,
  provisionTestConsumer,
  registerFreshConsumer,
} from '../../src/helpers/creds.ts';
import { buildLeaveRange3rdTo7th, nextMonthYearAndMonth, todayIst, tomorrowIst } from '../../src/helpers/dates.ts';
import { createValidPngBuffer } from '../../src/helpers/media.ts';

test.describe('Tier 3 — Cross-Feature Operations (T3-01..T3-09) @tier3', () => {
  test.beforeAll(async () => {
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });
  test('T3-01 @tier3 @f2 @f5 @f6 @api Zone polygon save -> inside registration auto-assigns, outside stays unassigned', async () => {
    const anon = new ApiClient('mobile');
    const ready = await anon.get('/health/ready', { skipAuth: true });
    expect(ready.status).toBe(200);
    expect(JSON.stringify(ready.data).toLowerCase()).toContain('ready');

    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });
    let zoneId = '';
    try {
      const zone = await admin.post<Record<string, unknown>>('/zones', {
        name: `T3Zone1 ${nextUniqueSuffix('z1')}`,
        color: '#0E7A3E',
        assignedDeliveryBoyId: drv.deliveryBoyId,
        geoJsonPolygon: ZONE_ALPHA_POLYGON,
        isActive: true,
      });
      zoneId = String(zone.data.id);

      const inside = await registerFreshConsumer(POINT_INSIDE_ALPHA);
      const outside = await registerFreshConsumer(POINT_OUTSIDE_ALL);

      expect(inside.customer.zoneId).toBe(zoneId);
      expect(inside.customer.assignedDeliveryBoyId).toBe(drv.deliveryBoyId);
      expect(outside.customer.zoneId).toBeNull();
      expect(outside.customer.assignedDeliveryBoyId).toBeNull();
    } finally {
      if (zoneId) await admin.delete(`/zones/${zoneId}`);
    }
  });

  test('T3-02 @tier3 @f5 @f6 @f9 @api Reassigning zone to Delivery Boy B routes new consumer to B and excludes A', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drvASession = await loginAsRole('DELIVERY_BOY', 'mobile');
    const drvAId = String(drvASession.user.deliveryBoyId);
    const drvB = await createFreshDeliveryBoy(admin);
    let zoneId = '';
    try {
      const zone = await admin.post<Record<string, unknown>>('/zones', {
        name: `T3Zone2 ${nextUniqueSuffix('z2')}`,
        color: '#0E7A3E',
        assignedDeliveryBoyId: drvAId,
        geoJsonPolygon: ZONE_ALPHA_POLYGON,
        isActive: true,
      });
      zoneId = String(zone.data.id);
      await admin.patch(`/zones/${zoneId}`, { assignedDeliveryBoyId: drvB.deliveryBoyId });

      const cons = await registerFreshConsumer(POINT_INSIDE_ALPHA);
      const pouches = assertPaginationEnvelope<Record<string, unknown>>(
        await cons.client.get('/milk-pouches', { query: { limit: 100 } }),
      ).items;
      await cons.client.put('/calendar/my-plan', { items: [{ milkPouchId: pouches[0]!.id, quantity: 1 }] });

      type RouteRes = { deliveries?: Array<{ customerId: string }>; stops?: Array<{ customerId: string }> };
      const routeA = await drvASession.client.get<RouteRes>('/deliveries/today');
      const routeB = await drvB.client.get<RouteRes>('/deliveries/today');
      const stopsA = routeA.data.deliveries ?? routeA.data.stops ?? [];
      const stopsB = routeB.data.deliveries ?? routeB.data.stops ?? [];

      expect(stopsA.some((s) => s.customerId === cons.customer.id)).toBe(false);
      expect(stopsB.some((s) => s.customerId === cons.customer.id)).toBe(true);
    } finally {
      if (zoneId) await admin.delete(`/zones/${zoneId}`);
    }
  });

  test('T3-03 @tier3 @f5 @f8 @f9 @api Zone + auto-assign + calendar override + 3rd-7th leave reflect accurately on route', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drvSession = await loginAsRole('DELIVERY_BOY', 'mobile');
    const drvId = String(drvSession.user.deliveryBoyId);
    let zoneId = '';
    try {
      const zone = await admin.post<Record<string, unknown>>('/zones', {
        name: `T3Zone3 ${nextUniqueSuffix('z3')}`,
        color: '#0E7A3E',
        assignedDeliveryBoyId: drvId,
        geoJsonPolygon: ZONE_ALPHA_POLYGON,
        isActive: true,
      });
      zoneId = String(zone.data.id);

      const cons = await registerFreshConsumer(POINT_INSIDE_ALPHA);
      const pouches = assertPaginationEnvelope<Record<string, unknown>>(
        await cons.client.get('/milk-pouches', { query: { limit: 100 } }),
      ).items;
      const oneLitre = pouches.find((p) => Number(p.volumeMl) === 1000) ?? pouches[0]!;
      const { year, month } = nextMonthYearAndMonth();
      const range = buildLeaveRange3rdTo7th(year, month);

      await cons.client.put('/calendar/my-plan', { items: [{ milkPouchId: oneLitre.id, quantity: 1 }] });
      await cons.client.put('/calendar/override', {
        date: range.beforeDate,
        items: [{ milkPouchId: oneLitre.id, quantity: 3 }],
      });
      await cons.client.post('/calendar/leaves', { startDate: range.startDate, endDate: range.endDate });

      type RouteStop = { customerId: string; totalLitresMl?: number; totalLitres?: number };
      const route2nd = await drvSession.client.get<{ deliveries?: RouteStop[]; stops?: RouteStop[] }>(
        '/deliveries/route',
        { query: { date: range.beforeDate } },
      );
      const stops2nd = route2nd.data.deliveries ?? route2nd.data.stops ?? [];
      const stop2nd = stops2nd.find((s) => s.customerId === cons.customer.id);
      const ml2nd =
        stop2nd?.totalLitresMl ??
        (stop2nd?.totalLitres !== undefined ? Math.round(stop2nd.totalLitres * 1000) : undefined);
      expect(ml2nd).toBe(3000);

      const route5th = await drvSession.client.get<{ deliveries?: RouteStop[]; stops?: RouteStop[] }>(
        '/deliveries/route',
        { query: { date: range.midDate } },
      );
      const stops5th = route5th.data.deliveries ?? route5th.data.stops ?? [];
      expect(stops5th.some((s) => s.customerId === cons.customer.id)).toBe(false);
    } finally {
      if (zoneId) await admin.delete(`/zones/${zoneId}`);
    }
  });

  test('T3-04 @tier3 @f6 @f9 @api Delivery Boy pending submission hidden from route until Super Admin approves', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drvSession = await loginAsRole('DELIVERY_BOY', 'mobile');
    const drvId = String(drvSession.user.deliveryBoyId);

    const sub = await drvSession.client.post<Record<string, unknown>>('/customers/submit', {
      fullName: `T3Pending ${nextUniqueSuffix('p')}`,
      phone: nextUniquePhone(),
      address: '80 Field Ave',
    });
    const custId = String(sub.data.id);

    type RouteRes = { deliveries?: Array<{ customerId: string }>; stops?: Array<{ customerId: string }> };
    const before = await drvSession.client.get<RouteRes>('/deliveries/today');
    const stopsBefore = before.data.deliveries ?? before.data.stops ?? [];
    expect(stopsBefore.some((s) => s.customerId === custId)).toBe(false);

    await admin.post(`/customers/${custId}/approve`, { assignedDeliveryBoyId: drvId });

    const custEmail = `${nextUniqueSuffix('t304')}@example.com`;
    const custPassword = 'ConsumerPass#2026';
    await admin.patch(`/customers/${custId}`, { email: custEmail, password: custPassword });
    const consClient = new ApiClient('mobile');
    const consLogin = await consClient.login(custEmail, custPassword);
    expect(consLogin.status).toBe(200);
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(
      await consClient.get('/milk-pouches', { query: { limit: 100 } }),
    ).items;
    await consClient.put('/calendar/my-plan', { items: [{ milkPouchId: pouches[0]!.id, quantity: 1 }] });

    const after = await drvSession.client.get<RouteRes>('/deliveries/today');
    const stopsAfter = after.data.deliveries ?? after.data.stops ?? [];
    expect(stopsAfter.some((s) => s.customerId === custId)).toBe(true);
  });

  test('T3-05 @tier3 @f6 @f10 @f11 @api Consumer upload -> Finance reject -> Admin override APPROVED -> ledger updates', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const cons = await registerFreshConsumer();

    const up = await cons.client.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 't3-05.png',
      mimeType: 'image/png',
      amountMinor: 110000,
    });
    const payId = String(up.data.id);

    await finance.post(`/p2p-payments/${payId}/reject`, { reason: 'Wait for clearing' });
    const midBal = await cons.client.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    expect(midBal.data.balanceSummary.balanceMinor).toBe(0);

    await admin.post(`/p2p-payments/${payId}/override`, {
      decision: 'APPROVED',
      reason: 'Bank cleared manually',
    });

    const endBal = await cons.client.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    expect(endBal.data.balanceSummary.balanceMinor).toBe(110000);

    const ledger = assertPaginationEnvelope<Record<string, unknown>>(
      await finance.get('/finance/ledger', { query: { limit: 100 } }),
    );
    expect(
      ledger.items.some((e) => e.customerId === cons.customer.id && (e.direction ?? e.type) === 'CREDIT'),
    ).toBe(true);
  });

  test('T3-06 @tier3 @f7 @f8 @f11 @api Dynamic 5L pack & price edit preserves historical Day 1 rate while applying Day 2 rate', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const cons = await provisionTestConsumer({ adminClient: admin });
    const custId = String(cons.customer.id);

    const pouch = await admin.post<Record<string, unknown>>('/milk-pouches', {
      name: `T3Pack1L ${nextUniqueSuffix('tp')}`,
      volumeMl: 1000,
      priceMinor: 7000,
    });
    const pack5L = await admin.post<Record<string, unknown>>('/milk-pouches', {
      name: `T3Pack5L ${nextUniqueSuffix('tp5')}`,
      volumeMl: 5000,
      priceMinor: 35000,
    });
    const day1 = todayIst();
    const day2 = tomorrowIst();

    await cons.client.put('/calendar/override', { date: day1, items: [{ milkPouchId: pouch.data.id, quantity: 1 }] });
    await admin.patch(`/milk-pouches/${String(pouch.data.id)}`, { priceMinor: 7800, effectiveFromDate: day2 });
    await cons.client.put('/calendar/override', { date: day2, items: [{ milkPouchId: pack5L.data.id, quantity: 1 }] });

    const billDay1 = assertPaginationEnvelope<Record<string, unknown>>(
      await finance.get('/finance/billing', { query: { fromDate: day1, toDate: day1, limit: 100 } }),
    ).items.find((b) => b.customerId === custId);
    const billDay2 = assertPaginationEnvelope<Record<string, unknown>>(
      await finance.get('/finance/billing', { query: { fromDate: day2, toDate: day2, limit: 100 } }),
    ).items.find((b) => b.customerId === custId);

    expect(billDay1?.milkAmountMinor ?? billDay1?.milkBilledMinor).toBe(7000);
    expect(billDay2?.milkAmountMinor ?? billDay2?.milkBilledMinor).toBe(35000);
  });

  test('T3-07 @tier3 @f7 @f9 @api Admin adds 5L pouch + Consumer selects it -> Delivery Boy summary & supply demand update', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin);
    const pack5L = await admin.post<Record<string, unknown>>('/milk-pouches', {
      name: `Bulk 5L ${nextUniqueSuffix('b5')}`,
      volumeMl: 5000,
      priceMinor: 34000,
    });
    const cons = await provisionTestConsumer({ adminClient: admin, assignedDeliveryBoyId: drv.deliveryBoyId });

    const targetDate = tomorrowIst();
    await cons.client.put('/calendar/override', { date: targetDate, items: [{ milkPouchId: pack5L.data.id, quantity: 1 }] });

    const route = await drv.client.get<{
      totalsByPouch?: Array<{ milkPouchId: string; totalQuantity: number }>;
      pouchSummary?: Array<{ milkPouchId: string; totalQuantity: number }>;
      totalLitresMl?: number;
      totalLitres?: number;
    }>('/deliveries/route', { query: { date: targetDate } });
    const summary = route.data.totalsByPouch ?? route.data.pouchSummary ?? [];
    expect(summary.some((b) => b.milkPouchId === pack5L.data.id && b.totalQuantity === 1)).toBe(true);
    const totalMl =
      route.data.totalLitresMl ??
      (route.data.totalLitres !== undefined ? Math.round(route.data.totalLitres * 1000) : undefined);
    expect(totalMl).toBe(5000);
  });

  test('T3-08 @tier3 @f8 @f9 @f11 @api 3rd-7th leave excludes customer from both Route and Billing; cancel restores both', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const drvSession = await loginAsRole('DELIVERY_BOY', 'mobile');
    const drvId = String(drvSession.user.deliveryBoyId);
    const cons = await provisionTestConsumer({ adminClient: admin, assignedDeliveryBoyId: drvId });
    const custId = String(cons.customer.id);

    const pouches = assertPaginationEnvelope<Record<string, unknown>>(
      await admin.get('/milk-pouches', { query: { limit: 100 } }),
    ).items;
    const p1 = pouches[0]!;
    await cons.client.put('/calendar/my-plan', { items: [{ milkPouchId: p1.id, quantity: 1 }] });

    const { year, month } = nextMonthYearAndMonth();
    const range = buildLeaveRange3rdTo7th(year, month);
    await cons.client.put('/calendar/override', { date: range.midDate, items: [{ milkPouchId: p1.id, quantity: 2 }] });
    const lv = await cons.client.post<Record<string, unknown>>('/calendar/leaves', {
      startDate: range.startDate,
      endDate: range.endDate,
    });

    type RouteRes = { deliveries?: Array<{ customerId: string }>; stops?: Array<{ customerId: string }> };
    const routeOnLeave = await drvSession.client.get<RouteRes>('/deliveries/route', {
      query: { date: range.midDate },
    });
    const stopsOnLeave = routeOnLeave.data.deliveries ?? routeOnLeave.data.stops ?? [];
    expect(stopsOnLeave.some((s) => s.customerId === custId)).toBe(false);

    const billOnLeave = assertPaginationEnvelope<Record<string, unknown>>(
      await finance.get('/finance/billing', { query: { fromDate: range.midDate, toDate: range.midDate, limit: 100 } }),
    ).items.find((b) => b.customerId === custId);
    expect(billOnLeave?.milkAmountMinor ?? billOnLeave?.milkBilledMinor).toBe(0);

    await cons.client.delete(`/calendar/leaves/${String(lv.data.id)}`);
    const routeRestored = await drvSession.client.get<RouteRes>('/deliveries/route', {
      query: { date: range.midDate },
    });
    const stopsRestored = routeRestored.data.deliveries ?? routeRestored.data.stops ?? [];
    expect(stopsRestored.some((s) => s.customerId === custId)).toBe(true);
  });

  test('T3-09 @tier3 @f8 @f9 @api Supply reconciliation dynamically reflects +4L override and leave reduction', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const consASession = await loginAsRole('CONSUMER', 'mobile');
    const consB = await provisionTestConsumer({ adminClient: admin });
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(
      await admin.get('/milk-pouches', { query: { limit: 100 } }),
    ).items;
    const p1L = pouches.find((p) => Number(p.volumeMl) === 1000) ?? pouches[0]!;
    const targetDate = '2027-03-05';

    type ReconRes = { scheduledDemandMl?: number; totalDemandLitresMl?: number; demandLitres?: number };
    const getDemandMl = (d: ReconRes) =>
      d.scheduledDemandMl ?? d.totalDemandLitresMl ?? Math.round((d.demandLitres ?? 0) * 1000);

    const baseRecon = await admin.get<ReconRes>('/supply/reconciliation', {
      query: { date: targetDate },
    });

    await consASession.client.put('/calendar/override', { date: targetDate, items: [{ milkPouchId: p1L.id, quantity: 4 }] });
    await consB.client.put('/calendar/override', { date: targetDate, items: [{ milkPouchId: p1L.id, quantity: 2 }] });

    const withBoth = await admin.get<ReconRes>('/supply/reconciliation', {
      query: { date: targetDate },
    });
    expect(getDemandMl(withBoth.data)).toBeGreaterThan(getDemandMl(baseRecon.data));

    await consB.client.post('/calendar/leaves', { startDate: '2027-03-03', endDate: '2027-03-07' });
    const afterLeave = await admin.get<ReconRes>('/supply/reconciliation', {
      query: { date: targetDate },
    });
    expect(getDemandMl(afterLeave.data)).toBeLessThan(getDemandMl(withBoth.data));
  });
});
