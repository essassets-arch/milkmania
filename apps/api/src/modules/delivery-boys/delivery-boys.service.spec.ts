jest.mock('argon2', () => ({
  hash: jest.fn().mockResolvedValue('hashed-password'),
  verify: jest.fn().mockResolvedValue(true),
  argon2id: 2,
}));

import { ConflictException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { DeliveryBoysService } from './delivery-boys.service';

function makeReq(): RequestWithContext {
  return {
    requestId: 'req_test_db_01',
    header: () => undefined,
    headers: {},
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' },
  } as unknown as RequestWithContext;
}

describe('DeliveryBoysService conflict diagnostics', () => {
  it('returns field-specific phone conflict message identifying the existing account role and name', async () => {
    const prisma = {
      user: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'u_cust_1',
            fullName: 'Organic HILLS Customer',
            role: UserRole.CONSUMER,
            phone: '+919104082239',
            email: null,
          },
        ]),
      },
      deliveryBoyProfile: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const service = new DeliveryBoysService(
      prisma as never,
      { log: jest.fn() } as never,
      {} as never,
    );

    let caught: unknown;
    try {
      await service.create(
        {
          fullName: 'Test Partner',
          phone: '+919104082239',
          password: 'Password@1234',
        },
        makeReq(),
      );
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ConflictException);
    const body = (caught as ConflictException).getResponse() as {
      code: string;
      userMessage: string;
      details: Array<{ field: string; message: string }>;
    };
    expect(body.code).toBe('RESOURCE_CONFLICT');
    expect(body.userMessage).toContain('+919104082239');
    expect(body.userMessage).toContain('Customer');
    expect(body.details).toEqual([
      expect.objectContaining({ field: 'phone' }),
    ]);
  });

  it('returns field-specific email and partner code conflicts cleanly', async () => {
    const prisma = {
      user: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'u_admin_1',
            fullName: 'Super Admin',
            role: UserRole.SUPER_ADMIN,
            phone: '+919000000001',
            email: 'admin@organichills.in',
          },
        ]),
      },
      deliveryBoyProfile: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const service = new DeliveryBoysService(
      prisma as never,
      { log: jest.fn() } as never,
      {} as never,
    );

    let caught: unknown;
    try {
      await service.create(
        {
          fullName: 'Test Partner',
          phone: '+919876500001',
          email: 'admin@organichills.in',
          password: 'Password@1234',
        },
        makeReq(),
      );
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ConflictException);
    const body = (caught as ConflictException).getResponse() as {
      userMessage: string;
      details: Array<{ field: string; message: string }>;
    };
    expect(body.userMessage).toContain('admin@organichills.in');
    expect(body.userMessage).toContain('Super Admin');
    expect(body.details).toEqual([
      expect.objectContaining({ field: 'email' }),
    ]);
  });

  it('returns field-specific employeeCode conflict when partner code is taken', async () => {
    const prisma = {
      user: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      deliveryBoyProfile: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'db_1',
          user: { fullName: 'Ramesh Patil' },
        }),
      },
    };
    const service = new DeliveryBoysService(
      prisma as never,
      { log: jest.fn() } as never,
      {} as never,
    );

    let caught: unknown;
    try {
      await service.create(
        {
          fullName: 'New Partner',
          phone: '+919876500002',
          employeeCode: 'DB-001',
          password: 'Password@1234',
        },
        makeReq(),
      );
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ConflictException);
    const body = (caught as ConflictException).getResponse() as {
      userMessage: string;
      details: Array<{ field: string; message: string }>;
    };
    expect(body.userMessage).toContain('DB-001');
    expect(body.userMessage).toContain('Ramesh Patil');
    expect(body.details).toEqual([
      expect.objectContaining({ field: 'employeeCode' }),
    ]);
  });
});

describe('DeliveryBoysService Non-Criminal Certificate KYC support', () => {
  it('uploads, streams, and deletes a non-criminal certificate document with AuditLog', async () => {
    const now = new Date('2026-12-09T06:00:00Z');
    const makeProfile = (key: string | null, mime: string | null) => ({
      id: 'db_1',
      userId: 'usr_db_1',
      employeeCode: 'DB-101',
      vehicleType: 'Scooter',
      vehicleNumber: 'GJ01AB1234',
      licenseNumber: null,
      bloodGroup: 'O+',
      emergencyContactName: null,
      emergencyContactPhone: null,
      address: null,
      aadhaarNumber: null,
      panNumber: null,
      aadhaarImageKey: null,
      aadhaarImageMime: null,
      panImageKey: null,
      panImageMime: null,
      nonCriminalCertNumber: 'PCC-2026-00412',
      nonCriminalCertImageKey: key,
      nonCriminalCertImageMime: mime,
      notes: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      user: {
        id: 'usr_db_1',
        role: UserRole.DELIVERY_BOY,
        fullName: 'Ramesh Patel',
        phone: '+919876500099',
        email: null,
        isActive: true,
        lastLoginAt: null,
        createdAt: now,
      },
      _count: { assignedZones: 1, assignedCustomers: 12 },
    });

    const tx = {
      deliveryBoyProfile: {
        update: jest
          .fn()
          .mockResolvedValueOnce(makeProfile('pcc_new.pdf', 'application/pdf'))
          .mockResolvedValueOnce(makeProfile(null, null)),
      },
    };

    const prisma = {
      deliveryBoyProfile: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'db_1',
            aadhaarImageKey: null,
            panImageKey: null,
            nonCriminalCertImageKey: 'pcc_old.pdf',
          })
          .mockResolvedValueOnce({
            aadhaarImageKey: null,
            aadhaarImageMime: null,
            panImageKey: null,
            panImageMime: null,
            nonCriminalCertImageKey: 'pcc_new.pdf',
            nonCriminalCertImageMime: 'application/pdf',
          })
          .mockResolvedValueOnce({
            id: 'db_1',
            aadhaarImageKey: null,
            panImageKey: null,
            nonCriminalCertImageKey: 'pcc_new.pdf',
          }),
      },
      runInTransaction: jest.fn().mockImplementation(async (cb) => cb(tx)),
    };

    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    const fakeStream = { pipe: jest.fn() };
    const storage = {
      saveValidatedReceipt: jest.fn().mockResolvedValue({
        fileKey: 'pcc_new.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 4096,
      }),
      openReadStream: jest.fn().mockResolvedValue({
        stream: fakeStream,
        sizeBytes: 4096,
      }),
      deleteQuietly: jest.fn().mockResolvedValue(undefined),
    };

    const service = new DeliveryBoysService(
      prisma as never,
      audit as never,
      storage as never,
    );

    // 1. Upload replaces old file and sets hasNonCriminalCertImage = true
    const uploaded = await service.uploadDocument(
      'db_1',
      'non-criminal',
      { originalname: 'pcc.pdf', buffer: Buffer.from('%PDF-1.4') } as Express.Multer.File,
      makeReq(),
    );
    expect(uploaded.hasNonCriminalCertImage).toBe(true);
    expect(uploaded.nonCriminalCertNumber).toBe('PCC-2026-00412');
    expect(uploaded.nonCriminalCertImageMime).toBe('application/pdf');
    expect(storage.deleteQuietly).toHaveBeenCalledWith('pcc_old.pdf');

    // 2. Stream returns the uploaded PDF cleanly
    const streamed = await service.getDocumentStream('db_1', 'non-criminal');
    expect(streamed.mimeType).toBe('application/pdf');
    expect(streamed.sizeBytes).toBe(4096);

    // 3. Delete clears key & mime and removes stored file
    const removed = await service.deleteDocument('db_1', 'non-criminal', makeReq());
    expect(removed.hasNonCriminalCertImage).toBe(false);
    expect(storage.deleteQuietly).toHaveBeenCalledWith('pcc_new.pdf');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'DELIVERY_BOY_DOCUMENT_UPLOADED',
        after: expect.objectContaining({ docType: 'non-criminal' }),
      }),
      tx,
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'DELIVERY_BOY_DOCUMENT_REMOVED',
        after: { docType: 'non-criminal' },
      }),
      tx,
    );
  });
});
