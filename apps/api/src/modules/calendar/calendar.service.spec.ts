import { ConflictException } from '@nestjs/common';
import { CustomerApprovalStatus, UserRole } from '@prisma/client';
import { addDaysIst, BANNED_UI_TERMS, getTodayIst } from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import { CalendarService } from './calendar.service';
import type { EffectiveMilkResolver } from './effective-milk.resolver';

const consumerUser: AuthenticatedUser = {
  userId: 'usr_cust_1',
  role: UserRole.CONSUMER,
  sessionId: 'sess_1',
  deliveryBoyProfileId: null,
  customerProfileId: 'cust_1',
};

const mockReq = {
  requestId: 'req_test_1',
  headers: {},
  ip: '127.0.0.1',
  socket: { remoteAddress: '127.0.0.1' },
  header: jest.fn().mockReturnValue('jest-test'),
} as unknown as RequestWithContext;

describe('CalendarService.createLeave', () => {
  it('rejects overlapping active leave range with ConflictException and plain userMessage', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'cust_1' }]),
      customerLeaveRange: {
        findFirst: jest.fn().mockResolvedValue({ id: 'lv_existing' }),
        create: jest.fn(),
      },
    };
    const prisma = {
      customerProfile: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'cust_1',
          userId: 'usr_cust_1',
          approvalStatus: CustomerApprovalStatus.APPROVED,
          deletedAt: null,
        }),
      },
      runInTransaction: jest.fn(async (cb: (client: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;
    const audit = { log: jest.fn() } as unknown as AuditService;
    const resolver = {} as EffectiveMilkResolver;

    const service = new CalendarService(prisma, audit, resolver);

    const startYmd = addDaysIst(getTodayIst(), 5);
    const endYmd = addDaysIst(getTodayIst(), 9);
    let thrown: unknown;
    try {
      await service.createLeave(
        { startDate: startYmd, endDate: endYmd, reason: 'Overlap' },
        consumerUser,
        mockReq,
      );
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(ConflictException);
    const body = (thrown as ConflictException).getResponse() as Record<string, unknown>;
    expect(body.code).toBe('OVERLAPPING_LEAVE');
    expect(typeof body.userMessage).toBe('string');
    for (const banned of BANNED_UI_TERMS) {
      expect(String(body.userMessage).toLowerCase()).not.toContain(
        banned.toLowerCase(),
      );
    }
    expect(tx.customerLeaveRange.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          customerId: 'cust_1',
          isCancelled: false,
        }),
      }),
    );
    expect(tx.customerLeaveRange.create).not.toHaveBeenCalled();
  });

  it('creates leave when no active overlapping leave exists (including after cancellation)', async () => {
    const startYmd = addDaysIst(getTodayIst(), 4);
    const endYmd = addDaysIst(getTodayIst(), 8);
    const createdRow = {
      id: 'lv_new_1',
      customerId: 'cust_1',
      startDate: new Date(`${startYmd}T00:00:00.000Z`),
      endDate: new Date(`${endYmd}T00:00:00.000Z`),
      reason: 'Family visit',
      isCancelled: false,
      createdAt: new Date('2026-11-29T10:00:00.000Z'),
      updatedAt: new Date('2026-11-29T10:00:00.000Z'),
    };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'cust_1' }]),
      customerLeaveRange: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(createdRow),
      },
    };
    const prisma = {
      customerProfile: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'cust_1',
          userId: 'usr_cust_1',
          approvalStatus: CustomerApprovalStatus.APPROVED,
          deletedAt: null,
        }),
      },
      runInTransaction: jest.fn(async (cb: (client: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;
    const audit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const resolver = {} as EffectiveMilkResolver;

    const service = new CalendarService(prisma, audit, resolver);
    const res = await service.createLeave(
      { startDate: startYmd, endDate: endYmd, reason: 'Family visit' },
      consumerUser,
      mockReq,
    );

    expect(res.id).toBe('lv_new_1');
    expect(res.startDate).toBe(startYmd);
    expect(res.endDate).toBe(endYmd);
    expect(tx.customerLeaveRange.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          customerId: 'cust_1',
          isCancelled: false,
        }),
      }),
    );
    expect(tx.customerLeaveRange.create).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalledTimes(1);
  });
});
