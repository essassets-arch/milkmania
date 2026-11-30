import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import {
  POINT_INSIDE_ALPHA,
  POINT_INSIDE_BETA,
  ZONE_ALPHA_POLYGON,
  ZONE_BETA_POLYGON,
} from '../../src/fixtures/polygons.ts';
import { assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import {
  createFreshDeliveryBoy,
  loginAsRole,
  nextUniquePhone,
  nextUniqueSuffix,
  registerFreshConsumer,
} from '../../src/helpers/creds.ts';

test.describe('Tier 1 — F5 & F6 Delivery Zones & Customer Approval @tier1', () => {
  test.beforeAll(async () => {
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });
  test('T1-F5-01 @tier1 @f5 @api SUPER_ADMIN creates active delivery zone with closed GeoJSON polygon', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });
    let zoneId = '';
    try {
      const res = await admin.post<Record<string, unknown>>('/zones', {
        name: `Zone ${nextUniqueSuffix('z1')}`,
        color: '#0E7A3E',
        assignedDeliveryBoyId: drv.deliveryBoyId,
        geoJsonPolygon: ZONE_ALPHA_POLYGON,
        isActive: true,
      });
      expect(res.status).toBe(201);
      zoneId = String(res.data.id);
      expect(zoneId).toBeTruthy();
      expect(res.data.isActive).toBe(true);
    } finally {
      if (zoneId) await admin.delete(`/zones/${zoneId}`);
    }
  });

  test('T1-F5-02 @tier1 @f5 @api GET /api/v1/zones returns created zone with assigned delivery boy', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });
    const zoneName = `Zone ${nextUniqueSuffix('z2')}`;
    let zoneId = '';
    try {
      const created = await admin.post<Record<string, unknown>>('/zones', {
        name: zoneName,
        color: '#0E7A3E',
        assignedDeliveryBoyId: drv.deliveryBoyId,
        geoJsonPolygon: ZONE_ALPHA_POLYGON,
        isActive: true,
      });
      expect(created.status).toBe(201);
      zoneId = String(created.data.id);

      const list = await admin.get('/zones', { query: { limit: 100 } });
      const paged = assertPaginationEnvelope<Record<string, unknown>>(list);
      const found = paged.items.find((z) => z.id === zoneId);
      expect(found).toBeTruthy();
      expect(found?.assignedDeliveryBoyId).toBe(drv.deliveryBoyId);
    } finally {
      if (zoneId) await admin.delete(`/zones/${zoneId}`);
    }
  });

  test('T1-F5-03 @tier1 @f5 @api POST /api/v1/zones/test-point matches active polygon and delivery boy', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });
    let zoneId = '';
    try {
      const created = await admin.post<Record<string, unknown>>('/zones', {
        name: `Zone ${nextUniqueSuffix('z3')}`,
        color: '#0E7A3E',
        assignedDeliveryBoyId: drv.deliveryBoyId,
        geoJsonPolygon: ZONE_BETA_POLYGON,
        isActive: true,
      });
      expect(created.status).toBe(201);
      zoneId = String(created.data.id);

      const testRes = await admin.post<Record<string, unknown>>('/zones/test-point', POINT_INSIDE_BETA);
      expect(testRes.status).toBe(200);
      expect(testRes.data.matched).toBe(true);
      const zoneObj = testRes.data.zone as Record<string, unknown>;
      expect(zoneObj.zoneId).toBe(zoneId);
    } finally {
      if (zoneId) await admin.delete(`/zones/${zoneId}`);
    }
  });

  test('T1-F5-04 @tier1 @f5 @api SUPER_ADMIN updates zone polygon and assigned driver via PATCH /zones/:id', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drvA = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });
    const drvB = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });
    let zoneId = '';
    try {
      const created = await admin.post<Record<string, unknown>>('/zones', {
        name: `Zone ${nextUniqueSuffix('z4')}`,
        color: '#0E7A3E',
        assignedDeliveryBoyId: drvA.deliveryBoyId,
        geoJsonPolygon: ZONE_ALPHA_POLYGON,
        isActive: true,
      });
      zoneId = String(created.data.id);

      const patched = await admin.patch<Record<string, unknown>>(`/zones/${zoneId}`, {
        assignedDeliveryBoyId: drvB.deliveryBoyId,
        geoJsonPolygon: ZONE_BETA_POLYGON,
      });
      expect(patched.status).toBe(200);
      expect(patched.data.assignedDeliveryBoyId).toBe(drvB.deliveryBoyId);

      const testRes = await admin.post<Record<string, unknown>>('/zones/test-point', POINT_INSIDE_BETA);
      expect(testRes.status).toBe(200);
      const zoneObj = testRes.data.zone as Record<string, unknown> | undefined;
      expect((zoneObj?.assignedDeliveryBoy as Record<string, unknown> | undefined)?.id).toBe(drvB.deliveryBoyId);
    } finally {
      if (zoneId) await admin.delete(`/zones/${zoneId}`);
    }
  });

  test('T1-F5-05 @tier1 @f5 @api SUPER_ADMIN deactivates and deletes a zone cleanly', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });

    const created = await admin.post<Record<string, unknown>>('/zones', {
      name: `Zone ${nextUniqueSuffix('z5')}`,
      color: '#0E7A3E',
      assignedDeliveryBoyId: drv.deliveryBoyId,
      geoJsonPolygon: ZONE_ALPHA_POLYGON,
      isActive: true,
    });
    const zoneId = String(created.data.id);

    const deact = await admin.patch<Record<string, unknown>>(`/zones/${zoneId}`, { isActive: false });
    expect(deact.status).toBe(200);
    expect(deact.data.isActive).toBe(false);

    const del = await admin.delete(`/zones/${zoneId}`);
    expect(del.status).toBe(200);
  });

  test('T1-F6-01 @tier1 @f6 @api Consumer self-registration inside active zone auto-assigns zoneId and delivery boy', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });
    let zoneId = '';
    try {
      const zone = await admin.post<Record<string, unknown>>('/zones', {
        name: `AutoZone ${nextUniqueSuffix('az')}`,
        color: '#0E7A3E',
        assignedDeliveryBoyId: drv.deliveryBoyId,
        geoJsonPolygon: ZONE_ALPHA_POLYGON,
        isActive: true,
      });
      expect(zone.status).toBe(201);
      zoneId = String(zone.data.id);

      const reg = await registerFreshConsumer({
        latitude: POINT_INSIDE_ALPHA.latitude,
        longitude: POINT_INSIDE_ALPHA.longitude,
      });
      expect(reg.customer.zoneId).toBe(zoneId);
      expect(reg.customer.assignedDeliveryBoyId).toBe(drv.deliveryBoyId);
    } finally {
      if (zoneId) await admin.delete(`/zones/${zoneId}`);
    }
  });

  test('T1-F6-02 @tier1 @f6 @api DELIVERY_BOY submits new customer in PENDING_APPROVAL status', async () => {
    const { client: deliveryClient } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const name = `Field Cust ${nextUniqueSuffix('fc')}`;

    const res = await deliveryClient.post<Record<string, unknown>>('/customers/submit', {
      fullName: name,
      phone: nextUniquePhone(),
      address: '44 Hill View Lane',
      latitude: POINT_INSIDE_ALPHA.latitude,
      longitude: POINT_INSIDE_ALPHA.longitude,
    });
    expect(res.status).toBe(201);
    expect(res.data.approvalStatus).toBe('PENDING_APPROVAL');
    expect(res.data.submittedByUserId).toBeTruthy();
  });

  test('T1-F6-03 @tier1 @f6 @api GET /api/v1/customers/my-submissions returns delivery boy own submissions', async () => {
    const { client: deliveryClient } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const phone = nextUniquePhone();

    const sub = await deliveryClient.post<Record<string, unknown>>('/customers/submit', {
      fullName: `Submitted ${nextUniqueSuffix('sub')}`,
      phone,
      address: '72 Dairy Colony',
    });
    expect(sub.status).toBe(201);

    const list = await deliveryClient.get('/customers/my-submissions');
    const paged = assertPaginationEnvelope<Record<string, unknown>>(list);
    expect(paged.items.some((c) => c.id === sub.data.id)).toBe(true);
  });

  test('T1-F6-04 @tier1 @f6 @api SUPER_ADMIN filters pending customers and approves via /customers/:id/approve', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: deliveryClient, user: drvUser } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const deliveryBoyId = String(drvUser.deliveryBoyId);

    const sub = await deliveryClient.post<Record<string, unknown>>('/customers/submit', {
      fullName: `Approve Me ${nextUniqueSuffix('ap')}`,
      phone: nextUniquePhone(),
      address: '101 Green Avenue',
    });
    const custId = String(sub.data.id);

    const pendingList = await admin.get('/customers', {
      query: { approvalStatus: 'PENDING_APPROVAL', limit: 100 },
    });
    const paged = assertPaginationEnvelope<Record<string, unknown>>(pendingList);
    expect(paged.items.some((c) => c.id === custId)).toBe(true);

    const approved = await admin.post<Record<string, unknown>>(`/customers/${custId}/approve`, {
      assignedDeliveryBoyId: deliveryBoyId,
    });
    expect(approved.status).toBe(200);
    expect(approved.data.approvalStatus).toBe('APPROVED');
    expect(approved.data.assignedDeliveryBoyId).toBe(deliveryBoyId);
  });

  test('T1-F6-05 @tier1 @f6 @api SUPER_ADMIN rejects pending customer with reason and runs direct customer CRUD', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: deliveryClient, user: drvUser } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const deliveryBoyId = String(drvUser.deliveryBoyId);

    const sub = await deliveryClient.post<Record<string, unknown>>('/customers/submit', {
      fullName: `Reject Me ${nextUniqueSuffix('rj')}`,
      phone: nextUniquePhone(),
      address: '5 Outside Area',
    });
    const rej = await admin.post<Record<string, unknown>>(`/customers/${String(sub.data.id)}/reject`, {
      reason: 'Address is outside current delivery coverage.',
    });
    expect(rej.status).toBe(200);
    expect(rej.data.approvalStatus).toBe('REJECTED');

    // Direct Admin CRUD
    const direct = await admin.post<Record<string, unknown>>('/customers', {
      fullName: `Direct Cust ${nextUniqueSuffix('dc')}`,
      phone: nextUniquePhone(),
      address: '89 Park Street',
      assignedDeliveryBoyId: deliveryBoyId,
    });
    expect(direct.status).toBe(201);
    const directId = String(direct.data.id);

    const patched = await admin.patch<Record<string, unknown>>(`/customers/${directId}`, {
      fullName: 'Direct Cust Updated',
    });
    expect(patched.status).toBe(200);
    expect(patched.data.fullName).toBe('Direct Cust Updated');

    const del = await admin.delete(`/customers/${directId}`);
    expect(del.status).toBe(200);
  });
});
