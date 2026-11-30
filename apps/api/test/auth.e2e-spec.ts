import request from 'supertest';
import {
  clearRateLimitKeys,
  createTestApp,
  extractCookieHeader,
  extractCookieValue,
  TestContext,
} from './helpers/test-app.helper';

describe('Auth, RBAC, CSRF, Refresh Rotation & Rate Limit (e2e)', () => {
  let ctx: TestContext;
  const createdPhones: string[] = [];

  beforeAll(async () => {
    ctx = await createTestApp();
    await clearRateLimitKeys(ctx.redis);
  });

  afterAll(async () => {
    if (createdPhones.length > 0) {
      const users = await ctx.prisma.user.findMany({
        where: { phone: { in: createdPhones } },
        select: { id: true },
      });
      const userIds = users.map((u) => u.id);
      if (userIds.length > 0) {
        await ctx.prisma.auditLog.deleteMany({
          where: { actorUserId: { in: userIds } },
        });
        await ctx.prisma.customerProfile.deleteMany({
          where: { userId: { in: userIds } },
        });
        await ctx.prisma.userSession.deleteMany({
          where: { userId: { in: userIds } },
        });
        await ctx.prisma.user.deleteMany({
          where: { id: { in: userIds } },
        });
      }
    }
    await clearRateLimitKeys(ctx.redis);
    await ctx.app.close();
  });

  it('supports 4-role dual-client login (web cookies+CSRF & mobile bearer)', async () => {
    const accounts = [
      {
        identifier: 'admin@organichills.in',
        password: process.env.SEED_ADMIN_PASSWORD || 'Admin@12345',
        role: 'SUPER_ADMIN',
      },
      {
        identifier: 'finance@organichills.in',
        password: process.env.SEED_FINANCE_PASSWORD || 'Finance@12345',
        role: 'FINANCE',
      },
      {
        identifier: 'ramesh@organichills.in',
        password: process.env.SEED_DELIVERY_PASSWORD || 'Delivery@12345',
        role: 'DELIVERY_BOY',
      },
      {
        identifier: 'anita@organichills.in',
        password: process.env.SEED_CONSUMER_PASSWORD || 'Consumer@12345',
        role: 'CONSUMER',
      },
    ];

    for (const acc of accounts) {
      // Mobile login
      const mobRes = await request(ctx.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          identifier: acc.identifier,
          password: acc.password,
          clientType: 'mobile',
        })
        .expect(200);

      expect(mobRes.headers['set-cookie']).toBeUndefined();
      expect(mobRes.body.user.role).toBe(acc.role);
      expect(mobRes.body.user.passwordHash).toBeUndefined();
      expect(typeof mobRes.body.accessToken).toBe('string');
      expect(typeof mobRes.body.refreshToken).toBe('string');

      const meMob = await request(ctx.app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${mobRes.body.accessToken}`)
        .expect(200);
      expect(meMob.body.user.role).toBe(acc.role);

      // Web login
      const webRes = await request(ctx.app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('Origin', 'http://localhost:3000')
        .send({
          identifier: acc.identifier,
          password: acc.password,
          clientType: 'web',
        })
        .expect(200);

      expect(webRes.body.accessToken).toBeUndefined();
      expect(webRes.body.refreshToken).toBeUndefined();
      expect(typeof webRes.body.csrfToken).toBe('string');
      const setCookies = webRes.headers['set-cookie'];
      expect(extractCookieValue(setCookies, 'mm_access_token')).toBeDefined();
      expect(extractCookieValue(setCookies, 'mm_refresh_token')).toBeDefined();
      expect(extractCookieValue(setCookies, 'mm_csrf')).toBeDefined();

      const cookieHeader = extractCookieHeader(setCookies);
      const meWeb = await request(ctx.app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', cookieHeader)
        .expect(200);
      expect(meWeb.body.user.role).toBe(acc.role);
    }
  });

  it('enforces anti-enumeration identical 401 on unknown user & wrong password', async () => {
    const unknownRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: 'nobody@organichills.in',
        password: 'WrongPassword123',
        clientType: 'mobile',
      })
      .expect(401);

    const badPassRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: 'anita@organichills.in',
        password: 'WrongPassword123',
        clientType: 'mobile',
      })
      .expect(401);

    expect(unknownRes.body.code).toBe('AUTH_INVALID_CREDENTIALS');
    expect(badPassRes.body.code).toBe('AUTH_INVALID_CREDENTIALS');
    expect(unknownRes.body.userMessage).toBe(badPassRes.body.userMessage);
  });

  it('enforces CSRF Origin and X-CSRF-Token on cookie-authenticated mutations', async () => {
    const csrfRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/auth/csrf')
      .expect(200);
    expect(typeof csrfRes.body.csrfToken).toBe('string');

    const loginRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({
        identifier: 'admin@organichills.in',
        password: process.env.SEED_ADMIN_PASSWORD || 'Admin@12345',
        clientType: 'web',
      })
      .expect(200);

    const cookieHeader = extractCookieHeader(loginRes.headers['set-cookie']);
    const csrfToken = loginRes.body.csrfToken as string;

    // Missing CSRF token
    const missingCsrf = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', cookieHeader)
      .expect(403);
    expect(missingCsrf.body.code).toBe('CSRF_INVALID');

    // Disallowed Origin
    const badOrigin = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Origin', 'https://evil.example')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrfToken)
      .expect(403);
    expect(badOrigin.body.code).toBe('CSRF_INVALID');

    // Valid Origin + CSRF token succeeds
    const validLogout = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrfToken)
      .expect(200);
    expect(validLogout.body).toEqual({ ok: true });

    // Reusing access cookie after logout is rejected 401
    await request(ctx.app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', cookieHeader)
      .expect(401);
  });

  it('rotates refresh tokens and revokes entire family on replay', async () => {
    const loginRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: 'anita@organichills.in',
        password: process.env.SEED_CONSUMER_PASSWORD || 'Consumer@12345',
        clientType: 'mobile',
      })
      .expect(200);

    const t1 = loginRes.body.refreshToken as string;

    // Rotate T1 -> T2
    const rotRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: t1 })
      .expect(200);

    const t2 = rotRes.body.refreshToken as string;
    expect(typeof t2).toBe('string');
    expect(t2).not.toBe(t1);

    // Replay T1 -> 401 TOKEN_REUSED & revokes family
    const replayRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: t1 })
      .expect(401);
    expect(replayRes.body.code).toBe('TOKEN_REUSED');

    // T2 is now also revoked!
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: t2 })
      .expect(401);

    const auditEntry = await ctx.prisma.auditLog.findFirst({
      where: { action: 'AUTH_REFRESH_REUSE_DETECTED' },
      orderBy: { createdAt: 'desc' },
    });
    expect(auditEntry).not.toBeNull();
  });

  it('revokes entire token family on 2-way concurrent refresh race', async () => {
    const loginRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: 'anita@organichills.in',
        password: process.env.SEED_CONSUMER_PASSWORD || 'Consumer@12345',
        clientType: 'mobile',
      })
      .expect(200);

    const t1 = loginRes.body.refreshToken as string;
    const t1Hash = (await import('node:crypto'))
      .createHash('sha256')
      .update(t1)
      .digest('hex');
    const initialSession = await ctx.prisma.userSession.findUnique({
      where: { refreshTokenHash: t1Hash },
    });
    expect(initialSession).not.toBeNull();
    const familyId = initialSession!.familyId;

    const [r1, r2] = await Promise.all([
      request(ctx.app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: t1 }),
      request(ctx.app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: t1 }),
    ]);

    const sorted = [r1, r2].sort((a, b) => a.status - b.status);
    const winner = sorted[0]!;
    const loser = sorted[1]!;

    expect(winner.status).toBe(200);
    expect(loser.status).toBe(401);
    expect(loser.body.code).toBe('TOKEN_REUSED');

    const t2 = winner.body.refreshToken as string;
    const accessToken2 = winner.body.accessToken as string;
    expect(typeof t2).toBe('string');
    expect(typeof accessToken2).toBe('string');

    // Follow-up refresh with winner's T2 MUST fail with 401 TOKEN_REUSED
    const followUpRefresh = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: t2 })
      .expect(401);
    expect(followUpRefresh.body.code).toBe('TOKEN_REUSED');

    // Winner's access token MUST also be rejected (401)
    await request(ctx.app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken2}`)
      .expect(401);

    // Every session in the family must be revoked
    const familySessions = await ctx.prisma.userSession.findMany({
      where: { familyId },
    });
    expect(familySessions.length).toBeGreaterThanOrEqual(2);
    expect(familySessions.every((s) => s.revokedAt !== null)).toBe(true);

    // AuditLog must record AUTH_REFRESH_REUSE_DETECTED for this family
    const auditEntry = await ctx.prisma.auditLog.findFirst({
      where: {
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        entityId: initialSession!.id,
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(auditEntry).not.toBeNull();
  });

  it('returns plain-language 413/400/404 envelopes with real requestId for oversized, malformed JSON & unmapped routes', async () => {
    const oversizedPayload = {
      identifier: 'anita@organichills.in',
      password: 'x'.repeat(80 * 1024),
    };
    const res413 = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send(oversizedPayload)
      .expect(413);
    expect(res413.body.code).toBe('PAYLOAD_TOO_LARGE');
    expect(res413.body.requestId).toMatch(/^req_/);
    expect(res413.body.userMessage).toBe(
      'The submitted request is too large. Please shorten it and try again.',
    );

    const res400 = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad json')
      .expect(400);
    expect(res400.body.code).toBe('VALIDATION_ERROR');
    expect(res400.body.requestId).toMatch(/^req_/);
    expect(res400.body.userMessage).toBe(
      'Please check the highlighted details and try again.',
    );
    expect(res400.body.userMessage).not.toMatch(/syntaxerror|expected|json/i);

    const loginRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: 'anita@organichills.in',
        password: process.env.SEED_CONSUMER_PASSWORD || 'Consumer@12345',
        clientType: 'mobile',
      })
      .expect(200);

    const res404 = await request(ctx.app.getHttpServer())
      .get('/api/v1/nonexistent-route-check')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`)
      .expect(404);
    expect(res404.body.code).toBe('NOT_FOUND');
    expect(res404.body.userMessage).toBe(
      'We could not find what you were looking for.',
    );
    expect(res404.body.userMessage).not.toContain('Cannot GET');
  });

  it('registers consumer with zone auto-assignment, rejects duplicate & forbidden fields', async () => {
    const suffix = Date.now().toString().slice(-6);
    const phoneIn = `+919811${suffix}`;
    const phoneOut = `+919822${suffix}`;
    createdPhones.push(phoneIn, phoneOut);

    // Inside Green Valley Zone (18.51..18.54, 73.84..73.87)
    const regIn = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Meera Kulkarni',
        phone: phoneIn,
        email: `meera.${suffix}@organichills.in`,
        password: 'StrongPassword@1',
        address: 'Plot 12, Green Valley Road',
        latitude: 18.52,
        longitude: 73.85,
        clientType: 'mobile',
      })
      .expect(201);

    expect(regIn.body.user.role).toBe('CONSUMER');
    expect(regIn.body.user.customerProfile.zoneId).toBeDefined();
    expect(regIn.body.user.customerProfile.zoneId).not.toBeNull();
    expect(regIn.body.user.customerProfile.assignedDeliveryBoyId).not.toBeNull();

    // Outside any zone -> null zoneId safely (also verifies PROJECT.md { name, address } fields)
    const regOut = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Vikram Joshi',
        phone: phoneOut,
        password: 'StrongPassword@1',
        address: 'House 8, Outer Ring Road',
        latitude: 19.0,
        longitude: 74.5,
      })
      .expect(201);
    expect(regOut.body.user.fullName).toBe('Vikram Joshi');
    expect(regOut.body.user.customerProfile.zoneId).toBeNull();

    // Duplicate phone -> 409
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Duplicate User',
        phone: phoneIn,
        password: 'StrongPassword@1',
        address: 'Some valid address line',
      })
      .expect(409);

    // Mass-assignment attempt (role: SUPER_ADMIN) -> 400
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Hacker User',
        phone: `+919833${suffix}`,
        password: 'StrongPassword@1',
        address: 'Some valid address line',
        role: 'SUPER_ADMIN',
      })
      .expect(400);

    // Weak password < 10 chars -> 400
    await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Short Pass',
        phone: `+919844${suffix}`,
        password: 'short',
        address: 'Some valid address line',
      })
      .expect(400);

    // Whitespace-only name / address on register & whitespace-only identifier on login -> 400 VALIDATION_ERROR
    await clearRateLimitKeys(ctx.redis);
    const blankRegName = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: '   ',
        phone: `+919845${suffix}`,
        password: 'StrongPassword@1',
        address: 'Some valid address line',
      })
      .expect(400);
    expect(blankRegName.body.code).toBe('VALIDATION_ERROR');

    const blankRegAddr = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Valid Name',
        phone: `+919846${suffix}`,
        password: 'StrongPassword@1',
        addressLine: '     ',
      })
      .expect(400);
    expect(blankRegAddr.body.code).toBe('VALIDATION_ERROR');

    // Reject punctuation-only phone, whitespace-only password, paired-with-null or empty/boolean coordinates -> 400 VALIDATION_ERROR,
    // while explicit latitude: null, longitude: null succeeds (201) and stores null
    await clearRateLimitKeys(ctx.redis);
    const punctPhoneReg = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Punct Phone User',
        phone: '----------',
        password: 'StrongPassword@1',
        address: 'Some valid address line',
      })
      .expect(400);
    expect(punctPhoneReg.body.code).toBe('VALIDATION_ERROR');

    const blankPassReg = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Blank Pass User',
        phone: `+919849${suffix}`,
        password: '          ',
        address: 'Some valid address line',
      })
      .expect(400);
    expect(blankPassReg.body.code).toBe('VALIDATION_ERROR');

    const nullCoordReg = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Null Coord User',
        phone: `+919847${suffix}`,
        password: 'StrongPassword@1',
        address: 'Some valid address line',
        latitude: 18.52,
        longitude: null,
      })
      .expect(400);
    expect(nullCoordReg.body.code).toBe('VALIDATION_ERROR');

    const emptyCoordReg = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Empty Coord User',
        phone: `+919848${suffix}`,
        password: 'StrongPassword@1',
        address: 'Some valid address line',
        latitude: '',
        longitude: '',
      })
      .expect(400);
    expect(emptyCoordReg.body.code).toBe('VALIDATION_ERROR');
    const emptyCoordFields = (
      emptyCoordReg.body.details as Array<{ field: string }>
    ).map((d) => d.field);
    expect(emptyCoordFields).toContain('latitude');
    expect(emptyCoordFields).toContain('longitude');

    const boolCoordReg = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Bool Coord User',
        phone: `+919850${suffix}`,
        password: 'StrongPassword@1',
        address: 'Some valid address line',
        latitude: false,
        longitude: true,
      })
      .expect(400);
    expect(boolCoordReg.body.code).toBe('VALIDATION_ERROR');
    const boolCoordFields = (
      boolCoordReg.body.details as Array<{ field: string }>
    ).map((d) => d.field);
    expect(boolCoordFields).toContain('latitude');
    expect(boolCoordFields).toContain('longitude');

    await clearRateLimitKeys(ctx.redis);
    const phoneBothNull = `+919851${suffix}`;
    createdPhones.push(phoneBothNull);
    const bothNullCoordReg = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Both Null Coord User',
        phone: phoneBothNull,
        password: 'StrongPassword@1',
        address: 'Some valid address line',
        latitude: null,
        longitude: null,
      })
      .expect(201);
    expect(bothNullCoordReg.body.user.customerProfile.latitude).toBeNull();
    expect(bothNullCoordReg.body.user.customerProfile.longitude).toBeNull();
    expect(bothNullCoordReg.body.user.customerProfile.zoneId).toBeNull();

    const blankLoginIdent = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: '   ',
        password: 'StrongPassword@1',
        clientType: 'mobile',
      })
      .expect(400);
    expect(blankLoginIdent.body.code).toBe('VALIDATION_ERROR');
  });

  it('uses in-memory fallback / fails closed cleanly on login lockout lookup when Redis is unavailable', async () => {
    await clearRateLimitKeys(ctx.redis);

    // Simulate Redis .get() throwing while RATE_LIMIT_FAIL_MODE=closed_auth
    const getSpy = jest
      .spyOn(ctx.redis.loginFailIpIdentLimiter, 'get')
      .mockRejectedValue(new Error('Redis connection is closed'));
    const identGetSpy = jest
      .spyOn(ctx.redis.loginFailIdentLimiter, 'get')
      .mockRejectedValue(new Error('Redis connection is closed'));

    const memIpIdent = (
      ctx.redis.loginFailIpIdentLimiter as unknown as {
        insuranceLimiter?: {
          consume: (k: string, p: number) => Promise<unknown>;
          delete: (k: string) => Promise<unknown>;
        };
      }
    ).insuranceLimiter!;

    try {
      // Populate in-memory insuranceLimiter for this ip+ident key directly via consumeLoginFailure fallback
      await memIpIdent.delete('127.0.0.1:anita@organichills.in');
      for (let i = 0; i < 5; i += 1) {
        await memIpIdent
          .consume('127.0.0.1:anita@organichills.in', 1)
          .catch(() => undefined);
      }

      const blockedRes = await request(ctx.app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          identifier: 'anita@organichills.in',
          password: 'BadPassword123',
          clientType: 'mobile',
        })
        .expect(429);
      expect(blockedRes.body.code).toBe('RATE_LIMITED');
    } finally {
      await memIpIdent
        .delete('127.0.0.1:anita@organichills.in')
        .catch(() => undefined);
      getSpy.mockRestore();
      identGetSpy.mockRestore();
    }

    // Also verify checkBlockedOrThrow throws 503 SERVICE_UNAVAILABLE on limiter without insuranceLimiter when Redis fails
    const noInsuranceSpy = jest
      .spyOn(ctx.redis.apiPublicIpLimiter, 'get')
      .mockRejectedValueOnce(new Error('Redis down'));
    try {
      await expect(
        ctx.redis.checkBlockedOrThrow(ctx.redis.apiPublicIpLimiter, '127.0.0.1', false),
      ).rejects.toMatchObject({ status: 503 });
    } finally {
      noInsuranceSpy.mockRestore();
    }
  });

  it('enforces Redis 429 rate limit after 5 failed logins and blocks X-Forwarded-For spoof', async () => {
    await clearRateLimitKeys(ctx.redis);

    const targetEmail = 'anita@organichills.in';
    for (let i = 0; i < 5; i += 1) {
      await request(ctx.app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', `203.0.113.${i + 10}`)
        .send({
          identifier: targetEmail,
          password: 'BadPassword123',
          clientType: 'mobile',
        })
        .expect(401);
    }

    // 6th attempt with spoofed X-Forwarded-For still gets 429 because TRUST_PROXY_HOPS=0
    const blockedRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', '198.51.100.99')
      .send({
        identifier: targetEmail,
        password: 'BadPassword123',
        clientType: 'mobile',
      })
      .expect(429);

    expect(blockedRes.body.code).toBe('RATE_LIMITED');
    expect(blockedRes.headers['retry-after']).toBeDefined();
    expect(blockedRes.headers['x-ratelimit-limit']).toBeDefined();
    expect(blockedRes.headers['x-ratelimit-remaining']).toBe('0');
    expect(blockedRes.headers['x-ratelimit-reset']).toBeDefined();
  });
});
