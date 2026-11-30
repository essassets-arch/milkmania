import { BadRequestException, ConflictException } from '@nestjs/common';
import { DeliveryStatus, SalaryMode, SalaryStatementStatus } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import { SalaryService } from './salary.service';

describe('SalaryService (Per-Litre + Leave Substitution)', () => {
  const actor: AuthenticatedUser = {
    userId: 'usr_admin',
    role: 'SUPER_ADMIN',
    sessionId: 'sess_1',
  };
  const req = {
    header: () => null,
    ip: '127.0.0.1',
    requestId: 'req_test_1',
  } as unknown as RequestWithContext;

  it('credits substitute delivery boy for deliveries performed while primary boy is on leave', async () => {
    const prisma = {
      deliveryBoyProfile: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'boy_rohit',
            employeeCode: 'DB-001',
            salaryMode: SalaryMode.PER_LITRE,
            ratePerLitreMinor: 1200, // ₹12/L
            commissionBps: 0,
            isActive: true,
            user: { fullName: 'Rohit', phone: '+919000000001' },
          },
          {
            id: 'boy_mira',
            employeeCode: 'DB-002',
            salaryMode: SalaryMode.PER_LITRE,
            ratePerLitreMinor: 1500, // ₹15/L
            commissionBps: 0,
            isActive: true,
            user: { fullName: 'Mira', phone: '+919000000002' },
          },
        ]),
      },
      dailyDeliveryRecord: {
        findMany: jest.fn().mockResolvedValue([
          // Rohit delivered 10L on own route
          {
            deliveryBoyId: 'boy_rohit',
            actualDeliveredByBoyId: 'boy_rohit',
            quantity: 10,
            volumeMlSnapshot: 1000,
            totalAmountMinor: 75000,
            status: DeliveryStatus.DELIVERED,
          },
          // Mira covered Rohit's route and delivered 20L
          {
            deliveryBoyId: 'boy_rohit',
            actualDeliveredByBoyId: 'boy_mira',
            quantity: 20,
            volumeMlSnapshot: 1000,
            totalAmountMinor: 150000,
            status: DeliveryStatus.DELIVERED,
          },
        ]),
      },
      deliverySalaryStatement: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaService;

    const audit = { log: jest.fn() } as unknown as AuditService;
    const svc = new SalaryService(prisma, audit);

    const summary = await svc.getMonthlySummary('2026-12');
    const rohit = summary.items.find((i) => i.deliveryBoyId === 'boy_rohit')!;
    const mira = summary.items.find((i) => i.deliveryBoyId === 'boy_mira')!;

    expect(rohit.ownVolumeMl).toBe(10_000);
    expect(rohit.substituteVolumeMl).toBe(0);
    expect(rohit.grossSalaryMinor).toBe(12_000); // 10L * ₹12 = ₹120

    expect(mira.ownVolumeMl).toBe(0);
    expect(mira.substituteVolumeMl).toBe(20_000);
    expect(mira.grossSalaryMinor).toBe(30_000); // 20L * ₹15 = ₹300
  });

  it('rejects assigning a delivery boy as their own leave substitute', async () => {
    const prisma = {} as unknown as PrismaService;
    const audit = { log: jest.fn() } as unknown as AuditService;
    const svc = new SalaryService(prisma, audit);

    await expect(
      svc.createSubstitution(
        {
          absentDeliveryBoyId: 'boy_1',
          substituteDeliveryBoyId: 'boy_1',
          startDate: '2026-12-03',
          endDate: '2026-12-07',
        },
        actor,
        req,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects double-paying an already PAID salary statement without matching idempotency key', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      deliverySalaryStatement: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'stmt_1',
          status: SalaryStatementStatus.PAID,
          idempotencyKey: 'key_old',
        }),
      },
    };
    const prisma = {
      runInTransaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const audit = { log: jest.fn() } as unknown as AuditService;
    const svc = new SalaryService(prisma, audit);

    await expect(
      svc.markStatementPaid('stmt_1', undefined, actor, req, 'key_new'),
    ).rejects.toThrow(ConflictException);
  });
});
