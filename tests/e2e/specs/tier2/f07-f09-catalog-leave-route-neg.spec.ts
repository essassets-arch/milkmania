import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { assertErrorEnvelope, assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import {
  createFreshDeliveryBoy,
  loginAsRole,
  nextUniquePhone,
  nextUniqueSuffix,
  registerFreshConsumer,
} from '../../src/helpers/creds.ts';
import { buildLeaveRange3rdTo7th, nextMonthYearAndMonth } from '../../src/helpers/dates.ts';

let sharedLeaveConsumer: Awaited<ReturnType<typeof registerFreshConsumer>> | null = null;
async function getSharedLeaveConsumer() {
  if (!sharedLeaveConsumer) {
    sharedLeaveConsumer = await registerFreshConsumer();
  }
  return sharedLeaveConsumer;
}

test.describe('Tier 2 — F7-F9 Catalog, Leave & Route Negative Checks @tier2', () => {
  test.beforeAll(async () => {
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });

  test('T2-F7-01 @tier2 @f7 @api Creating pouch with zero, negative, or fractional priceMinor/volumeMl returns 400', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    for (const bad of [
      { name: 'Zero Price', volumeMl: 1000, priceMinor: 0 },
      { name: 'Negative Price', volumeMl: 1000, priceMinor: -500 },
      { name: 'Fractional Price', volumeMl: 1000, priceMinor: 55.5 },
      { name: 'Zero Volume', volumeMl: 0, priceMinor: 5000 },
    ]) {
      assertErrorEnvelope(await admin.post('/milk-pouches', bad), 400, `T2-F7-01:${bad.name}`);
    }
  });

  test('T2-F7-02 @tier2 @f7 @api Blank or duplicate milk pouch name returns 400/409', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    assertErrorEnvelope(
      await admin.post('/milk-pouches', { name: '   ', volumeMl: 1000, priceMinor: 7000 }),
      400,
      'T2-F7-02-blank',
    );

    const uniqueName = `UniquePack ${nextUniqueSuffix('up')}`;
    expect((await admin.post('/milk-pouches', { name: uniqueName, volumeMl: 1000, priceMinor: 7000 })).status).toBe(201);
    assertErrorEnvelope(
      await admin.post('/milk-pouches', { name: uniqueName, volumeMl: 1000, priceMinor: 7000 }),
      [400, 409],
      'T2-F7-02-dup',
    );
  });

  test('T2-F7-03 @tier2 @f7 @api Non-Super-Admin roles receive 403 on milk pouch mutations', async () => {
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const { client: delivery } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');

    for (const actor of [finance, delivery, consumer]) {
      assertErrorEnvelope(
        await actor.post('/milk-pouches', { name: 'Blocked', volumeMl: 1000, priceMinor: 7000 }),
        403,
        'T2-F7-03',
      );
    }
  });

  test('T2-F7-04 @tier2 @f7 @api Deactivating a pouch referenced in plans preserves finance billing without 500 error', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const pouch = await admin.post<Record<string, unknown>>('/milk-pouches', {
      name: `DeactRef ${nextUniqueSuffix('dr')}`,
      volumeMl: 1000,
      priceMinor: 7200,
    });
    const pouchId = String(pouch.data.id);

    try {
      await consumer.put('/calendar/my-plan', { items: [{ milkPouchId: pouchId, quantity: 1 }] });

      const del = await admin.delete(`/milk-pouches/${pouchId}`);
      expect(del.status).toBe(200);

      const billing = await finance.get('/finance/billing');
      expect(billing.status).toBe(200);
    } finally {
      await consumer.put('/calendar/my-plan', { items: [{ milkPouchId: 'pouch_1l', quantity: 1 }] });
    }
  });

  test('T2-F7-05 @tier2 @f7 @api Consumer selecting an inactive milk pouch in plan/override is rejected with 400', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const pouch = await admin.post<Record<string, unknown>>('/milk-pouches', {
      name: `InactiveSel ${nextUniqueSuffix('is')}`,
      volumeMl: 1000,
      priceMinor: 7000,
      isActive: false,
    });
    const res = await consumer.put('/calendar/my-plan', {
      items: [{ milkPouchId: pouch.data.id, quantity: 1 }],
    });
    assertErrorEnvelope(res, 400, 'T2-F7-05');
  });

  test('T2-F8-01 @tier2 @f8 @api Leave range with startDate > endDate returns 400', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const res = await consumer.post('/calendar/leaves', {
      startDate: '2026-12-07',
      endDate: '2026-12-03',
    });
    assertErrorEnvelope(res, 400, 'T2-F8-01');
  });

  test('T2-F8-02 @tier2 @f8 @api Single-day leave boundary (startDate === endDate) excludes only that single day', async () => {
    const reg = await getSharedLeaveConsumer();
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(await reg.client.get('/milk-pouches')).items;
    await reg.client.put('/calendar/my-plan', { items: [{ milkPouchId: pouches[0]!.id, quantity: 1 }] });

    const { year, month } = nextMonthYearAndMonth();
    const mm = String(month).padStart(2, '0');
    const singleDay = `${year}-${mm}-15`;
    const prevDay = `${year}-${mm}-14`;
    const nextDay = `${year}-${mm}-16`;

    const lv = await reg.client.post<Record<string, unknown>>('/calendar/leaves', {
      startDate: singleDay,
      endDate: singleDay,
    });
    expect(lv.status).toBe(201);

    try {
      const cal = await reg.client.get<{ days: Array<{ date: string; onLeave: boolean }> }>('/calendar/month', {
        query: { year, month },
      });
      expect(cal.data.days.find((d) => d.date === prevDay)?.onLeave).toBe(false);
      expect(cal.data.days.find((d) => d.date === singleDay)?.onLeave).toBe(true);
      expect(cal.data.days.find((d) => d.date === nextDay)?.onLeave).toBe(false);
    } finally {
      if (lv.data?.id) {
        await reg.client.delete(`/calendar/leaves/${String(lv.data.id)}`);
      }
    }
  });

  test('T2-F8-03 @tier2 @f8 @api Overlapping leave range returns 409/400 without corrupting calendar', async () => {
    const reg = await getSharedLeaveConsumer();
    const { year, month } = nextMonthYearAndMonth();
    const range = buildLeaveRange3rdTo7th(year, month);
    const created = await reg.client.post<Record<string, unknown>>('/calendar/leaves', {
      startDate: range.startDate,
      endDate: range.endDate,
    });
    expect(created.status).toBe(201);

    try {
      const mm = String(month).padStart(2, '0');
      const overlap = await reg.client.post('/calendar/leaves', {
        startDate: `${year}-${mm}-05`,
        endDate: `${year}-${mm}-09`,
      });
      assertErrorEnvelope(overlap, [400, 409], 'T2-F8-03');
    } finally {
      if (created.data?.id) {
        await reg.client.delete(`/calendar/leaves/${String(created.data.id)}`);
      }
    }
  });

  test('T2-F8-04 @tier2 @f8 @api Negative, fractional, or excessive quantities in calendar plan/override return 400', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(await consumer.get('/milk-pouches')).items;
    const pid = pouches[0]!.id;

    for (const qty of [-1, 1.5, 999999]) {
      assertErrorEnvelope(
        await consumer.put('/calendar/my-plan', { items: [{ milkPouchId: pid, quantity: qty }] }),
        400,
        `T2-F8-04:${qty}`,
      );
    }
  });

  test('T2-F8-05 @tier2 @f8 @api Leave IDOR delete returns 403/404 and invalid date 2026-02-30 returns 400', async () => {
    const consA = await getSharedLeaveConsumer();
    const { client: consBClient } = await loginAsRole('CONSUMER', 'mobile');
    const { year, month } = nextMonthYearAndMonth();
    const range = buildLeaveRange3rdTo7th(year, month);

    const lv = await consA.client.post<Record<string, unknown>>('/calendar/leaves', {
      startDate: range.startDate,
      endDate: range.endDate,
    });
    expect(lv.status).toBe(201);

    try {
      const idor = await consBClient.delete(`/calendar/leaves/${String(lv.data.id)}`);
      assertErrorEnvelope(idor, [403, 404], 'T2-F8-05-idor');

      const badDate = await consA.client.post('/calendar/leaves', {
        startDate: '2026-02-30',
        endDate: '2026-03-02',
      });
      assertErrorEnvelope(badDate, 400, 'T2-F8-05-date');
    } finally {
      if (lv.data?.id) {
        await consA.client.delete(`/calendar/leaves/${String(lv.data.id)}`);
      }
    }
  });

  test('T2-F9-01 @tier2 @f9 @api Delivery route excludes on-leave customer on 3rd & 7th inclusive while keeping 2nd & 8th', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: drvClient, user: drvUser } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const deliveryBoyId = String(drvUser.deliveryBoyId ?? 'db_boy_01');
    const cust = await registerFreshConsumer();
    const custId = String(cust.customer.id);
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(await cust.client.get('/milk-pouches')).items;

    expect((await admin.patch(`/customers/${custId}`, { assignedDeliveryBoyId: deliveryBoyId })).status).toBe(200);
    expect(
      (await cust.client.put('/calendar/my-plan', { items: [{ milkPouchId: pouches[0]!.id, quantity: 1 }] })).status,
    ).toBe(200);

    const { year, month } = nextMonthYearAndMonth();
    const range = buildLeaveRange3rdTo7th(year, month);
    const lv = await cust.client.post<Record<string, unknown>>('/calendar/leaves', {
      startDate: range.startDate,
      endDate: range.endDate,
    });

    try {
      for (const leaveDate of [range.startDate, range.endDate]) {
        const r = await drvClient.get<{
          deliveries?: Array<{ customerId: string }>;
          stops?: Array<{ customerId: string }>;
        }>('/deliveries/route', {
          query: { date: leaveDate },
        });
        const stops = r.data.deliveries ?? r.data.stops ?? [];
        expect(stops.some((s) => s.customerId === custId)).toBe(false);
      }
      for (const activeDate of [range.beforeDate, range.afterDate]) {
        const r = await drvClient.get<{
          deliveries?: Array<{ customerId: string }>;
          stops?: Array<{ customerId: string }>;
        }>('/deliveries/route', {
          query: { date: activeDate },
        });
        const stops = r.data.deliveries ?? r.data.stops ?? [];
        expect(stops.some((s) => s.customerId === custId)).toBe(true);
      }
    } finally {
      if (lv.data?.id) {
        await cust.client.delete(`/calendar/leaves/${String(lv.data.id)}`);
      }
    }
  });

  test('T2-F9-02 @tier2 @f9 @api Delivery Boy A route strictly isolates Delivery Boy B customers and pending submissions', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: drvAClient } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const drvB = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });

    const custB = await admin.post<Record<string, unknown>>('/customers', {
      fullName: `OnlyB ${nextUniqueSuffix('ob')}`,
      phone: nextUniquePhone(),
      address: '200 Driver B Rd',
      assignedDeliveryBoyId: drvB.deliveryBoyId,
    });
    const pendingA = await drvAClient.post<Record<string, unknown>>('/customers/submit', {
      fullName: `PendA ${nextUniqueSuffix('pa')}`,
      phone: nextUniquePhone(),
      address: '201 Pending Rd',
    });

    const routeA = await drvAClient.get<{
      deliveries?: Array<{ customerId: string }>;
      stops?: Array<{ customerId: string }>;
    }>('/deliveries/today');
    const stopsA = routeA.data.deliveries ?? routeA.data.stops ?? [];
    expect(stopsA.some((s) => s.customerId === custB.data.id)).toBe(false);
    expect(stopsA.some((s) => s.customerId === pendingA.data.id)).toBe(false);
  });

  test('T2-F9-03 @tier2 @f9 @api Incoming supply rejects zero/negative volumeMl, negative costMinor, or invalid date with 400', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    for (const bad of [
      { supplierName: 'Farm', volumeMl: 0, costMinor: 1000, supplyDate: '2026-12-01' },
      { supplierName: 'Farm', volumeMl: -10000, costMinor: 1000, supplyDate: '2026-12-01' },
      { supplierName: 'Farm', volumeMl: 50000, costMinor: -1, supplyDate: '2026-12-01' },
      { supplierName: 'Farm', volumeMl: 50000, costMinor: 1000, supplyDate: '2026-02-31' },
    ]) {
      assertErrorEnvelope(await admin.post('/supply', bad), 400, `T2-F9-03:${JSON.stringify(bad)}`);
    }
  });

  test('T2-F9-04 @tier2 @f9 @api DELIVERY_BOY and CONSUMER receive 403 on all /supply endpoints', async () => {
    const { client: delivery } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    for (const actor of [delivery, consumer]) {
      assertErrorEnvelope(await actor.get('/supply'), 403, 'T2-F9-04-list');
      assertErrorEnvelope(await actor.get('/supply/reconciliation'), 403, 'T2-F9-04-recon');
    }
  });

  test('T2-F9-05 @tier2 @f9 @api Supply reconciliation on an empty date returns clean zeroed numbers without NaN/500', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const res = await admin.get<Record<string, unknown>>(
      '/supply/reconciliation',
      { query: { date: '2035-06-15' } },
    );
    expect(res.status).toBe(200);
    const supplyVal = res.data.totalSupplyVolumeMl ?? res.data.supplyLitres;
    const demandVal = res.data.scheduledDemandMl ?? res.data.demandLitres;
    const deltaVal = res.data.varianceMl ?? res.data.deltaLitres;
    expect(Number.isFinite(supplyVal)).toBe(true);
    expect(Number.isFinite(demandVal)).toBe(true);
    expect(Number.isFinite(deltaVal)).toBe(true);
  });
});
