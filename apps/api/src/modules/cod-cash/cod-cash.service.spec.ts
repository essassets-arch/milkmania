import { BadRequestException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import { CodCashService } from './cod-cash.service';

describe('CodCashService (Delivery Boy Cash-in-Hand Accountability)', () => {
  const admin: AuthenticatedUser = {
    userId: 'usr_admin',
    role: 'SUPER_ADMIN',
    sessionId: 'sess_1',
  };
  const req = {
    header: () => null,
    ip: '127.0.0.1',
    requestId: 'req_cod_1',
  } as unknown as RequestWithContext;

  it('rejects handover exceeding delivery boy cash-in-hand', async () => {
    const tx = {
      codCashHandover: { findUnique: jest.fn().mockResolvedValue(null) },
      $queryRaw: jest.fn().mockResolvedValue([]),
      deliveryBoyProfile: { findFirst: jest.fn().mockResolvedValue({ id: 'boy_1' }) },
      codCashCollection: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amountMinor: 50000 } }),
      },
    };
    // Add aggregate on codCashHandover
    (tx.codCashHandover as Record<string, unknown>).aggregate = jest
      .fn()
      .mockResolvedValue({ _sum: { amountMinor: 20000 } });

    const prisma = {
      runInTransaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const audit = { log: jest.fn() } as unknown as AuditService;
    const svc = new CodCashService(prisma, audit);

    // Cash in hand = 50000 - 20000 = 30000; handing over 35000 must fail
    await expect(
      svc.confirmHandover(
        { deliveryBoyId: 'boy_1', amountMinor: 35000 },
        admin,
        req,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
