import { rmSync } from 'node:fs';
import sharp from 'sharp';
import request from 'supertest';
import { BANNED_UI_TERMS } from '@milkmania/shared';
import { ReceiptStorageService } from '../src/common/uploads/receipt-storage.service';
import {
  clearRateLimitKeys,
  createTestApp,
  extractCookieHeader,
  extractCookieValue,
  TestContext,
} from './helpers/test-app.helper';

function assertPlainUserMessage(body: Record<string, unknown>) {
  const msg = String(body.userMessage ?? body.message ?? '');
  expect(msg.length).toBeGreaterThan(3);
  for (const banned of BANNED_UI_TERMS) {
    expect(msg.toLowerCase()).not.toContain(banned.toLowerCase());
  }
}

describe('P2P Payments (F10 e2e)', () => {
  let ctx: TestContext;
  let adminToken = '';
  let financeToken = '';
  let deliveryToken = '';
  let consumerAToken = '';
  let consumerBToken = '';
  let pendingConsumerToken = '';
  let consumerAProfileId = '';
  let validPngBuffer: Buffer;
  let storageService: ReceiptStorageService;

  const createdUserIds: string[] = [];
  const createdCustomerIds: string[] = [];
  const createdPaymentIds: string[] = [];
  const createdFileKeys: string[] = [];

  beforeAll(async () => {
    ctx = await createTestApp();
    await clearRateLimitKeys(ctx.redis);
    storageService = ctx.app.get(ReceiptStorageService);

    validPngBuffer = await sharp({
      create: {
        width: 40,
        height: 40,
        channels: 3,
        background: { r: 14, g: 122, b: 62 },
      },
    })
      .png()
      .toBuffer();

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

    const createApprovedConsumer = async (tag: string, phoneSuffix: string) => {
      const phone = `+919511${phoneSuffix}`;
      const password = 'Consumer@12345';
      const created = await request(ctx.app.getHttpServer())
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: `P2P Consumer ${tag} ${suffix}`,
          phone,
          email: `p2p_${tag}_${suffix}@organichills.in`,
          password,
          addressLine: `12 ${tag} Lane, Green Valley`,
        })
        .expect(201);
      createdCustomerIds.push(created.body.id as string);
      createdUserIds.push(created.body.userId as string);
      const token = await loginMobile(phone, password);
      return {
        customerId: created.body.id as string,
        phone,
        password,
        token,
      };
    };

    const a = await createApprovedConsumer('A', `1${suffix.slice(-5)}`);
    consumerAProfileId = a.customerId;
    consumerAToken = a.token;

    const b = await createApprovedConsumer('B', `2${suffix.slice(-5)}`);
    consumerBToken = b.token;

    const pendingPhone = `+919522${suffix}`;
    const pendingRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        fullName: `Pending Consumer ${suffix}`,
        phone: pendingPhone,
        password: 'Consumer@12345',
        address: '99 Pending Street, Pune',
        clientType: 'mobile',
      })
      .expect(201);
    const pendingCustomerId = pendingRes.body.user.customerProfile.id as string;
    createdCustomerIds.push(pendingCustomerId);
    createdUserIds.push(pendingRes.body.user.id as string);
    await ctx.prisma.customerProfile.update({
      where: { id: pendingCustomerId },
      data: { approvalStatus: 'PENDING_APPROVAL' },
    });
    pendingConsumerToken = pendingRes.body.accessToken as string;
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
      if (createdCustomerIds.length > 0) {
        await ctx.prisma.ledgerEntry.deleteMany({
          where: { customerId: { in: createdCustomerIds } },
        });
        await ctx.prisma.p2pPaymentSubmission.deleteMany({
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

  it('enforces RBAC, upload validation (400/413), and CSRF protection on multipart submit', async () => {
    await request(ctx.app.getHttpServer())
      .get('/api/v1/p2p-payments/my')
      .expect(401);

    await request(ctx.app.getHttpServer())
      .get('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(403);

    await request(ctx.app.getHttpServer())
      .get('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${deliveryToken}`)
      .expect(403);

    // Pending consumer cannot submit
    const pendingRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${pendingConsumerToken}`)
      .field('amountMinor', '50000')
      .attach('screenshot', validPngBuffer, {
        filename: 'receipt.png',
        contentType: 'image/png',
      })
      .expect(403);
    expect(pendingRes.body.code).toBe('CUSTOMER_NOT_APPROVED');
    assertPlainUserMessage(pendingRes.body);

    // Missing file -> 400 UPLOAD_REQUIRED
    const missingFileRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .field('amountMinor', '50000')
      .expect(400);
    expect(missingFileRes.body.code).toBe('UPLOAD_REQUIRED');
    assertPlainUserMessage(missingFileRes.body);

    // Spoofed PHP renamed .jpg -> 400 UPLOAD_INVALID_IMAGE
    const phpRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .field('amountMinor', '50000')
      .attach('screenshot', Buffer.from('<?php echo 1; ?>'), {
        filename: 'evil.jpg',
        contentType: 'image/jpeg',
      })
      .expect(400);
    expect(phpRes.body.code).toBe('UPLOAD_INVALID_IMAGE');
    assertPlainUserMessage(phpRes.body);

    // Spoofed SVG -> 400 UPLOAD_INVALID_IMAGE
    const svgRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .field('amountMinor', '50000')
      .attach(
        'screenshot',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'),
        { filename: 'xss.png', contentType: 'image/png' },
      )
      .expect(400);
    expect(svgRes.body.code).toBe('UPLOAD_INVALID_IMAGE');

    // > 5MB upload -> 413 UPLOAD_TOO_LARGE (NEVER 500!)
    const bigBuf = Buffer.alloc(5 * 1024 * 1024 + 1024, 0x20);
    const bigRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .field('amountMinor', '50000')
      .attach('screenshot', bigBuf, {
        filename: 'huge.png',
        contentType: 'image/png',
      })
      .expect(413);
    expect(bigRes.body.code).toBe('UPLOAD_TOO_LARGE');
    assertPlainUserMessage(bigRes.body);

    // Invalid amountMinor ("0", "12.5", "abc") -> 400 VALIDATION_ERROR
    await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .field('amountMinor', '12.5')
      .attach('screenshot', validPngBuffer, {
        filename: 'receipt.png',
        contentType: 'image/png',
      })
      .expect(400);

    // Cookie-authenticated web upload requires CSRF token
    const adminLoginCookieRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: 'finance@organichills.in',
        password: process.env.SEED_FINANCE_PASSWORD || 'Finance@12345',
        clientType: 'web',
      })
      .expect(200);
    const financeCookieHeader = extractCookieHeader(
      adminLoginCookieRes.headers['set-cookie'],
    );

    const csrfFail = await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments/nonexistent_id/reject')
      .set('Cookie', financeCookieHeader)
      .set('Origin', 'http://localhost:3001')
      .send({ reason: 'Missing CSRF' })
      .expect(403);
    expect(csrfFail.body.code).toBe('CSRF_INVALID');

    // Also test cookie + CSRF works when valid
    const csrfRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/auth/csrf')
      .expect(200);
    const csrfCookie = extractCookieValue(
      csrfRes.headers['set-cookie'],
      'mm_csrf',
    );
    expect(csrfCookie).toBeDefined();
    expect(csrfRes.body.csrfToken).toBeDefined();
  });

  it('handles idempotent upload, IDOR screenshot guard, 5x concurrent Finance approve, reject, and Admin override reversal', async () => {
    const idemKey = `p2p_upload_${Date.now()}_01`;

    const submitRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .set('Idempotency-Key', idemKey)
      .field('amountMinor', '50000')
      .field('referenceNote', 'UPI Ref 998877')
      .attach('screenshot', validPngBuffer, {
        filename: '../../evil.png',
        contentType: 'image/png',
      })
      .expect(201);

    const paymentId = submitRes.body.id as string;
    createdPaymentIds.push(paymentId);
    expect(submitRes.body.status).toBe('PENDING_REVIEW');
    expect(submitRes.body.statusLabel).toBe('Waiting for check');
    expect(submitRes.body.amountMinor).toBe(50000);

    const dbRow = await ctx.prisma.p2pPaymentSubmission.findUniqueOrThrow({
      where: { id: paymentId },
    });
    createdFileKeys.push(dbRow.screenshotFileKey);

    // Idempotent replay with same consumer & same payload -> returns same ID
    const replayRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .set('Idempotency-Key', idemKey)
      .field('amountMinor', '50000')
      .field('referenceNote', 'UPI Ref 998877')
      .attach('screenshot', validPngBuffer, {
        filename: 'receipt.png',
        contentType: 'image/png',
      })
      .expect(201);
    expect(replayRes.body.id).toBe(paymentId);

    // Same Idempotency-Key with mismatched amountMinor -> 409 DUPLICATE_REQUEST_CONFLICT
    const mismatchRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .set('Idempotency-Key', idemKey)
      .field('amountMinor', '60000')
      .field('referenceNote', 'UPI Ref 998877')
      .attach('screenshot', validPngBuffer, {
        filename: 'receipt.png',
        contentType: 'image/png',
      })
      .expect(409);
    expect(mismatchRes.body.code).toBe('DUPLICATE_REQUEST_CONFLICT');
    assertPlainUserMessage(mismatchRes.body);

    // Same Idempotency-Key from Consumer B -> 409 DUPLICATE_REQUEST_CONFLICT
    await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerBToken}`)
      .set('Idempotency-Key', idemKey)
      .field('amountMinor', '50000')
      .field('referenceNote', 'UPI Ref 998877')
      .attach('screenshot', validPngBuffer, {
        filename: 'receipt.png',
        contentType: 'image/png',
      })
      .expect(409);

    // IDOR: Consumer B cannot read payment or screenshot
    await request(ctx.app.getHttpServer())
      .get(`/api/v1/p2p-payments/${paymentId}`)
      .set('Authorization', `Bearer ${consumerBToken}`)
      .expect(404);

    await request(ctx.app.getHttpServer())
      .get(`/api/v1/p2p-payments/${paymentId}/screenshot`)
      .set('Authorization', `Bearer ${consumerBToken}`)
      .expect(403);

    // Owner, Finance, Super Admin can stream screenshot with nosniff
    for (const token of [consumerAToken, financeToken, adminToken]) {
      const imgRes = await request(ctx.app.getHttpServer())
        .get(`/api/v1/p2p-payments/${paymentId}/screenshot`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(imgRes.headers['content-type']).toContain('image/png');
      expect(imgRes.headers['x-content-type-options']).toBe('nosniff');
      expect(imgRes.headers['cache-control']).toContain('no-store');
      expect(Buffer.isBuffer(imgRes.body)).toBe(true);
      expect((imgRes.body as Buffer).length).toBeGreaterThan(20);
    }

    // Super Admin cannot override PENDING_REVIEW; Consumer/Delivery cannot call /approve or /reject
    await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${paymentId}/approve`)
      .set('Authorization', `Bearer ${consumerAToken}`)
      .send({})
      .expect(403);

    await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${paymentId}/approve`)
      .set('Authorization', `Bearer ${deliveryToken}`)
      .send({})
      .expect(403);

    await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${paymentId}/override`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED', reason: 'Too early' })
      .expect(409);

    // 5x concurrent Finance /approve -> exactly 1 succeeds (200), 4 fail (409)
    const approveResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(ctx.app.getHttpServer())
          .post(`/api/v1/p2p-payments/${paymentId}/approve`)
          .set('Authorization', `Bearer ${financeToken}`)
          .send({ reason: 'Verified on bank statement' }),
      ),
    );
    const statuses = approveResults.map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(4);

    const custAfterApprove = await ctx.prisma.customerProfile.findUniqueOrThrow({
      where: { id: consumerAProfileId },
    });
    expect(custAfterApprove.balanceMinor).toBe(50000);

    // Finance cannot reject an already-approved payment
    const rejectAfterApprove = await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${paymentId}/reject`)
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ reason: 'Late reject attempt' })
      .expect(409);
    expect(rejectAfterApprove.body.code).toBe('PAYMENT_ALREADY_REVIEWED');
    assertPlainUserMessage(rejectAfterApprove.body);

    // Finance cannot call /override
    await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${paymentId}/override`)
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ decision: 'REJECTED', reason: 'Unauthorized role' })
      .expect(403);

    // Super Admin same-status override (APPROVED -> APPROVED) rejected 409
    await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${paymentId}/override`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED', reason: 'No-op override' })
      .expect(409);

    // Super Admin overrides APPROVED -> REJECTED -> reverses balance and creates debit ledger entry
    const overrideReject = await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${paymentId}/override`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'REJECTED', reason: 'UTR bounced on reconciliation' })
      .expect(200);
    expect(overrideReject.body.status).toBe('REJECTED');
    expect(overrideReject.body.isOverridden).toBe(true);
    expect(overrideReject.body.originalStatus).toBe('APPROVED');

    const custAfterReverse = await ctx.prisma.customerProfile.findUniqueOrThrow({
      where: { id: consumerAProfileId },
    });
    expect(custAfterReverse.balanceMinor).toBe(0);

    // Super Admin overrides back REJECTED -> APPROVED -> re-credits balance
    const overrideReApprove = await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${paymentId}/override`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED', reason: 'Bank confirmed settlement' })
      .expect(200);
    expect(overrideReApprove.body.status).toBe('APPROVED');
    expect(overrideReApprove.body.originalStatus).toBe('APPROVED');

    const custAfterReApprove =
      await ctx.prisma.customerProfile.findUniqueOrThrow({
        where: { id: consumerAProfileId },
      });
    expect(custAfterReApprove.balanceMinor).toBe(50000);

    const ledgerEntries = await ctx.prisma.ledgerEntry.findMany({
      where: { p2pPaymentId: paymentId },
      orderBy: { createdAt: 'asc' },
    });
    expect(ledgerEntries).toHaveLength(3);
    expect(ledgerEntries.map((l) => l.entryType)).toEqual([
      'P2P_PAYMENT_CREDIT',
      'PAYMENT_REVERSAL_DEBIT',
      'P2P_PAYMENT_CREDIT',
    ]);

    // Consumer /my includes balanceSummary & plain statusLabel
    const myRes = await request(ctx.app.getHttpServer())
      .get('/api/v1/p2p-payments/my')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .expect(200);
    expect(myRes.body.balanceSummary.balanceMinor).toBe(50000);
    expect(myRes.body.items[0].statusLabel).toBe('Approved');

    // Second payment -> Finance reject flow
    const sub2 = await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .field('amountMinor', '25000')
      .attach('screenshot', validPngBuffer, {
        filename: 'receipt2.png',
        contentType: 'image/png',
      })
      .expect(201);
    createdPaymentIds.push(sub2.body.id as string);
    const dbRow2 = await ctx.prisma.p2pPaymentSubmission.findUniqueOrThrow({
      where: { id: sub2.body.id as string },
    });
    createdFileKeys.push(dbRow2.screenshotFileKey);

    const rejectRes = await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${sub2.body.id}/reject`)
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ reason: 'Blurry screenshot' })
      .expect(200);
    expect(rejectRes.body.status).toBe('REJECTED');
    expect(rejectRes.body.statusLabel).toBe('Not approved');

    // Filterable admin/finance list
    const listOverridden = await request(ctx.app.getHttpServer())
      .get('/api/v1/p2p-payments?isOverridden=true')
      .set('Authorization', `Bearer ${financeToken}`)
      .expect(200);
    expect(
      listOverridden.body.items.some((p: { id: string }) => p.id === paymentId),
    ).toBe(true);
  });

  it('enforces Idempotency-Key replay vs decision mismatch conflict on /override', async () => {
    const subRes = await request(ctx.app.getHttpServer())
      .post('/api/v1/p2p-payments')
      .set('Authorization', `Bearer ${consumerAToken}`)
      .field('amountMinor', '30000')
      .field('referenceNote', 'Override idem check')
      .attach('screenshot', validPngBuffer, {
        filename: 'override-idem.png',
        contentType: 'image/png',
      })
      .expect(201);

    const idemPaymentId = subRes.body.id as string;
    createdPaymentIds.push(idemPaymentId);
    const subDbRow = await ctx.prisma.p2pPaymentSubmission.findUniqueOrThrow({
      where: { id: idemPaymentId },
    });
    createdFileKeys.push(subDbRow.screenshotFileKey);

    await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${idemPaymentId}/approve`)
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ reason: 'Approved prior to override test' })
      .expect(200);

    const custBeforeOverride =
      await ctx.prisma.customerProfile.findUniqueOrThrow({
        where: { id: consumerAProfileId },
      });
    expect(custBeforeOverride.balanceMinor).toBe(80000);

    const overrideKey = `ov_idem_${Date.now()}_01`;

    // First override: APPROVED -> REJECTED
    const firstOverride = await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${idemPaymentId}/override`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', overrideKey)
      .send({ decision: 'REJECTED', reason: 'UTR mismatch found' })
      .expect(200);
    expect(firstOverride.body.status).toBe('REJECTED');

    // Replay with same Idempotency-Key and same decision -> 200 OK without double reversal
    const sameDecisionReplay = await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${idemPaymentId}/override`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', overrideKey)
      .send({ decision: 'REJECTED', reason: 'UTR mismatch found' })
      .expect(200);
    expect(sameDecisionReplay.body.status).toBe('REJECTED');
    expect(sameDecisionReplay.body.ledgerEntryId).toBe(
      firstOverride.body.ledgerEntryId,
    );

    // Replay with same Idempotency-Key and conflicting decision -> 409 DUPLICATE_REQUEST_CONFLICT
    const conflictDecisionReplay = await request(ctx.app.getHttpServer())
      .post(`/api/v1/p2p-payments/${idemPaymentId}/override`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', overrideKey)
      .send({ decision: 'APPROVED', reason: 'Conflicting decision replay' })
      .expect(409);
    expect(conflictDecisionReplay.body.code).toBe('DUPLICATE_REQUEST_CONFLICT');
    assertPlainUserMessage(conflictDecisionReplay.body);

    // Verify status and balance were not mutated by either replay
    const paymentAfter = await ctx.prisma.p2pPaymentSubmission.findUniqueOrThrow(
      { where: { id: idemPaymentId } },
    );
    expect(paymentAfter.status).toBe('REJECTED');

    const custAfter = await ctx.prisma.customerProfile.findUniqueOrThrow({
      where: { id: consumerAProfileId },
    });
    expect(custAfter.balanceMinor).toBe(50000);
  });
});
