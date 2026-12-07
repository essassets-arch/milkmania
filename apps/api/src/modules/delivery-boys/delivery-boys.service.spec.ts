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
