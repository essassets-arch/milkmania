import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import {
  createFreshDeliveryBoy,
  loginAsRole,
  nextUniquePhone,
  nextUniqueSuffix,
  provisionTestConsumer,
  registerFreshConsumer,
} from '../../src/helpers/creds.ts';
import { buildLeaveRange3rdTo7th, nextMonthYearAndMonth, todayIst, tomorrowIst } from '../../src/helpers/dates.ts';

test.describe('Tier 1 — F7-F9 Dynamic Milk Pouches, Calendar Leaves & Daily Routes @tier1', () => {
  test.beforeAll(async () => {
    // Allow Redis 60s apiUserLimiter window (120 pts/min, 3 pts/write) for seeded SUPER_ADMIN to replenish before F7-F9 writes.
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });
  test('T1-F7-01 @tier1 @f7 @api SUPER_ADMIN creates dynamic milk pouch sizes (1 L, 2 L, 5 L)', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const suffix = nextUniqueSuffix('p5l');
    const created = await admin.post<Record<string, unknown>>('/milk-pouches', {
      name: `5 L Family Pack ${suffix}`,
      volumeMl: 5000,
      priceMinor: 35000,
      isActive: true,
    });
    expect(created.status).toBe(201);
    expect(created.data.volumeMl).toBe(5000);
    expect(created.data.priceMinor).toBe(35000);
  });

  test('T1-F7-02 @tier1 @f7 @api CONSUMER and DELIVERY_BOY immediately see newly created active pouches', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const name = `3 L Special Pack ${nextUniqueSuffix('p3l')}`;
    const created = await admin.post<Record<string, unknown>>('/milk-pouches', {
      name,
      volumeMl: 3000,
      priceMinor: 21000,
      isActive: true,
    });
    expect(created.status).toBe(201);

    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const { client: delivery } = await loginAsRole('DELIVERY_BOY', 'mobile');

    for (const viewer of [consumer, delivery]) {
      const res = await viewer.get('/milk-pouches', { query: { limit: 100 } });
      const paged = assertPaginationEnvelope<Record<string, unknown>>(res);
      expect(paged.items.some((p) => p.id === created.data.id && p.name === name)).toBe(true);
    }
  });

  test('T1-F7-03 @tier1 @f7 @api SUPER_ADMIN updates pouch priceMinor and label via PATCH', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const created = await admin.post<Record<string, unknown>>('/milk-pouches', {
      name: `Pouch Edit ${nextUniqueSuffix('pe')}`,
      volumeMl: 1000,
      priceMinor: 7000,
      isActive: true,
    });
    const pouchId = String(created.data.id);

    const patched = await admin.patch<Record<string, unknown>>(`/milk-pouches/${pouchId}`, {
      priceMinor: 7600,
      name: `Pouch Edited ${nextUniqueSuffix('pe2')}`,
    });
    expect(patched.status).toBe(200);
    expect(patched.data.priceMinor).toBe(7600);
  });

  test('T1-F7-04 @tier1 @f7 @api Deactivating pouch hides it from Consumer activeOnly list while Admin sees all', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const created = await admin.post<Record<string, unknown>>('/milk-pouches', {
      name: `Pouch Toggle ${nextUniqueSuffix('pt')}`,
      volumeMl: 1500,
      priceMinor: 10500,
      isActive: true,
    });
    const pouchId = String(created.data.id);

    await admin.patch(`/milk-pouches/${pouchId}`, { isActive: false });

    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const consList = assertPaginationEnvelope<Record<string, unknown>>(
      await consumer.get('/milk-pouches', { query: { limit: 100 } }),
    );
    expect(consList.items.some((p) => p.id === pouchId)).toBe(false);

    const adminList = assertPaginationEnvelope<Record<string, unknown>>(
      await admin.get('/milk-pouches', { query: { activeOnly: false, limit: 100 } }),
    );
    expect(adminList.items.some((p) => p.id === pouchId)).toBe(true);
  });

  test('T1-F7-05 @tier1 @f7 @api Price update preserves historical billed snapshot on prior date in finance billing', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const reg = await provisionTestConsumer({ adminClient: admin });
    const custId = String(reg.customer.id);

    const pouch = await admin.post<Record<string, unknown>>('/milk-pouches', {
      name: `HistPack ${nextUniqueSuffix('hp')}`,
      volumeMl: 1000,
      priceMinor: 7000,
      isActive: true,
    });
    expect(pouch.status).toBe(201);
    const pouchId = String(pouch.data.id);

    try {
      const day1 = todayIst();
      const day2 = tomorrowIst();

      const ov1 = await reg.client.put('/calendar/override', {
        date: day1,
        items: [{ milkPouchId: pouchId, quantity: 1 }],
      });
      expect(ov1.status).toBe(200);
      const ov2 = await reg.client.put('/calendar/override', {
        date: day2,
        items: [{ milkPouchId: pouchId, quantity: 1 }],
      });
      expect(ov2.status).toBe(200);
      const patchRes = await admin.patch(`/milk-pouches/${pouchId}`, {
        priceMinor: 8000,
        effectiveFromDate: day2,
      });
      expect(patchRes.status).toBe(200);

      const billDay1Res = await finance.get('/finance/billing', { query: { fromDate: day1, toDate: day1, limit: 100 } });
      const pagedDay1 = assertPaginationEnvelope<Record<string, unknown>>(billDay1Res);
      const custBillDay1 = pagedDay1.items.find((b) => b.customerId === custId);
      expect(custBillDay1).toBeTruthy();
      expect(custBillDay1?.milkAmountMinor).toBe(7000);

      const billDay2Res = await finance.get('/finance/billing', { query: { fromDate: day2, toDate: day2, limit: 100 } });
      const pagedDay2 = assertPaginationEnvelope<Record<string, unknown>>(billDay2Res);
      const custBillDay2 = pagedDay2.items.find((b) => b.customerId === custId);
      expect(custBillDay2).toBeTruthy();
      expect(custBillDay2?.milkAmountMinor).toBe(8000);
    } finally {
      await admin.delete(`/milk-pouches/${pouchId}`);
    }
  });

  test('T1-F8-01 @tier1 @f8 @api CONSUMER sets and retrieves default daily milk plan', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(await consumer.get('/milk-pouches')).items;
    const firstId = String(pouches[0]!.id);

    const putRes = await consumer.put<Record<string, unknown>>('/calendar/my-plan', {
      items: [{ milkPouchId: firstId, quantity: 2 }],
    });
    expect(putRes.status).toBe(200);

    const getRes = await consumer.get<{ items: Array<{ milkPouchId: string; quantity: number }> }>('/calendar/my-plan');
    expect(getRes.status).toBe(200);
    expect(getRes.data.items.some((i) => i.milkPouchId === firstId && i.quantity === 2)).toBe(true);
  });

  test('T1-F8-02 @tier1 @f8 @api CONSUMER overrides a single future date quantity in IST calendar', async () => {
    const reg = await registerFreshConsumer();
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(await reg.client.get('/milk-pouches')).items;
    const firstId = String(pouches[0]!.id);
    const targetDate = tomorrowIst();
    const [year, month] = targetDate.split('-').map(Number);

    const ov = await reg.client.put('/calendar/override', {
      date: targetDate,
      items: [{ milkPouchId: firstId, quantity: 3 }],
    });
    expect(ov.status).toBe(200);

    const cal = await reg.client.get<{ days: Array<{ date: string; source: string; items: Array<{ quantity: number }> }> }>(
      '/calendar/month',
      { query: { year, month } },
    );
    expect(cal.status).toBe(200);
    const dayObj = cal.data.days.find((d) => d.date === targetDate);
    expect(dayObj?.source).toBe('OVERRIDE');
    expect(dayObj?.items[0]?.quantity).toBe(3);
  });

  test('T1-F8-03 @tier1 @f8 @api CONSUMER creates multi-day leave range (3rd to 7th) and retrieves it', async () => {
    const reg = await registerFreshConsumer();
    const { year, month } = nextMonthYearAndMonth();
    const range = buildLeaveRange3rdTo7th(year, month);

    const created = await reg.client.post<Record<string, unknown>>('/calendar/leaves', {
      startDate: range.startDate,
      endDate: range.endDate,
      reason: 'Family trip',
    });
    expect(created.status).toBe(201);

    const list = await reg.client.get<{ items: Array<Record<string, unknown>> }>('/calendar/leaves');
    expect(list.status).toBe(200);
    expect(list.data.items.some((l) => l.id === created.data.id)).toBe(true);
  });

  test('T1-F8-04 @tier1 @f8 @api Calendar month marks 3rd through 7th inclusive as zero milk while 2nd and 8th remain active', async () => {
    const reg = await provisionTestConsumer();
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(await reg.client.get('/milk-pouches')).items;
    const firstId = String(pouches[0]!.id);
    await reg.client.put('/calendar/my-plan', { items: [{ milkPouchId: firstId, quantity: 1 }] });

    const { year, month } = nextMonthYearAndMonth();
    const range = buildLeaveRange3rdTo7th(year, month);
    await reg.client.post('/calendar/leaves', { startDate: range.startDate, endDate: range.endDate });

    const cal = await reg.client.get<{ days: Array<{ date: string; onLeave: boolean; totalLitresMl: number }> }>(
      '/calendar/month',
      { query: { year, month } },
    );
    expect(cal.status).toBe(200);
    const day2 = cal.data.days.find((d) => d.date === range.beforeDate);
    const day3 = cal.data.days.find((d) => d.date === range.startDate);
    const day5 = cal.data.days.find((d) => d.date === range.midDate);
    const day7 = cal.data.days.find((d) => d.date === range.endDate);
    const day8 = cal.data.days.find((d) => d.date === range.afterDate);

    expect(day2?.onLeave).toBe(false);
    expect(day2?.totalLitresMl).toBeGreaterThan(0);
    expect(day3?.onLeave).toBe(true);
    expect(day3?.totalLitresMl).toBe(0);
    expect(day5?.onLeave).toBe(true);
    expect(day5?.totalLitresMl).toBe(0);
    expect(day7?.onLeave).toBe(true);
    expect(day7?.totalLitresMl).toBe(0);
    expect(day8?.onLeave).toBe(false);
    expect(day8?.totalLitresMl).toBeGreaterThan(0);
  });

  test('T1-F8-05 @tier1 @f8 @api CONSUMER cancels a leave range and restores milk quantities', async () => {
    const reg = await provisionTestConsumer();
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(await reg.client.get('/milk-pouches')).items;
    const firstId = String(pouches[0]!.id);
    await reg.client.put('/calendar/my-plan', { items: [{ milkPouchId: firstId, quantity: 1 }] });

    const { year, month } = nextMonthYearAndMonth();
    const range = buildLeaveRange3rdTo7th(year, month);
    const leave = await reg.client.post<Record<string, unknown>>('/calendar/leaves', {
      startDate: range.startDate,
      endDate: range.endDate,
    });
    const del = await reg.client.delete(`/calendar/leaves/${String(leave.data.id)}`);
    expect(del.status).toBe(200);

    const cal = await reg.client.get<{ days: Array<{ date: string; onLeave: boolean; totalLitresMl: number }> }>(
      '/calendar/month',
      { query: { year, month } },
    );
    const day5 = cal.data.days.find((d) => d.date === range.midDate);
    expect(day5?.onLeave).toBe(false);
    expect(day5?.totalLitresMl).toBeGreaterThan(0);
  });

  test('T1-F9-01 @tier1 @f9 @api DELIVERY_BOY route returns only APPROVED assigned customers', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin);

    // Pending customer submitted by this driver must NOT appear in /deliveries/today
    const sub = await drv.client.post<Record<string, unknown>>('/customers/submit', {
      fullName: `PendingRoute ${nextUniqueSuffix('pr')}`,
      phone: nextUniquePhone(),
      address: '12 Pending Lane',
    });
    const approvedCust = await provisionTestConsumer({
      fullName: `ApprovedRoute ${nextUniqueSuffix('ar')}`,
      adminClient: admin,
      assignedDeliveryBoyId: drv.deliveryBoyId,
    });
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(await admin.get('/milk-pouches')).items;
    await approvedCust.client.put('/calendar/my-plan', {
      items: [{ milkPouchId: String(pouches[0]!.id), quantity: 1 }],
    });

    const route = await drv.client.get<{ deliveries: Array<{ customerId: string }> }>('/deliveries/today');
    expect(route.status).toBe(200);
    expect(route.data.deliveries.some((s) => s.customerId === approvedCust.customer.id)).toBe(true);
    expect(route.data.deliveries.some((s) => s.customerId === sub.data.id)).toBe(false);
  });

  test('T1-F9-02 @tier1 @f9 @api Delivery route aggregates pouch summary totals and totalLitresMl accurately', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin);
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(await admin.get('/milk-pouches')).items;
    const pouch1L = pouches.find((p) => Number(p.volumeMl) === 1000) ?? pouches[0]!;
    const pouchId = String(pouch1L.id);

    const cust1 = await provisionTestConsumer({
      fullName: `Agg1 ${nextUniqueSuffix('a1')}`,
      adminClient: admin,
      assignedDeliveryBoyId: drv.deliveryBoyId,
    });
    const cust2 = await registerFreshConsumer({
      fullName: `Agg2 ${nextUniqueSuffix('a2')}`,
    });
    await admin.patch(`/customers/${String(cust2.customer.id)}`, {
      assignedDeliveryBoyId: drv.deliveryBoyId,
    });

    await cust1.client.put('/calendar/my-plan', { items: [{ milkPouchId: pouchId, quantity: 1 }] });
    await cust2.client.put('/calendar/my-plan', { items: [{ milkPouchId: pouchId, quantity: 1 }] });

    const route = await drv.client.get<{
      totalLitresMl: number;
      totalsByPouch: Array<{ totalQuantity: number }>;
      deliveries: Array<{ customerId: string }>;
    }>('/deliveries/today');
    expect(route.status).toBe(200);
    expect(route.data.deliveries.length).toBeGreaterThanOrEqual(2);
    expect(route.data.totalLitresMl).toBeGreaterThanOrEqual(2000);
    expect(route.data.totalsByPouch.length).toBeGreaterThan(0);
  });

  test('T1-F9-03 @tier1 @f9 @api SUPER_ADMIN logs and retrieves incoming farm milk supply', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const created = await admin.post<Record<string, unknown>>('/supply', {
      supplierName: `Gaushala Farm ${nextUniqueSuffix('sup')}`,
      volumeMl: 150000,
      costMinor: 675000,
      supplyDate: todayIst(),
    });
    expect(created.status).toBe(201);

    const list = assertPaginationEnvelope<Record<string, unknown>>(
      await admin.get('/supply', { query: { limit: 100 } }),
    );
    expect(list.items.some((s) => s.id === created.data.id)).toBe(true);
  });

  test('T1-F9-04 @tier1 @f9 @api SUPER_ADMIN edits and deletes an incoming supply entry', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const created = await admin.post<Record<string, unknown>>('/supply', {
      supplierName: `Edit Farm ${nextUniqueSuffix('es')}`,
      volumeMl: 80000,
      costMinor: 360000,
      supplyDate: todayIst(),
    });
    expect(created.status).toBe(201);
    const supId = String(created.data.id);

    const patched = await admin.patch<Record<string, unknown>>(`/supply/${supId}`, { volumeMl: 95000 });
    expect(patched.status).toBe(200);
    expect(patched.data.volumeMl).toBe(95000);

    const deleted = await admin.delete(`/supply/${supId}`);
    expect(deleted.status).toBe(200);
  });

  test('T1-F9-05 @tier1 @f9 @api GET /api/v1/supply/reconciliation computes incoming vs demand and variance', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const date = tomorrowIst();
    const sup = await admin.post<Record<string, unknown>>('/supply', {
      supplierName: `Recon Farm ${nextUniqueSuffix('rc')}`,
      volumeMl: 100000,
      costMinor: 450000,
      supplyDate: date,
    });
    expect(sup.status).toBe(201);

    const rec = await admin.get<{ totalSupplyVolumeMl: number; scheduledDemandMl: number; varianceMl: number }>(
      '/supply/reconciliation',
      { query: { date } },
    );
    expect(rec.status).toBe(200);
    expect(rec.data.totalSupplyVolumeMl).toBeGreaterThanOrEqual(100000);
    expect(typeof rec.data.scheduledDemandMl).toBe('number');
    expect(rec.data.varianceMl).toBe(rec.data.totalSupplyVolumeMl - rec.data.scheduledDemandMl);

    await admin.delete(`/supply/${String(sup.data.id)}`);
  });
});
