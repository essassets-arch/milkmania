import { BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PublicStoreService } from './public-store.service';

describe('PublicStoreService OTP login', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.WHATSAPP_CLOUD_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    delete process.env.OTP_STATIC_CODE;
    delete process.env.OTP_DISABLE_FALLBACK;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  function makeService(overrides?: {
    latestOtp?: Record<string, unknown> | null;
    existingUser?: Record<string, unknown> | null;
  }) {
    const prisma = {
      otpVerification: {
        create: jest.fn().mockResolvedValue({ id: 'otp_1' }),
        findFirst: jest.fn().mockResolvedValue(overrides?.latestOtp ?? null),
        update: jest.fn().mockResolvedValue({}),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue(overrides?.existingUser ?? null),
      },
      runInTransaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          user: {
            create: jest.fn().mockResolvedValue({
              id: 'user_new',
              role: UserRole.CONSUMER,
              fullName: 'Organic HILLS Customer',
              phone: '+919104082237',
            }),
          },
          customerProfile: {
            create: jest.fn().mockResolvedValue({ id: 'cp_new', addressLine: '' }),
          },
        }),
      ),
    };

    const authService = {
      issueSessionForUserId: jest.fn().mockResolvedValue({
        user: {
          id: 'user_new',
          role: UserRole.CONSUMER,
          fullName: 'Organic HILLS Customer',
          phone: '+919104082237',
        },
        csrfToken: 'csrf_test',
      }),
    };

    const captchaService = {
      verifyOrThrow: jest.fn().mockResolvedValue(undefined),
    };

    const loginLockout = {
      assertNotLocked: jest.fn().mockResolvedValue(undefined),
      recordFailure: jest.fn().mockResolvedValue({
        locked: false,
        attemptsRemaining: 4,
        nextLockMinutes: 5,
        maxAttempts: 5,
      }),
      formatRemainingWarning: jest.fn().mockReturnValue('Incorrect verification code.'),
      formatLockedMessage: jest.fn().mockReturnValue('Locked'),
      reset: jest.fn().mockResolvedValue(undefined),
    };

    const service = new PublicStoreService(
      prisma as never,
      authService as never,
      {} as never,
      {} as never,
      captchaService as never,
      loginLockout as never,
    );

    return { service, prisma, authService, loginLockout };
  }

  it('uses 123456 fallback code and exposes devOtp when WhatsApp credentials are not set (even in production)', async () => {
    process.env.NODE_ENV = 'production';
    const { service, prisma } = makeService();

    const res = await service.requestOtp('9104082237');
    expect(res.ok).toBe(true);
    expect(res.phone).toBe('+919104082237');
    expect(res.devOtp).toBe('123456');
    expect(prisma.otpVerification.create).toHaveBeenCalledTimes(1);
  });

  it('accepts 123456 and logs in a new customer when fallback OTP is active', async () => {
    process.env.NODE_ENV = 'production';
    const { service, authService, loginLockout } = makeService({
      latestOtp: {
        id: 'otp_1',
        phone: '+919104082237',
        codeHash: 'previous_random_hash',
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
      existingUser: null,
    });

    const req = { header: () => undefined, ip: '127.0.0.1' } as never;
    const res = {} as never;
    const out = await service.verifyOtp(
      { phone: '9104082237', code: '123456', clientType: 'web' },
      req,
      res,
    );

    expect(out.isNewCustomer).toBe(true);
    expect(out.needsProfileOnboarding).toBe(true);
    expect(loginLockout.reset).toHaveBeenCalled();
    expect(authService.issueSessionForUserId).toHaveBeenCalledWith('user_new', 'web', req, res);
  });

  it('rejects wrong codes even when fallback OTP is active', async () => {
    process.env.NODE_ENV = 'production';
    const { service, loginLockout } = makeService({
      latestOtp: {
        id: 'otp_1',
        phone: '+919104082237',
        codeHash: 'some_hash',
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
    });

    const req = { header: () => undefined, ip: '127.0.0.1' } as never;
    await expect(
      service.verifyOtp({ phone: '9104082237', code: '999999', clientType: 'web' }, req, {} as never),
    ).rejects.toThrow(BadRequestException);
    expect(loginLockout.recordFailure).toHaveBeenCalled();
  });

  it('disables 123456 fallback automatically when live WhatsApp credentials are configured', async () => {
    process.env.NODE_ENV = 'production';
    process.env.WHATSAPP_CLOUD_TOKEN = 'live_token';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '1234567890';
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: true } as unknown as Response);

    try {
      const { service } = makeService();
      const res = await service.requestOtp('9104082237');
      expect(res.devOtp).toBeUndefined();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('rejects staff/admin/partner phone on requestOtp with clear role-specific userMessage', async () => {
    const { service, prisma } = makeService({
      existingUser: { id: 'admin_1', role: UserRole.SUPER_ADMIN },
    });

    let caught: unknown;
    try {
      await service.requestOtp('9104082237');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(BadRequestException);
    const body = (caught as BadRequestException).getResponse() as Record<string, unknown>;
    expect(body.code).toBe('STORE_CUSTOMER_PHONE_REQUIRED');
    expect(String(body.userMessage)).toContain('Super Admin');
    expect(prisma.otpVerification.create).not.toHaveBeenCalled();
  });
});
