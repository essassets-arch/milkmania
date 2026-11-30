import { expect, test } from '@playwright/test';
import {
  POINT_INSIDE_ALPHA,
  POINT_ON_ALPHA_EDGE,
  POINT_OUTSIDE_ALL,
  TOO_FEW_VERTICES_POLYGON,
  UNCLOSED_POLYGON,
  ZONE_ALPHA_POLYGON,
} from '../../src/fixtures/polygons.ts';
import { assertErrorEnvelope } from '../../src/helpers/api-client.ts';
import {
  createFreshDeliveryBoy,
  loginAsRole,
  nextUniquePhone,
  nextUniqueSuffix,
  provisionTestConsumer,
  registerFreshConsumer,
} from '../../src/helpers/creds.ts';

test.describe('Tier 2 — F5 & F6 Geo & Customer Negative Checks @tier2', () => {
  test('T2-F5-01 @tier2 @f5 @api Polygon with fewer than 3 unique vertices returns 400 VALIDATION_ERROR', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });

    const res = await admin.post('/zones', {
      name: 'Invalid Few Vertices',
      color: '#0E7A3E',
      assignedDeliveryBoyId: drv.deliveryBoyId,
      geoJsonPolygon: TOO_FEW_VERTICES_POLYGON,
      isActive: true,
    });
    assertErrorEnvelope(res, 400, 'T2-F5-01');
  });

  test('T2-F5-02 @tier2 @f5 @api Unclosed polygon ring (first !== last) returns 400 VALIDATION_ERROR', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });

    const res = await admin.post('/zones', {
      name: 'Unclosed Polygon',
      color: '#0E7A3E',
      assignedDeliveryBoyId: drv.deliveryBoyId,
      geoJsonPolygon: UNCLOSED_POLYGON,
      isActive: true,
    });
    assertErrorEnvelope(res, 400, 'T2-F5-02');
  });

  test('T2-F5-03 @tier2 @f5 @api Out-of-bounds latitude (>90) or longitude (>180) returns 400', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });

    const res = await admin.post('/zones', {
      name: 'Out of Bounds',
      color: '#0E7A3E',
      assignedDeliveryBoyId: drv.deliveryBoyId,
      geoJsonPolygon: {
        type: 'Polygon',
        coordinates: [
          [
            [200, 95],
            [201, 95],
            [201, 96],
            [200, 95],
          ],
        ],
      },
      isActive: true,
    });
    assertErrorEnvelope(res, 400, 'T2-F5-03');
  });

  test('T2-F5-04 @tier2 @f5 @api Outside point and point inside inactive zone do not match via /zones/test-point', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });

    const inactiveZone = await admin.post<Record<string, unknown>>('/zones', {
      name: `InactiveZone ${nextUniqueSuffix('iz')}`,
      color: '#0E7A3E',
      assignedDeliveryBoyId: drv.deliveryBoyId,
      geoJsonPolygon: ZONE_ALPHA_POLYGON,
      isActive: false,
    });
    expect(inactiveZone.status).toBe(201);

    try {
      const outside = await admin.post<Record<string, unknown>>('/zones/test-point', POINT_OUTSIDE_ALL);
      expect(outside.status).toBe(200);
      expect(outside.data.matched).toBe(false);

      const insideInactive = await admin.post<Record<string, unknown>>('/zones/test-point', POINT_INSIDE_ALPHA);
      expect(insideInactive.status).toBe(200);
      expect((insideInactive.data.zone as Record<string, unknown> | null)?.id).not.toBe(inactiveZone.data.id);
    } finally {
      await admin.delete(`/zones/${String(inactiveZone.data.id)}`);
    }
  });

  test('T2-F5-05 @tier2 @f5 @api Boundary edge point is deterministic and assigning nonexistent deliveryBoyId returns 400/404', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const edgeRes = await admin.post('/zones/test-point', POINT_ON_ALPHA_EDGE);
    expect(edgeRes.status).toBe(200);

    const badDriver = await admin.post('/zones', {
      name: 'Missing Driver Zone',
      color: '#0E7A3E',
      assignedDeliveryBoyId: 'drv_does_not_exist_999',
      geoJsonPolygon: ZONE_ALPHA_POLYGON,
      isActive: true,
    });
    assertErrorEnvelope(badDriver, [400, 404], 'T2-F5-05');
  });

  test('T2-F6-01 @tier2 @f6 @api Registration outside all zones leaves zoneId and assignedDeliveryBoyId null', async () => {
    const reg = await registerFreshConsumer({
      latitude: POINT_OUTSIDE_ALL.latitude,
      longitude: POINT_OUTSIDE_ALL.longitude,
    });
    expect(reg.customer.zoneId).toBeNull();
    expect(reg.customer.assignedDeliveryBoyId).toBeNull();
  });

  test('T2-F6-02 @tier2 @f6 @api Duplicate phone/email registration returns 409/400 without Prisma P2002 leakage', async () => {
    const phone = nextUniquePhone();
    const email = `${nextUniqueSuffix('dup')}@example.com`;
    await provisionTestConsumer({ phone, email, skipLogin: true });

    const { client } = await loginAsRole('SUPER_ADMIN', 'web');
    const dup = await client.registerConsumer({
      fullName: 'Duplicate User',
      phone,
      email,
      password: 'ConsumerPass#2026',
      address: '10 Duplicate Lane',
    });
    const env = assertErrorEnvelope(dup, [400, 409], 'T2-F6-02');
    expect(env.userMessage).not.toContain('P2002');
  });

  test('T2-F6-03 @tier2 @f6 @api Mass-assignment spoofed approvalStatus on /customers/submit is rejected or forced PENDING_APPROVAL', async () => {
    const { client: drvClient } = await loginAsRole('DELIVERY_BOY', 'mobile');

    const res = await drvClient.post<Record<string, unknown>>('/customers/submit', {
      fullName: `Spoofed ${nextUniqueSuffix('sp')}`,
      phone: nextUniquePhone(),
      address: '77 Spoof St',
      approvalStatus: 'APPROVED',
      submittedByUserId: 'usr_admin_1',
    });
    expect([201, 400]).toContain(res.status);
    if (res.status === 400) {
      assertErrorEnvelope(res, 400, 'T2-F6-03-spoofed');
      const cleanRes = await drvClient.post<Record<string, unknown>>('/customers/submit', {
        fullName: `Clean ${nextUniqueSuffix('cl')}`,
        phone: nextUniquePhone(),
        address: '77 Clean St',
      });
      expect(cleanRes.status).toBe(201);
      expect(cleanRes.data.approvalStatus).toBe('PENDING_APPROVAL');
      expect(cleanRes.data.submittedByUserId).not.toBe('usr_admin_1');
    } else {
      expect(res.data.approvalStatus).toBe('PENDING_APPROVAL');
      expect(res.data.submittedByUserId).not.toBe('usr_admin_1');
    }
  });

  test('T2-F6-04 @tier2 @f6 @api Delivery Boy IDOR: cannot see other drivers submissions or approve customers', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drvA = await createFreshDeliveryBoy(admin);
    const { client: drvBClient } = await loginAsRole('DELIVERY_BOY', 'mobile');

    const subA = await drvA.client.post<Record<string, unknown>>('/customers/submit', {
      fullName: `OwnerA ${nextUniqueSuffix('oa')}`,
      phone: nextUniquePhone(),
      address: '12 Owner Lane',
    });
    const subId = String(subA.data.id);

    const listB = await drvBClient.get<{ items: Array<Record<string, unknown>> }>('/customers/my-submissions');
    expect(listB.data.items.some((c) => c.id === subId)).toBe(false);

    const approveAttempt = await drvBClient.post(`/customers/${subId}/approve`, {});
    assertErrorEnvelope(approveAttempt, 403, 'T2-F6-04');
  });

  test('T2-F6-05 @tier2 @f6 @api Reject without reason returns 400 and approving already-approved customer returns 409', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: drvClient } = await loginAsRole('DELIVERY_BOY', 'mobile');

    const sub = await drvClient.post<Record<string, unknown>>('/customers/submit', {
      fullName: `DoubleApp ${nextUniqueSuffix('da')}`,
      phone: nextUniquePhone(),
      address: '55 Double Lane',
    });
    const id = String(sub.data.id);

    const noReason = await admin.post(`/customers/${id}/reject`, { reason: '' });
    assertErrorEnvelope(noReason, 400, 'T2-F6-05-no-reason');

    expect((await admin.post(`/customers/${id}/approve`, {})).status).toBe(200);
    const secondApprove = await admin.post(`/customers/${id}/approve`, {});
    assertErrorEnvelope(secondApprove, 409, 'T2-F6-05-dup-approve');
  });
});
