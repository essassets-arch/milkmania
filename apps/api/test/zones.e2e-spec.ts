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

describe('Delivery Zones & Point-in-Polygon Engine (F5 e2e)', () => {
  let ctx: TestContext;
  let adminToken = '';
  let financeToken = '';
  let deliveryToken = '';
  let consumerToken = '';
  const createdZoneIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdDeliveryBoyIds: string[] = [];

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
      if (createdUserIds.length > 0) {
        await ctx.prisma.customerProfile.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await ctx.prisma.deliveryBoyProfile.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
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
      if (createdDeliveryBoyIds.length > 0) {
        await ctx.prisma.auditLog.deleteMany({
          where: { entityId: { in: createdDeliveryBoyIds } },
        });
      }
      if (createdZoneIds.length > 0) {
        await ctx.prisma.auditLog.deleteMany({
          where: { entityId: { in: createdZoneIds } },
        });
        await ctx.prisma.deliveryZone.deleteMany({
          where: { id: { in: createdZoneIds } },
        });
      }
      await clearRateLimitKeys(ctx.redis);
    } finally {
      await ctx.app.close();
    }
  });

  it('enforces RBAC on /zones endpoints (401 unauth, 403 non-admin writes & non-finance reads)', async () => {
    await request(ctx.app.getHttpServer()).get('/api/v1/zones').expect(401);

    for (const token of [deliveryToken, consumerToken]) {
      await request(ctx.app.getHttpServer())
        .get('/api/v1/zones')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    }

    // Finance can read /zones but cannot mutate or test-point
    await request(ctx.app.getHttpServer())
      .get('/api/v1/zones')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);

    await request(ctx.app.getHttpServer())
      .post('/api/v1/zones/test-point')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ latitude: 18.525, longitude: 73.855 })
      .expect(403);

    await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({
        name: 'Blocked Zone',
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [75.1, 19.1],
              [75.2, 19.1],
              [75.2, 19.2],
              [75.1, 19.2],
              [75.1, 19.1],
            ],
          ],
        },
      })
      .expect(403);
  });

  it('validates polygon geometry, null/whitespace DTO hardening, active delivery boy refs, and duplicate names', async () => {
    // Unclosed ring -> 400
    const unclosedRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Unclosed Zone',
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [75.1, 19.1],
              [75.2, 19.1],
              [75.2, 19.2],
              [75.1, 19.2],
            ],
          ],
        },
      })
      .expect(400);
    assertPlainUserMessage(unclosedRes.body);

    // Self-crossing asymmetric bowtie -> 400
    const bowtieRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Bowtie Zone',
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [0, 0],
              [3, 2],
              [3, 0],
              [0, 1],
              [0, 0],
            ],
          ],
        },
      })
      .expect(400);
    assertPlainUserMessage(bowtieRes.body);

    // Interior hole crossing outer boundary -> 400
    const crossingHoleRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Crossing Hole Zone',
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [75.1, 19.1],
              [75.2, 19.1],
              [75.2, 19.2],
              [75.1, 19.2],
              [75.1, 19.1],
            ],
            [
              [75.15, 19.15],
              [75.25, 19.15],
              [75.25, 19.25],
              [75.15, 19.25],
              [75.15, 19.15],
            ],
          ],
        },
      })
      .expect(400);
    expect(crossingHoleRes.body.code).toBe('VALIDATION_ERROR');
    assertPlainUserMessage(crossingHoleRes.body);

    // Interior hole identical to outer boundary -> 400
    const identicalHoleRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Identical Hole Zone',
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [75.1, 19.1],
              [75.2, 19.1],
              [75.2, 19.2],
              [75.1, 19.2],
              [75.1, 19.1],
            ],
            [
              [75.1, 19.1],
              [75.2, 19.1],
              [75.2, 19.2],
              [75.1, 19.2],
              [75.1, 19.1],
            ],
          ],
        },
      })
      .expect(400);
    expect(identicalHoleRes.body.code).toBe('VALIDATION_ERROR');
    assertPlainUserMessage(identicalHoleRes.body);

    // Interior hole completely outside outer boundary -> 400
    const outsideHoleRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Outside Hole Zone',
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [75.1, 19.1],
              [75.2, 19.1],
              [75.2, 19.2],
              [75.1, 19.2],
              [75.1, 19.1],
            ],
            [
              [75.3, 19.3],
              [75.4, 19.3],
              [75.4, 19.4],
              [75.3, 19.4],
              [75.3, 19.3],
            ],
          ],
        },
      })
      .expect(400);
    expect(outsideHoleRes.body.code).toBe('VALIDATION_ERROR');
    assertPlainUserMessage(outsideHoleRes.body);

    // Interior hole touching outer boundary edge -> 400
    const touchingHoleRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Touching Hole Zone',
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [75.1, 19.1],
              [75.2, 19.1],
              [75.2, 19.2],
              [75.1, 19.2],
              [75.1, 19.1],
            ],
            [
              [75.1, 19.12],
              [75.15, 19.12],
              [75.15, 19.17],
              [75.1, 19.17],
              [75.1, 19.12],
            ],
          ],
        },
      })
      .expect(400);
    expect(touchingHoleRes.body.code).toBe('VALIDATION_ERROR');
    assertPlainUserMessage(touchingHoleRes.body);

    // Extra property inside geoJsonPolygon -> 400
    await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Extra Key Zone',
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [75.1, 19.1],
              [75.2, 19.1],
              [75.2, 19.2],
              [75.1, 19.1],
            ],
          ],
          extra: 'smuggled',
        },
      })
      .expect(400);

    // Non-existent delivery boy -> 400 INVALID_REFERENCE
    const badDbRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Missing Boy Zone',
        assignedDeliveryBoyId: 'db_nonexistent_999',
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [75.1, 19.1],
              [75.2, 19.1],
              [75.2, 19.2],
              [75.1, 19.2],
              [75.1, 19.1],
            ],
          ],
        },
      })
      .expect(400);
    expect(badDbRes.body.code).toBe('INVALID_REFERENCE');
    assertPlainUserMessage(badDbRes.body);

    // Case-insensitive duplicate of seeded "Green Valley Zone" -> 409
    const dupRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: '  green valley zone ',
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [75.1, 19.1],
              [75.2, 19.1],
              [75.2, 19.2],
              [75.1, 19.2],
              [75.1, 19.1],
            ],
          ],
        },
      })
      .expect(409);
    expect(dupRes.body.code).toBe('RESOURCE_CONFLICT');
    assertPlainUserMessage(dupRes.body);

    // Test-point invalid types (empty string / boolean / missing) -> 400
    await request(ctx.app.getHttpServer())
      .post('/api/v1/zones/test-point')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ latitude: '', longitude: 73.85 })
      .expect(400);
    await request(ctx.app.getHttpServer())
      .post('/api/v1/zones/test-point')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ latitude: false, longitude: 73.85 })
      .expect(400);
  });

  it('performs full CRUD, priority/hole/edge matching, auth/register auto-assignment, and AuditLog checks', async () => {
    const suffix = Date.now().toString().slice(-6);

    // Create a dedicated delivery boy for this test zone
    const dbRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/delivery-boys')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: `Zone Boy ${suffix}`,
        phone: `+919611${suffix}`,
        password: 'Delivery@12345',
      })
      .expect(201);
    const boyId = dbRes.body.id as string;
    createdDeliveryBoyIds.push(boyId);
    createdUserIds.push(dbRes.body.userId as string);

    // Create base zone with interior hole and low priority
    const baseZoneRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Test Base Zone ${suffix}`,
        color: '#0E7A3E',
        assignedDeliveryBoyId: 'db_boy_02',
        priority: 5,
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [76.0, 20.0],
              [76.1, 20.0],
              [76.1, 20.1],
              [76.0, 20.1],
              [76.0, 20.0],
            ],
            [
              [76.04, 20.04],
              [76.06, 20.04],
              [76.06, 20.06],
              [76.04, 20.06],
              [76.04, 20.04],
            ],
          ],
        },
      })
      .expect(201);
    const baseZoneId = baseZoneRes.body.id as string;
    createdZoneIds.push(baseZoneId);
    expect(baseZoneRes.body.minLat).toBe(20.0);
    expect(baseZoneRes.body.maxLat).toBe(20.1);
    expect(baseZoneRes.body.minLng).toBe(76.0);
    expect(baseZoneRes.body.maxLng).toBe(76.1);

    // Higher-priority overlapping sub-zone assigned to boyId
    const highZoneRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Test High Priority ${suffix}`,
        color: '#C88A2B',
        assignedDeliveryBoyId: boyId,
        priority: 20,
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [76.01, 20.01],
              [76.03, 20.01],
              [76.03, 20.03],
              [76.01, 20.03],
              [76.01, 20.01],
            ],
          ],
        },
      })
      .expect(201);
    const highZoneId = highZoneRes.body.id as string;
    createdZoneIds.push(highZoneId);

    // Point inside overlapping sub-zone matches high-priority zone
    const overlapTest = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones/test-point')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ latitude: 20.02, longitude: 76.02 })
      .expect(200);
    expect(overlapTest.body.matched).toBe(true);
    expect(overlapTest.body.zone.zoneId).toBe(highZoneId);
    expect(overlapTest.body.zone.assignedDeliveryBoyId).toBe(boyId);

    // Point on boundary edge of base zone matches base zone
    const edgeTest = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones/test-point')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ latitude: 20.0, longitude: 76.05 })
      .expect(200);
    expect(edgeTest.body.matched).toBe(true);
    expect(edgeTest.body.zone.zoneId).toBe(baseZoneId);

    // Point inside interior hole returns matched: false
    const holeTest = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones/test-point')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ latitude: 20.05, longitude: 76.05 })
      .expect(200);
    expect(holeTest.body.matched).toBe(false);
    expect(holeTest.body.zone).toBeNull();

    // Multi-hole polygon with two disjoint strictly-interior holes succeeds & excludes both holes
    const multiHoleRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Multi Hole Zone ${suffix}`,
        color: '#0E7A3E',
        assignedDeliveryBoyId: 'db_boy_02',
        priority: 10,
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [77.0, 21.0],
              [77.1, 21.0],
              [77.1, 21.1],
              [77.0, 21.1],
              [77.0, 21.0],
            ],
            [
              [77.01, 21.01],
              [77.04, 21.01],
              [77.04, 21.04],
              [77.01, 21.04],
              [77.01, 21.01],
            ],
            [
              [77.06, 21.06],
              [77.09, 21.06],
              [77.09, 21.09],
              [77.06, 21.09],
              [77.06, 21.06],
            ],
          ],
        },
      })
      .expect(201);
    const multiHoleZoneId = multiHoleRes.body.id as string;
    createdZoneIds.push(multiHoleZoneId);

    const inMultiHole1 = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones/test-point')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ latitude: 21.025, longitude: 77.025 })
      .expect(200);
    expect(inMultiHole1.body.matched).toBe(false);

    const inMultiHole2 = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones/test-point')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ latitude: 21.075, longitude: 77.075 })
      .expect(200);
    expect(inMultiHole2.body.matched).toBe(false);

    const inMultiZoneBody = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones/test-point')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ latitude: 21.05, longitude: 77.05 })
      .expect(200);
    expect(inMultiZoneBody.body.matched).toBe(true);
    expect(inMultiZoneBody.body.zone.zoneId).toBe(multiHoleZoneId);

    // Consumer self-registration inside highZone auto-assigns zone & delivery boy
    await clearRateLimitKeys(ctx.redis);
    const regRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Zone Auto Customer',
        phone: `+919622${suffix}`,
        password: 'StrongPassword@1',
        addressLine: '12 Organic Lane, High Zone',
        latitude: 20.02,
        longitude: 76.02,
        clientType: 'mobile',
      })
      .expect(201);
    createdUserIds.push(regRes.body.user.id as string);
    expect(regRes.body.user.customerProfile.zoneId).toBe(highZoneId);
    expect(regRes.body.user.customerProfile.assignedDeliveryBoyId).toBe(boyId);

    // PATCH with explicit null on non-nullable name -> 400
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/zones/${highZoneId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: null })
      .expect(400);

    // Deactivate delivery boy -> zone match keeps zoneId but returns assignedDeliveryBoyId: null
    await request(ctx.app.getHttpServer())
      .patch(`/api/v1/delivery-boys/${boyId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false })
      .expect(200);

    const inactiveBoyTest = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones/test-point')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ latitude: 20.02, longitude: 76.02 })
      .expect(200);
    expect(inactiveBoyTest.body.matched).toBe(true);
    expect(inactiveBoyTest.body.zone.zoneId).toBe(highZoneId);
    expect(inactiveBoyTest.body.zone.assignedDeliveryBoyId).toBeNull();

    // Soft-delete highZone -> point now falls back to baseZoneId
    await request(ctx.app.getHttpServer())
      .delete(`/api/v1/zones/${highZoneId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const afterDeleteTest = await request(ctx.app.getHttpServer())
      .post('/api/v1/zones/test-point')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ latitude: 20.02, longitude: 76.02 })
      .expect(200);
    expect(afterDeleteTest.body.matched).toBe(true);
    expect(afterDeleteTest.body.zone.zoneId).toBe(baseZoneId);

    await request(ctx.app.getHttpServer())
      .get(`/api/v1/zones/${highZoneId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);

    // Verify AuditLog captured ZONE_CREATED & ZONE_DELETED
    const logs = await ctx.prisma.auditLog.findMany({
      where: { entityId: highZoneId },
      select: { action: true },
    });
    const actions = logs.map((l) => l.action);
    expect(actions).toContain('ZONE_CREATED');
    expect(actions).toContain('ZONE_DELETED');
  });
});
