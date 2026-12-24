import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PublicStoreService } from './public-store.service';

describe('PublicStoreService OTP login', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.WHATSAPP_CLOUD_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    delete process.env.OTP_STATIC_CODE;
    delete process.env.OTP_SANDBOX_MODE;
    delete process.env.OTP_DISABLE_FALLBACK;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  function makeService(overrides?: {
    latestOtp?: Record<string, unknown> | null;
    existingUser?: Record<string, unknown> | null;
  }) {
    const customerProfileCreate = jest.fn().mockResolvedValue({
      id: 'cp_new',
      addressLine: '',
      pincode: null,
      zoneId: null,
      assignedDeliveryBoyId: null,
    });
    const customerProfileUpdate = jest.fn().mockResolvedValue({
      id: 'cp_1',
      addressLine: '202, Siti Ratna Building',
      landmark: null,
      pincode: '380006',
      latitude: 23.0225,
      longitude: 72.5512,
      approvalStatus: 'APPROVED',
      zoneId: 'zone_ambawadi',
      assignedDeliveryBoyId: 'boy_1',
    });

    const prisma = {
      otpVerification: {
        create: jest.fn().mockResolvedValue({ id: 'otp_1' }),
        findFirst: jest.fn().mockResolvedValue(overrides?.latestOtp ?? null),
        update: jest.fn().mockResolvedValue({}),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue(overrides?.existingUser ?? null),
      },
      serviceablePincode: {
        findFirst: jest.fn().mockResolvedValue({
          pincode: '380006',
          city: 'Ahmedabad',
          areaName: 'Ambawadi',
          isActive: true,
          zone: { id: 'zone_ambawadi', name: 'Ambawadi Zone', isActive: true, deletedAt: null },
        }),
      },
      customerProfile: {
        update: customerProfileUpdate,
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
            create: customerProfileCreate,
          },
        }),
      ),
    };

    const zonesService = {
      findZoneForCoordinates: jest.fn().mockResolvedValue(null),
      findZoneForPincode: jest.fn().mockResolvedValue({
        zoneId: 'zone_ambawadi',
        zoneName: 'Ambawadi Zone',
        color: '#0E7A3E',
        priority: 10,
        assignedDeliveryBoyId: 'boy_1',
        assignedDeliveryBoy: {
          id: 'boy_1',
          employeeCode: 'OH01',
          fullName: 'Ramesh Patil',
          phone: '+919000000002',
        },
      }),
      reverseGeocodeLocation: jest.fn().mockResolvedValue({
        pincode: '380006',
        city: 'Ahmedabad',
        areaName: 'Ambawadi',
        formattedAddress: 'CG Road, Ambawadi, Ahmedabad',
      }),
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
      zonesService as never,
      {} as never,
      captchaService as never,
      loginLockout as never,
    );

    return {
      service,
      prisma,
      authService,
      loginLockout,
      zonesService,
      customerProfileCreate,
      customerProfileUpdate,
    };
  }

  it('blocks silent 123456 fallback in production when live WhatsApp and OTP_SANDBOX_MODE are unset', async () => {
    process.env.NODE_ENV = 'production';
    const { service, prisma } = makeService();

    await expect(service.requestOtp('9104082237')).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(prisma.otpVerification.create).not.toHaveBeenCalled();
  });

  it('allows explicit OTP_SANDBOX_MODE in production without ever leaking devOtp in HTTP response', async () => {
    process.env.NODE_ENV = 'production';
    process.env.OTP_SANDBOX_MODE = 'true';
    process.env.OTP_STATIC_CODE = '246810';
    const { service, prisma } = makeService();

    const res = await service.requestOtp('9104082237');
    expect(res.ok).toBe(true);
    expect(res.phone).toBe('+919104082237');
    expect(res.devOtp).toBeUndefined();
    expect(prisma.otpVerification.create).toHaveBeenCalledTimes(1);
  });

  it('accepts configured sandbox OTP in production and logs in a new customer', async () => {
    process.env.NODE_ENV = 'production';
    process.env.OTP_SANDBOX_MODE = 'true';
    process.env.OTP_STATIC_CODE = '246810';
    const { service, authService, loginLockout } = makeService({
      latestOtp: {
        id: 'otp_1',
        phone: '+919104082237',
        codeHash: 'previous_random_hash',
        attempts: 0,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
      existingUser: null,
    });

    const req = { header: () => undefined, ip: '127.0.0.1' } as never;
    const res = {} as never;
    const out = await service.verifyOtp(
      { phone: '9104082237', code: '246810', clientType: 'web' },
      req,
      res,
    );

    expect(out.isNewCustomer).toBe(true);
    expect(out.needsProfileOnboarding).toBe(true);
    expect(loginLockout.reset).toHaveBeenCalled();
    expect(authService.issueSessionForUserId).toHaveBeenCalledWith('user_new', 'web', req, res);
  });

  it('rejects wrong codes and 123456 in production when sandbox mode is off', async () => {
    process.env.NODE_ENV = 'production';
    const { service, loginLockout } = makeService({
      latestOtp: {
        id: 'otp_1',
        phone: '+919104082237',
        codeHash: 'some_hash',
        attempts: 0,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
    });

    const req = { header: () => undefined, ip: '127.0.0.1' } as never;
    await expect(
      service.verifyOtp({ phone: '9104082237', code: '123456', clientType: 'web' }, req, {} as never),
    ).rejects.toThrow(BadRequestException);
    expect(loginLockout.recordFailure).toHaveBeenCalled();
  });

  it('disables fallback automatically when live WhatsApp credentials are configured', async () => {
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

  it('rejects staff/admin/partner phone on requestOtp without disclosing internal staff role name', async () => {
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
    expect(String(body.userMessage)).not.toContain('Super Admin');
    expect(prisma.otpVerification.create).not.toHaveBeenCalled();
  });

  it('auto-applies pre-checked pincode and matched delivery zone/partner during verifyOtp', async () => {
    const { service, customerProfileCreate } = makeService({
      latestOtp: {
        id: 'otp_1',
        phone: '+919104082237',
        codeHash: 'previous_random_hash',
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
      existingUser: null,
    });

    const req = { header: () => undefined, ip: '127.0.0.1' } as never;
    await service.verifyOtp(
      { phone: '9104082237', code: '123456', clientType: 'web', pincode: '380006' },
      req,
      {} as never,
    );

    expect(customerProfileCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          pincode: '380006',
          zoneId: 'zone_ambawadi',
          assignedDeliveryBoyId: 'boy_1',
        }),
      }),
    );
  });

  it('detectLocation reverse-geocodes coordinates and resolves serviceable pincode and zone', async () => {
    const { service } = makeService();
    const res = await service.detectLocation({ latitude: 23.0225, longitude: 72.5512 });

    expect(res.pincode).toBe('380006');
    expect(res.serviceable).toBe(true);
    expect(res.zoneId).toBe('zone_ambawadi');
    expect(res.zoneName).toBe('Ambawadi Zone');
    expect(res.assignedDeliveryBoyName).toBe('Ramesh Patil');
    expect(res.formattedAddress).toContain('Ambawadi');
  });

  it('updateMyLocation persists pincode and assigns matched zone and partner', async () => {
    const { service, customerProfileUpdate } = makeService();
    const res = await service.updateMyLocation(
      { pincode: '380006' },
      { userId: 'u_1', role: UserRole.CONSUMER, sessionId: 's_1', customerProfileId: 'cp_1' },
    );

    expect(customerProfileUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'cp_1' },
        data: expect.objectContaining({
          pincode: '380006',
          zoneId: 'zone_ambawadi',
          assignedDeliveryBoyId: 'boy_1',
        }),
      }),
    );
    expect(res.ok).toBe(true);
    expect(res.matchedZoneName).toBe('Ambawadi Zone');
    expect(res.assignedDeliveryBoyName).toBe('Ramesh Patil');
  });
});
