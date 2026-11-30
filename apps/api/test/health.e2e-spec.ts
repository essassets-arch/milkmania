import request from 'supertest';
import { createTestApp, TestContext } from './helpers/test-app.helper';

describe('Health Endpoints (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('GET /api/v1/health returns 200 ok', async () => {
    const res = await request(ctx.app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);

    expect(res.body).toMatchObject({
      status: 'ok',
      service: 'milkmania-api',
    });
    expect(typeof res.body.timestamp).toBe('string');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('GET /api/v1/health/ready returns 200 ready with postgres & redis up', async () => {
    const res = await request(ctx.app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200);

    expect(res.body).toMatchObject({
      status: 'ready',
      checks: {
        postgres: 'up',
        database: 'up',
        redis: 'up',
      },
    });
  });

  it('GET /api/v1/health/ready returns 503 standardized envelope when redis fails', async () => {
    const spy = jest
      .spyOn(ctx.redis, 'ping')
      .mockRejectedValueOnce(new Error('redis://secret:password@host:6379 down'));

    try {
      const res = await request(ctx.app.getHttpServer())
        .get('/api/v1/health/ready')
        .expect(503);

      expect(res.body).toMatchObject({
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
      });
      expect(typeof res.body.userMessage).toBe('string');
      expect(typeof res.body.requestId).toBe('string');
      expect(JSON.stringify(res.body)).not.toContain('secret');
      expect(JSON.stringify(res.body)).not.toContain('redis://');
    } finally {
      spy.mockRestore();
    }
  });
});
