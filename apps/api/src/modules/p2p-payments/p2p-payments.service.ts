import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  StreamableFile,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  CustomerApprovalStatus,
  LedgerDirection,
  LedgerEntryType,
  P2pPaymentStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import {
  compareIstDates,
  formatInrFromMinor,
  getPlainErrorMessage,
  P2P_STATUS_LABELS,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { istDateEndUtc, istDateStartUtc } from '../../common/utils/ist-range.util';
import { AuditService } from '../audit/audit.service';
import type { CreateP2pPaymentDto } from './dto/create-p2p-payment.dto';
import type {
  ListMyP2pPaymentsDto,
  ListP2pPaymentsDto,
} from './dto/list-p2p-payments.dto';
import type {
  ApproveP2pPaymentDto,
  OverrideP2pPaymentDto,
  RejectP2pPaymentDto,
} from './dto/review-p2p-payment.dto';

const IDEMPOTENCY_KEY_RE = /^[a-zA-Z0-9_.:-]{8,128}$/;

const PAYMENT_INCLUDE = {
  customer: {
    select: {
      id: true,
      balanceMinor: true,
      user: {
        select: {
          id: true,
          fullName: true,
          phone: true,
        },
      },
    },
  },
  reviewedByUser: {
    select: {
      id: true,
      fullName: true,
      role: true,
    },
  },
  overriddenByUser: {
    select: {
      id: true,
      fullName: true,
      role: true,
    },
  },
} satisfies Prisma.P2pPaymentSubmissionInclude;

type PaymentWithRelations = Prisma.P2pPaymentSubmissionGetPayload<{
  include: typeof PAYMENT_INCLUDE;
}>;

@Injectable()
export class P2pPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly receiptStorage: ReceiptStorageService,
  ) {}

  private parseIdempotencyHeader(req: RequestWithContext): string | undefined {
    const raw = req.header('idempotency-key');
    if (raw === undefined) {
      return undefined;
    }
    const trimmed = raw.trim();
    if (!IDEMPOTENCY_KEY_RE.test(trimmed)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: getPlainErrorMessage('VALIDATION_ERROR'),
        userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
      });
    }
    return trimmed;
  }

  private buildBalanceSummary(balanceMinor: number) {
    const amountDueMinor = balanceMinor < 0 ? -balanceMinor : 0;
    const advanceCreditMinor = balanceMinor > 0 ? balanceMinor : 0;
    return {
      balanceMinor,
      balanceFormatted: formatInrFromMinor(balanceMinor),
      amountDueMinor,
      amountDueFormatted: formatInrFromMinor(amountDueMinor),
      advanceCreditMinor,
      advanceCreditFormatted: formatInrFromMinor(advanceCreditMinor),
    };
  }

  private toDto(row: PaymentWithRelations) {
    return {
      id: row.id,
      customerId: row.customerId,
      customer: {
        id: row.customer.id,
        fullName: row.customer.user.fullName,
        phone: row.customer.user.phone,
        balanceMinor: row.customer.balanceMinor,
        balanceFormatted: formatInrFromMinor(row.customer.balanceMinor),
      },
      amountMinor: row.amountMinor,
      amountFormatted: formatInrFromMinor(row.amountMinor),
      referenceNote: row.referenceNote,
      screenshotUrl: `/api/v1/p2p-payments/${row.id}/screenshot`,
      screenshotMimeType: row.screenshotMimeType,
      status: row.status,
      statusLabel:
        P2P_STATUS_LABELS[row.status as keyof typeof P2P_STATUS_LABELS] ??
        row.status,
      reviewedByUserId: row.reviewedByUserId,
      reviewedByUser: row.reviewedByUser,
      reviewedAt: row.reviewedAt,
      reviewReason: row.reviewReason,
      isOverridden: row.isOverridden,
      originalStatus: row.originalStatus,
      originalStatusLabel: row.originalStatus
        ? P2P_STATUS_LABELS[
            row.originalStatus as keyof typeof P2P_STATUS_LABELS
          ] ?? row.originalStatus
        : null,
      overriddenByUserId: row.overriddenByUserId,
      overriddenByUser: row.overriddenByUser,
      overriddenAt: row.overriddenAt,
      overrideReason: row.overrideReason,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async resolveApprovedCustomer(user: AuthenticatedUser) {
    if (!user.customerProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const customer = await this.prisma.customerProfile.findFirst({
      where: {
        id: user.customerProfileId,
        deletedAt: null,
        user: { deletedAt: null, isActive: true },
      },
      select: {
        id: true,
        approvalStatus: true,
        balanceMinor: true,
      },
    });

    if (!customer) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    if (customer.approvalStatus !== CustomerApprovalStatus.APPROVED) {
      throw new ForbiddenException({
        code: 'CUSTOMER_NOT_APPROVED',
        message: getPlainErrorMessage('CUSTOMER_NOT_APPROVED'),
        userMessage: getPlainErrorMessage('CUSTOMER_NOT_APPROVED'),
      });
    }

    return customer;
  }

  async submit(
    dto: CreateP2pPaymentDto,
    file: Express.Multer.File | undefined,
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const customer = await this.resolveApprovedCustomer(user);
    const reqKey = this.parseIdempotencyHeader(req);
    const normalizedNote = dto.referenceNote?.trim() || null;

    if (reqKey) {
      const existing = await this.prisma.p2pPaymentSubmission.findUnique({
        where: { idempotencyKey: reqKey },
        include: PAYMENT_INCLUDE,
      });
      if (existing) {
        if (
          existing.customerId !== customer.id ||
          existing.amountMinor !== dto.amountMinor ||
          (existing.referenceNote ?? null) !== normalizedNote
        ) {
          throw new ConflictException({
            code: 'DUPLICATE_REQUEST_CONFLICT',
            message: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
            userMessage: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
          });
        }
        return this.toDto(existing);
      }
    }

    const saved = await this.receiptStorage.saveValidatedReceipt(file);
    const effectiveKey = reqKey ?? `auto_${randomUUID()}`;

    try {
      const created = await this.prisma.runInTransaction(async (tx) => {
        const payment = await tx.p2pPaymentSubmission.create({
          data: {
            customerId: customer.id,
            amountMinor: dto.amountMinor,
            referenceNote: normalizedNote,
            screenshotFileKey: saved.fileKey,
            screenshotMimeType: saved.mimeType,
            idempotencyKey: effectiveKey,
            status: P2pPaymentStatus.PENDING_REVIEW,
          },
          include: PAYMENT_INCLUDE,
        });

        await this.audit.log(
          {
            actorUserId: user.userId,
            actorRole: user.role,
            action: 'P2P_PAYMENT_SUBMITTED',
            entityType: 'P2pPaymentSubmission',
            entityId: payment.id,
            after: {
              customerId: payment.customerId,
              amountMinor: payment.amountMinor,
              status: payment.status,
            },
            ipAddress: getTrustedClientIp(req),
            userAgent: req.header('user-agent') ?? null,
            requestId: req.requestId,
          },
          tx,
        );

        return payment;
      });

      return this.toDto(created);
    } catch (error) {
      await this.receiptStorage.deleteQuietly(saved.fileKey);
      if (
        reqKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.p2pPaymentSubmission.findUnique({
          where: { idempotencyKey: reqKey },
          include: PAYMENT_INCLUDE,
        });
        if (existing) {
          if (
            existing.customerId !== customer.id ||
            existing.amountMinor !== dto.amountMinor ||
            (existing.referenceNote ?? null) !== normalizedNote
          ) {
            throw new ConflictException({
              code: 'DUPLICATE_REQUEST_CONFLICT',
              message: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
              userMessage: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
            });
          }
          return this.toDto(existing);
        }
      }
      throw error;
    }
  }

  async listMy(query: ListMyP2pPaymentsDto, user: AuthenticatedUser) {
    if (!user.customerProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const customer = await this.prisma.customerProfile.findFirst({
      where: {
        id: user.customerProfileId,
        deletedAt: null,
        user: { deletedAt: null, isActive: true },
      },
      select: { id: true, balanceMinor: true },
    });

    if (!customer) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const where: Prisma.P2pPaymentSubmissionWhereInput = {
      customerId: customer.id,
      ...(query.status ? { status: query.status } : {}),
    };

    if (query.search && query.search.trim().length > 0) {
      where.referenceNote = {
        contains: query.search.trim(),
        mode: 'insensitive',
      };
    }

    let orderBy: Prisma.P2pPaymentSubmissionOrderByWithRelationInput[];
    if (query.sortBy === 'amountMinor') {
      orderBy = [{ amountMinor: query.sortOrder }, { id: 'desc' }];
    } else if (query.sortBy === 'status') {
      orderBy = [{ status: query.sortOrder }, { createdAt: 'desc' }, { id: 'desc' }];
    } else {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    }

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.p2pPaymentSubmission.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: PAYMENT_INCLUDE,
      }),
      this.prisma.p2pPaymentSubmission.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
      balanceSummary: this.buildBalanceSummary(customer.balanceMinor),
    };
  }

  async listAll(query: ListP2pPaymentsDto) {
    if (
      query.fromDate &&
      query.toDate &&
      compareIstDates(query.fromDate, query.toDate) > 0
    ) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: getPlainErrorMessage('INVALID_DATE_RANGE'),
        userMessage: getPlainErrorMessage('INVALID_DATE_RANGE'),
      });
    }

    const where: Prisma.P2pPaymentSubmissionWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.isOverridden !== undefined
        ? { isOverridden: query.isOverridden }
        : {}),
    };

    if (query.fromDate || query.toDate) {
      where.createdAt = {
        ...(query.fromDate ? { gte: istDateStartUtc(query.fromDate) } : {}),
        ...(query.toDate ? { lte: istDateEndUtc(query.toDate) } : {}),
      };
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { referenceNote: { contains: q, mode: 'insensitive' } },
        { customer: { user: { fullName: { contains: q, mode: 'insensitive' } } } },
        { customer: { user: { phone: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    let orderBy: Prisma.P2pPaymentSubmissionOrderByWithRelationInput[];
    if (query.sortBy === 'amountMinor') {
      orderBy = [{ amountMinor: query.sortOrder }, { id: 'desc' }];
    } else if (query.sortBy === 'status') {
      orderBy = [{ status: query.sortOrder }, { createdAt: 'desc' }, { id: 'desc' }];
    } else {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    }

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.p2pPaymentSubmission.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: PAYMENT_INCLUDE,
      }),
      this.prisma.p2pPaymentSubmission.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async getById(id: string, user: AuthenticatedUser) {
    const where: Prisma.P2pPaymentSubmissionWhereInput =
      user.role === UserRole.CONSUMER
        ? { id, customerId: user.customerProfileId ?? '__none__' }
        : { id };

    const row = await this.prisma.p2pPaymentSubmission.findFirst({
      where,
      include: PAYMENT_INCLUDE,
    });

    if (!row) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    return this.toDto(row);
  }

  async getScreenshotStream(id: string, user: AuthenticatedUser) {
    const row = await this.prisma.p2pPaymentSubmission.findUnique({
      where: { id },
      select: {
        id: true,
        customerId: true,
        screenshotFileKey: true,
        screenshotMimeType: true,
      },
    });

    if (!row) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    if (
      user.role === UserRole.CONSUMER &&
      (!user.customerProfileId || row.customerId !== user.customerProfileId)
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: getPlainErrorMessage('FORBIDDEN'),
        userMessage: getPlainErrorMessage('FORBIDDEN'),
      });
    }

    const { stream, sizeBytes } = await this.receiptStorage.openReadStream(
      row.screenshotFileKey,
    );

    const ext =
      row.screenshotMimeType === 'image/png'
        ? 'png'
        : row.screenshotMimeType === 'image/webp'
          ? 'webp'
          : row.screenshotMimeType === 'application/pdf'
            ? 'pdf'
            : 'jpg';

    return {
      streamable: new StreamableFile(stream, {
        type: row.screenshotMimeType,
        disposition: `inline; filename="payment-receipt.${ext}"`,
        length: sizeBytes,
      }),
      mimeType: row.screenshotMimeType,
    };
  }

  async approve(
    id: string,
    dto: ApproveP2pPaymentDto,
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const reqKey = this.parseIdempotencyHeader(req);
    const ledgerKey = reqKey
      ? `p2p_approve:${reqKey}`
      : `p2p_approve_payment:${id}`;
    const reason = dto?.reason?.trim() || null;

    const result = await this.prisma.runInTransaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{
          id: string;
          customer_id: string;
          amount_minor: number;
          status: P2pPaymentStatus;
        }>
      >`
        SELECT id, customer_id, amount_minor, status
        FROM p2p_payment_submissions
        WHERE id = ${id}
        FOR UPDATE
      `;

      const locked = lockedRows[0];
      if (!locked) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      if (reqKey) {
        const existingLedger = await tx.ledgerEntry.findUnique({
          where: { idempotencyKey: ledgerKey },
          select: {
            id: true,
            p2pPaymentId: true,
            entryType: true,
            direction: true,
          },
        });
        if (existingLedger) {
          if (
            existingLedger.p2pPaymentId === id &&
            existingLedger.entryType === LedgerEntryType.P2P_PAYMENT_CREDIT &&
            existingLedger.direction === LedgerDirection.CREDIT
          ) {
            const current = await tx.p2pPaymentSubmission.findUniqueOrThrow({
              where: { id },
              include: PAYMENT_INCLUDE,
            });
            return { payment: current, ledgerEntryId: existingLedger.id };
          }
          throw new ConflictException({
            code: 'DUPLICATE_REQUEST_CONFLICT',
            message: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
            userMessage: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
          });
        }
      }

      if (locked.status !== P2pPaymentStatus.PENDING_REVIEW) {
        throw new ConflictException({
          code: 'PAYMENT_ALREADY_REVIEWED',
          message: getPlainErrorMessage('PAYMENT_ALREADY_REVIEWED'),
          userMessage: getPlainErrorMessage('PAYMENT_ALREADY_REVIEWED'),
        });
      }

      const custRows = await tx.$queryRaw<
        Array<{ id: string; balance_minor: number }>
      >`
        SELECT id, balance_minor
        FROM customer_profiles
        WHERE id = ${locked.customer_id}
        FOR UPDATE
      `;
      const customerRow = custRows[0];
      if (!customerRow) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      const newBalance = customerRow.balance_minor + locked.amount_minor;
      if (!Number.isSafeInteger(newBalance)) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: getPlainErrorMessage('VALIDATION_ERROR'),
          userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
        });
      }

      await tx.customerProfile.update({
        where: { id: locked.customer_id },
        data: { balanceMinor: newBalance },
      });

      const updated = await tx.p2pPaymentSubmission.update({
        where: { id },
        data: {
          status: P2pPaymentStatus.APPROVED,
          reviewedByUserId: user.userId,
          reviewedAt: new Date(),
          reviewReason: reason,
        },
        include: PAYMENT_INCLUDE,
      });

      const ledgerEntry = await tx.ledgerEntry.create({
        data: {
          customerId: locked.customer_id,
          entryType: LedgerEntryType.P2P_PAYMENT_CREDIT,
          direction: LedgerDirection.CREDIT,
          amountMinor: locked.amount_minor,
          balanceAfterMinor: newBalance,
          description: 'Payment received and approved',
          p2pPaymentId: id,
          createdByUserId: user.userId,
          idempotencyKey: ledgerKey,
        },
      });

      await this.audit.log(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: 'P2P_PAYMENT_APPROVED',
          entityType: 'P2pPaymentSubmission',
          entityId: id,
          before: {
            status: locked.status,
            balanceMinor: customerRow.balance_minor,
          },
          after: {
            status: updated.status,
            balanceMinor: newBalance,
            ledgerEntryId: ledgerEntry.id,
          },
          reason,
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return { payment: updated, ledgerEntryId: ledgerEntry.id };
    });

    return {
      ...this.toDto(result.payment),
      ledgerEntryId: result.ledgerEntryId,
    };
  }

  async reject(
    id: string,
    dto: RejectP2pPaymentDto,
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const reason = dto.reason.trim();
    if (reason.length < 3) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please provide a short reason (at least 3 characters).',
        userMessage: 'Please provide a short reason (at least 3 characters).',
      });
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{ id: string; status: P2pPaymentStatus }>
      >`
        SELECT id, status
        FROM p2p_payment_submissions
        WHERE id = ${id}
        FOR UPDATE
      `;

      const locked = lockedRows[0];
      if (!locked) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      if (locked.status !== P2pPaymentStatus.PENDING_REVIEW) {
        throw new ConflictException({
          code: 'PAYMENT_ALREADY_REVIEWED',
          message: getPlainErrorMessage('PAYMENT_ALREADY_REVIEWED'),
          userMessage: getPlainErrorMessage('PAYMENT_ALREADY_REVIEWED'),
        });
      }

      const rejected = await tx.p2pPaymentSubmission.update({
        where: { id },
        data: {
          status: P2pPaymentStatus.REJECTED,
          reviewedByUserId: user.userId,
          reviewedAt: new Date(),
          reviewReason: reason,
        },
        include: PAYMENT_INCLUDE,
      });

      await this.audit.log(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: 'P2P_PAYMENT_REJECTED',
          entityType: 'P2pPaymentSubmission',
          entityId: id,
          before: { status: locked.status },
          after: { status: rejected.status },
          reason,
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return rejected;
    });

    return this.toDto(updated);
  }

  async override(
    id: string,
    dto: OverrideP2pPaymentDto,
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const reqKey = this.parseIdempotencyHeader(req);
    const reason = dto.reason.trim();
    if (reason.length < 3) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please provide a short reason (at least 3 characters).',
        userMessage: 'Please provide a short reason (at least 3 characters).',
      });
    }

    const result = await this.prisma.runInTransaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{
          id: string;
          customer_id: string;
          amount_minor: number;
          status: P2pPaymentStatus;
          original_status: P2pPaymentStatus | null;
        }>
      >`
        SELECT id, customer_id, amount_minor, status, original_status
        FROM p2p_payment_submissions
        WHERE id = ${id}
        FOR UPDATE
      `;

      const locked = lockedRows[0];
      if (!locked) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      if (reqKey) {
        const existingLedger = await tx.ledgerEntry.findUnique({
          where: { idempotencyKey: `p2p_override:${reqKey}` },
          select: { id: true, p2pPaymentId: true, direction: true },
        });
        if (existingLedger) {
          const expectedDirection =
            dto.decision === P2pPaymentStatus.APPROVED
              ? LedgerDirection.CREDIT
              : LedgerDirection.DEBIT;
          if (
            existingLedger.p2pPaymentId === id &&
            existingLedger.direction === expectedDirection
          ) {
            const current = await tx.p2pPaymentSubmission.findUniqueOrThrow({
              where: { id },
              include: PAYMENT_INCLUDE,
            });
            return { payment: current, ledgerEntryId: existingLedger.id };
          }
          throw new ConflictException({
            code: 'DUPLICATE_REQUEST_CONFLICT',
            message: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
            userMessage: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
          });
        }
      }

      if (
        locked.status === P2pPaymentStatus.PENDING_REVIEW ||
        locked.status === dto.decision
      ) {
        throw new ConflictException({
          code: 'INVALID_STATE_TRANSITION',
          message: getPlainErrorMessage('INVALID_STATE_TRANSITION'),
          userMessage: getPlainErrorMessage('INVALID_STATE_TRANSITION'),
        });
      }

      const custRows = await tx.$queryRaw<
        Array<{ id: string; balance_minor: number }>
      >`
        SELECT id, balance_minor
        FROM customer_profiles
        WHERE id = ${locked.customer_id}
        FOR UPDATE
      `;
      const customerRow = custRows[0];
      if (!customerRow) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      const isReversal =
        locked.status === P2pPaymentStatus.APPROVED &&
        dto.decision === P2pPaymentStatus.REJECTED;
      const delta = isReversal ? -locked.amount_minor : locked.amount_minor;
      const newBalance = customerRow.balance_minor + delta;
      if (!Number.isSafeInteger(newBalance)) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: getPlainErrorMessage('VALIDATION_ERROR'),
          userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
        });
      }

      await tx.customerProfile.update({
        where: { id: locked.customer_id },
        data: { balanceMinor: newBalance },
      });

      const updated = await tx.p2pPaymentSubmission.update({
        where: { id },
        data: {
          status: dto.decision,
          isOverridden: true,
          originalStatus: locked.original_status ?? locked.status,
          overriddenByUserId: user.userId,
          overriddenAt: new Date(),
          overrideReason: reason,
        },
        include: PAYMENT_INCLUDE,
      });

      const ledgerKey = reqKey
        ? `p2p_override:${reqKey}`
        : `p2p_override:${id}:${randomUUID()}`;

      const ledgerEntry = await tx.ledgerEntry.create({
        data: {
          customerId: locked.customer_id,
          entryType: isReversal
            ? LedgerEntryType.PAYMENT_REVERSAL_DEBIT
            : LedgerEntryType.P2P_PAYMENT_CREDIT,
          direction: isReversal
            ? LedgerDirection.DEBIT
            : LedgerDirection.CREDIT,
          amountMinor: locked.amount_minor,
          balanceAfterMinor: newBalance,
          description: isReversal
            ? 'Payment approval reversed by Super Admin'
            : 'Payment approved after Super Admin review',
          p2pPaymentId: id,
          createdByUserId: user.userId,
          idempotencyKey: ledgerKey,
        },
      });

      await this.audit.log(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: 'P2P_PAYMENT_OVERRIDDEN',
          entityType: 'P2pPaymentSubmission',
          entityId: id,
          before: {
            status: locked.status,
            balanceMinor: customerRow.balance_minor,
          },
          after: {
            status: updated.status,
            originalStatus: updated.originalStatus,
            balanceMinor: newBalance,
            ledgerEntryId: ledgerEntry.id,
          },
          reason,
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return { payment: updated, ledgerEntryId: ledgerEntry.id };
    });

    return {
      ...this.toDto(result.payment),
      ledgerEntryId: result.ledgerEntryId,
    };
  }
}
