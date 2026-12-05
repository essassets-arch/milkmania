import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { getPlainErrorMessage, IST_DATE_REGEX } from '@milkmania/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { istDateEndUtc, istDateStartUtc } from '../../common/utils/ist-range.util';
import { redactObject } from '../../common/utils/redact.util';
import type { ListAuditLogsDto } from './dto/list-audit-logs.dto';

export interface AuditLogInput {
  actorUserId?: string | null;
  actorRole?: UserRole | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
  reason?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditLogInput, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    const beforeJson =
      input.before !== undefined
        ? (redactObject(input.before) as Prisma.InputJsonValue)
        : undefined;
    const afterJson =
      input.after !== undefined
        ? (redactObject(input.after) as Prisma.InputJsonValue)
        : undefined;
    const metadataJson =
      input.metadata !== undefined
        ? (redactObject(input.metadata) as Prisma.InputJsonValue)
        : undefined;

    await client.auditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        actorRole: input.actorRole ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        beforeJson,
        afterJson,
        metadataJson,
        reason: input.reason ?? null,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        requestId: input.requestId ?? null,
      },
    });
  }

  async list(query: ListAuditLogsDto) {
    const where: Prisma.AuditLogWhereInput = {};
    if (query.action) {
      where.action = query.action;
    }
    if (query.actorUserId) {
      where.actorUserId = query.actorUserId;
    }
    if (query.entityType) {
      where.entityType = query.entityType;
    }
    if (query.entityId) {
      where.entityId = query.entityId;
    }
    if (query.search) {
      const q = query.search.trim();
      where.OR = [
        { action: { contains: q, mode: 'insensitive' } },
        { entityType: { contains: q, mode: 'insensitive' } },
        { entityId: { contains: q, mode: 'insensitive' } },
        { reason: { contains: q, mode: 'insensitive' } },
        { actorUser: { fullName: { contains: q, mode: 'insensitive' } } },
        { actorUser: { phone: { contains: q, mode: 'insensitive' } } },
      ];
    }
    if (query.fromDate || query.toDate) {
      let fromBound: Date | undefined;
      let toBound: Date | undefined;

      if (query.fromDate) {
        const trimmedFrom = query.fromDate.trim();
        fromBound = IST_DATE_REGEX.test(trimmedFrom)
          ? istDateStartUtc(trimmedFrom)
          : new Date(trimmedFrom);
        if (Number.isNaN(fromBound.getTime())) {
          throw new BadRequestException({
            code: 'VALIDATION_ERROR',
            message: getPlainErrorMessage('VALIDATION_ERROR'),
            userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
          });
        }
      }

      if (query.toDate) {
        const trimmedTo = query.toDate.trim();
        toBound = IST_DATE_REGEX.test(trimmedTo)
          ? istDateEndUtc(trimmedTo)
          : new Date(trimmedTo);
        if (Number.isNaN(toBound.getTime())) {
          throw new BadRequestException({
            code: 'VALIDATION_ERROR',
            message: getPlainErrorMessage('VALIDATION_ERROR'),
            userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
          });
        }
      }

      if (fromBound && toBound && fromBound.getTime() > toBound.getTime()) {
        throw new BadRequestException({
          code: 'INVALID_DATE_RANGE',
          message: getPlainErrorMessage('INVALID_DATE_RANGE'),
          userMessage: getPlainErrorMessage('INVALID_DATE_RANGE'),
        });
      }

      where.createdAt = {
        ...(fromBound ? { gte: fromBound } : {}),
        ...(toBound ? { lte: toBound } : {}),
      };
    }

    const skip = (query.page - 1) * query.limit;
    const orderBy: Prisma.AuditLogOrderByWithRelationInput[] = [
      { [query.sortBy]: query.sortOrder },
      { id: 'desc' },
    ];

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: {
          actorUser: {
            select: {
              id: true,
              fullName: true,
              role: true,
              phone: true,
              email: true,
            },
          },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }
}
