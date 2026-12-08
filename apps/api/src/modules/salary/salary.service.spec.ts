import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  DeliveryStatus,
  PartnerCashEntryType,
  PartnerCashPaymentMode,
  SalaryMode,
  SalaryStatementStatus,
} from '@prisma/client';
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

  it('records cash advances and non-recoverable expenses with notes and enforces repayment cap', async () => {
    const existingRows = [
      {
        entryType: PartnerCashEntryType.ADVANCE,
        amountMinor: 150000, // ₹1,500 recoverable advance
        isRecoverable: true,
      },
    ];

    const createdAdvance = {
      id: 'cash_1',
      deliveryBoyId: 'boy_rohit',
      entryType: PartnerCashEntryType.ADVANCE,
      paymentMode: PartnerCashPaymentMode.CASH,
      amountMinor: 50000, // ₹500
      isRecoverable: true,
      entryDate: new Date('2026-12-08T00:00:00.000Z'),
      referenceNo: 'VCH-10',
      notes: 'Mid-month home advance',
      recordedByUserId: actor.userId,
      salaryStatementId: null,
      voidedAt: null,
      voidedByUserId: null,
      voidReason: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deliveryBoy: {
        id: 'boy_rohit',
        employeeCode: 'DB-001',
        user: { fullName: 'Rohit', phone: '+919000000001' },
      },
      recordedByUser: { id: actor.userId, fullName: 'Super Admin', role: 'SUPER_ADMIN' },
      voidedByUser: null,
      salaryStatement: null,
    };

    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'boy_rohit' }]),
      deliveryBoyProfile: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'boy_rohit',
          user: { fullName: 'Rohit' },
        }),
      },
      deliveryPartnerCashEntry: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue(existingRows),
        create: jest.fn().mockResolvedValue(createdAdvance),
      },
    };
    const prisma = {
      runInTransaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const audit = { log: jest.fn() } as unknown as AuditService;
    const svc = new SalaryService(prisma, audit);

    const res = await svc.createCashEntry(
      {
        deliveryBoyId: 'boy_rohit',
        entryType: PartnerCashEntryType.ADVANCE,
        paymentMode: PartnerCashPaymentMode.CASH,
        amountMinor: 50000,
        entryDate: '2026-12-08',
        referenceNo: 'VCH-10',
        notes: 'Mid-month home advance',
      },
      actor,
      req,
      'idem_cash_1',
    );

    expect(res.replayed).toBe(false);
    expect(res.outstandingAdvanceMinor).toBe(200000); // ₹1,500 + ₹500 = ₹2,000
    expect(res.entry.entryTypeLabel).toBe('Salary Advance');
    expect(res.entry.notes).toBe('Mid-month home advance');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PARTNER_CASH_ENTRY_CREATED' }),
      tx,
    );

    // Non-recoverable fuel/expense cash should NOT add to outstanding advance
    tx.deliveryPartnerCashEntry.create.mockResolvedValueOnce({
      ...createdAdvance,
      id: 'cash_2',
      entryType: PartnerCashEntryType.EXPENSE_ALLOWANCE,
      isRecoverable: false,
      amountMinor: 30000,
      notes: 'Petrol allowance',
    });
    const fuelRes = await svc.createCashEntry(
      {
        deliveryBoyId: 'boy_rohit',
        entryType: PartnerCashEntryType.EXPENSE_ALLOWANCE,
        amountMinor: 30000,
        entryDate: '2026-12-08',
        notes: 'Petrol allowance',
      },
      actor,
      req,
    );
    expect(fuelRes.outstandingAdvanceMinor).toBe(150000); // unchanged

    // Repayment exceeding current ₹1,500 outstanding advance is rejected
    await expect(
      svc.createCashEntry(
        {
          deliveryBoyId: 'boy_rohit',
          entryType: PartnerCashEntryType.REPAYMENT,
          amountMinor: 200000,
          entryDate: '2026-12-08',
          notes: 'Over-repayment attempt',
        },
        actor,
        req,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('auto-records SALARY_DEDUCTION cash entry when marking a salary statement with advance recovery paid', async () => {
    const createCashMock = jest.fn().mockResolvedValue({ id: 'ded_1' });
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'stmt_adv' }]),
      deliverySalaryStatement: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'stmt_adv',
          deliveryBoyId: 'boy_rohit',
          periodMonth: '2026-12',
          grossSalaryMinor: 110000,
          advanceRecoveryMinor: 100000,
          status: SalaryStatementStatus.APPROVED,
          idempotencyKey: null,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'stmt_adv',
          deliveryBoyId: 'boy_rohit',
          periodMonth: '2026-12',
          grossSalaryMinor: 110000,
          advanceRecoveryMinor: 100000,
          status: SalaryStatementStatus.PAID,
        }),
      },
      deliveryPartnerCashEntry: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: createCashMock,
      },
    };
    const prisma = {
      runInTransaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const audit = { log: jest.fn() } as unknown as AuditService;
    const svc = new SalaryService(prisma, audit);

    await svc.markStatementPaid('stmt_adv', 'UPI Ref 9988', actor, req, 'pay_key_1');

    expect(createCashMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          deliveryBoyId: 'boy_rohit',
          entryType: PartnerCashEntryType.SALARY_DEDUCTION,
          paymentMode: PartnerCashPaymentMode.SALARY_DEDUCTION,
          amountMinor: 100000,
          salaryStatementId: 'stmt_adv',
        }),
      }),
    );
  });

  it('blocks voiding a cash entry linked to a PAID salary statement', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'cash_locked' }]),
      deliveryPartnerCashEntry: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'cash_locked',
          voidedAt: null,
          salaryStatement: {
            id: 'stmt_paid',
            status: SalaryStatementStatus.PAID,
            periodMonth: '2026-12',
          },
        }),
      },
    };
    const prisma = {
      runInTransaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const audit = { log: jest.fn() } as unknown as AuditService;
    const svc = new SalaryService(prisma, audit);

    await expect(
      svc.voidCashEntry('cash_locked', 'Mistake', actor, req),
    ).rejects.toThrow(ConflictException);
  });
});
