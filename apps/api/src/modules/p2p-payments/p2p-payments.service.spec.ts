import 'reflect-metadata';
import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  LedgerDirection,
  LedgerEntryType,
  P2pPaymentStatus,
  UserRole,
} from '@prisma/client';
import { PERMISSIONS_KEY } from '../../common/decorators/permissions.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { P2pPaymentsController } from './p2p-payments.controller';
import { P2pPaymentsService } from './p2p-payments.service';

function makeReq(idempotencyKey?: string): RequestWithContext {
  const headers: Record<string, string | undefined> = {
    'idempotency-key': idempotencyKey,
    'user-agent': 'jest-test',
  };
  return {
    requestId: 'req_test_p2p_01',
    header: (name: string) => headers[name.toLowerCase()],
    headers: {},
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' },
  } as unknown as RequestWithContext;
}

function makePaymentRow(overrides: Record<string, unknown> = {}) {
  const now = new Date('2026-12-07T05:04:00.000Z');
  return {
    id: 'pay_test_01',
    customerId: 'cust_test_01',
    amountMinor: 200000,
    referenceNote: '1251541545641651651561',
    screenshotFileKey: 'rcpt_test.png',
    screenshotMimeType: 'image/png',
    idempotencyKey: 'idem_upload_01',
    status: P2pPaymentStatus.PENDING_REVIEW,
    reviewedByUserId: null,
    reviewedByUser: null,
    reviewedAt: null,
    reviewReason: null,
    isOverridden: false,
    originalStatus: null,
    overriddenByUserId: null,
    overriddenByUser: null,
    overriddenAt: null,
    overrideReason: null,
    createdAt: now,
    updatedAt: now,
    customer: {
      id: 'cust_test_01',
      balanceMinor: 0,
      user: {
        id: 'user_cust_01',
        fullName: 'Organic HILLS Customer',
        phone: '+919104082239',
      },
    },
    ...overrides,
  };
}

describe('P2pPaymentsController RBAC metadata & P2pPaymentsService', () => {
  it('grants SUPER_ADMIN and FINANCE access to approve/reject, keeps override SUPER_ADMIN-only, and lets STAFF with VIEW_FINANCE inspect', () => {
    const approveRoles = Reflect.getMetadata(
      ROLES_KEY,
      P2pPaymentsController.prototype.approve,
    ) as UserRole[];
    const rejectRoles = Reflect.getMetadata(
      ROLES_KEY,
      P2pPaymentsController.prototype.reject,
    ) as UserRole[];
    const overrideRoles = Reflect.getMetadata(
      ROLES_KEY,
      P2pPaymentsController.prototype.override,
    ) as UserRole[];
    const listRoles = Reflect.getMetadata(
      ROLES_KEY,
      P2pPaymentsController.prototype.listAll,
    ) as UserRole[];
    const listPerms = Reflect.getMetadata(
      PERMISSIONS_KEY,
      P2pPaymentsController.prototype.listAll,
    ) as string[];

    expect(approveRoles).toEqual([UserRole.FINANCE, UserRole.SUPER_ADMIN]);
    expect(rejectRoles).toEqual([UserRole.FINANCE, UserRole.SUPER_ADMIN]);
    expect(overrideRoles).toEqual([UserRole.SUPER_ADMIN]);
    expect(listRoles).toContain(UserRole.STAFF);
    expect(listPerms).toEqual(['VIEW_FINANCE']);
  });

  it('allows SUPER_ADMIN to approve a PENDING_REVIEW payment and credit customer balance in integer paise', async () => {
    const updatedRow = makePaymentRow({
      status: P2pPaymentStatus.APPROVED,
      reviewedByUserId: 'user_admin_01',
      reviewedByUser: {
        id: 'user_admin_01',
        fullName: 'Super Admin',
        role: UserRole.SUPER_ADMIN,
      },
      reviewedAt: new Date('2026-12-07T05:10:00.000Z'),
      reviewReason: 'Verified UTR in bank statement',
      customer: {
        id: 'cust_test_01',
        balanceMinor: 200000,
        user: {
          id: 'user_cust_01',
          fullName: 'Organic HILLS Customer',
          phone: '+919104082239',
        },
      },
    });

    const tx = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([
          {
            id: 'pay_test_01',
            customer_id: 'cust_test_01',
            amount_minor: 200000,
            status: P2pPaymentStatus.PENDING_REVIEW,
          },
        ])
        .mockResolvedValueOnce([{ id: 'cust_test_01', balance_minor: 0 }]),
      ledgerEntry: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'led_test_01' }),
      },
      customerProfile: {
        update: jest.fn().mockResolvedValue({ id: 'cust_test_01', balanceMinor: 200000 }),
      },
      p2pPaymentSubmission: {
        update: jest.fn().mockResolvedValue(updatedRow),
      },
    };

    const prisma = {
      runInTransaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    const receiptStorage = {};

    const service = new P2pPaymentsService(
      prisma as never,
      audit as never,
      receiptStorage as never,
    );

    const adminUser: AuthenticatedUser = {
      userId: 'user_admin_01',
      role: UserRole.SUPER_ADMIN,
      sessionId: 'sess_01',
    };

    const result = await service.approve(
      'pay_test_01',
      { reason: 'Verified UTR in bank statement' },
      adminUser,
      makeReq('adm_app_key_01'),
    );

    expect(tx.customerProfile.update).toHaveBeenCalledWith({
      where: { id: 'cust_test_01' },
      data: { balanceMinor: 200000 },
    });
    expect(tx.ledgerEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          customerId: 'cust_test_01',
          entryType: LedgerEntryType.P2P_PAYMENT_CREDIT,
          direction: LedgerDirection.CREDIT,
          amountMinor: 200000,
          balanceAfterMinor: 200000,
          p2pPaymentId: 'pay_test_01',
          createdByUserId: 'user_admin_01',
          idempotencyKey: 'p2p_approve:adm_app_key_01',
        }),
      }),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'user_admin_01',
        actorRole: UserRole.SUPER_ADMIN,
        action: 'P2P_PAYMENT_APPROVED',
        entityId: 'pay_test_01',
      }),
      tx,
    );
    expect(result.status).toBe(P2pPaymentStatus.APPROVED);
    expect(result.customer.balanceMinor).toBe(200000);
    expect(result.ledgerEntryId).toBe('led_test_01');
  });

  it('rejects duplicate approval of an already-reviewed payment with 409 PAYMENT_ALREADY_REVIEWED', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValueOnce([
        {
          id: 'pay_test_01',
          customer_id: 'cust_test_01',
          amount_minor: 200000,
          status: P2pPaymentStatus.APPROVED,
        },
      ]),
      ledgerEntry: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const prisma = {
      runInTransaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    };
    const service = new P2pPaymentsService(
      prisma as never,
      { log: jest.fn() } as never,
      {} as never,
    );

    const adminUser: AuthenticatedUser = {
      userId: 'user_admin_01',
      role: UserRole.SUPER_ADMIN,
      sessionId: 'sess_01',
    };

    await expect(
      service.approve('pay_test_01', {}, adminUser, makeReq()),
    ).rejects.toThrow(ConflictException);
  });

  it('allows SUPER_ADMIN to reject a PENDING_REVIEW payment with a reason and enforces min 3 chars', async () => {
    const rejectedRow = makePaymentRow({
      status: P2pPaymentStatus.REJECTED,
      reviewedByUserId: 'user_admin_01',
      reviewedByUser: {
        id: 'user_admin_01',
        fullName: 'Super Admin',
        role: UserRole.SUPER_ADMIN,
      },
      reviewedAt: new Date('2026-12-07T05:12:00.000Z'),
      reviewReason: 'UTR not found in bank statement',
    });

    const tx = {
      $queryRaw: jest.fn().mockResolvedValueOnce([
        { id: 'pay_test_01', status: P2pPaymentStatus.PENDING_REVIEW },
      ]),
      p2pPaymentSubmission: {
        update: jest.fn().mockResolvedValue(rejectedRow),
      },
    };
    const prisma = {
      runInTransaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };
    const service = new P2pPaymentsService(
      prisma as never,
      audit as never,
      {} as never,
    );
    const adminUser: AuthenticatedUser = {
      userId: 'user_admin_01',
      role: UserRole.SUPER_ADMIN,
      sessionId: 'sess_01',
    };

    await expect(
      service.reject('pay_test_01', { reason: 'no' }, adminUser, makeReq()),
    ).rejects.toThrow(BadRequestException);

    const result = await service.reject(
      'pay_test_01',
      { reason: 'UTR not found in bank statement' },
      adminUser,
      makeReq(),
    );
    expect(result.status).toBe(P2pPaymentStatus.REJECTED);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'user_admin_01',
        actorRole: UserRole.SUPER_ADMIN,
        action: 'P2P_PAYMENT_REJECTED',
      }),
      tx,
    );
  });
});
