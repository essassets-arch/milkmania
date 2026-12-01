import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { TicketPriority, TicketStatus, UserRole } from '@prisma/client';
import { getPlainErrorMessage, getTodayIst, TICKET_STATUS_LABELS } from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async createTicket(
    dto: {
      subject: string;
      category?: string;
      description: string;
      priority?: TicketPriority;
      orderId?: string;
      orderItemId?: string;
      complaintReason?: string;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    if (!actor.customerProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    if (dto.orderId) {
      const order = await this.prisma.addonOrder.findFirst({
        where: { id: dto.orderId, customerId: actor.customerProfileId },
        select: { id: true, status: true, updatedAt: true },
      });
      if (!order) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'We could not find that order on your account.',
          userMessage: 'We could not find that order on your account.',
        });
      }
      if (order.status === 'DELIVERED') {
        const hoursSinceDelivery =
          (Date.now() - order.updatedAt.getTime()) / (1000 * 60 * 60);
        if (hoursSinceDelivery > 24) {
          throw new BadRequestException({
            code: 'COMPLAINT_WINDOW_EXPIRED',
            message: 'Order complaints must be submitted within 24 hours of delivery.',
            userMessage: 'Order complaints must be submitted within 24 hours of delivery.',
          });
        }
      }
    }

    const ticketNumber = `TK-${getTodayIst().replace(/-/g, '').slice(2)}-${randomBytes(2).toString('hex').toUpperCase()}`;

    return this.prisma.runInTransaction(async (tx) => {
      const created = await tx.supportTicket.create({
        data: {
          ticketNumber,
          customerId: actor.customerProfileId!,
          subject: dto.subject.trim(),
          category: dto.category?.trim() || (dto.orderId ? 'ORDER_COMPLAINT' : 'GENERAL'),
          description: dto.description.trim(),
          priority: dto.priority ?? TicketPriority.MEDIUM,
          status: TicketStatus.OPEN,
          orderId: dto.orderId ?? null,
          orderItemId: dto.orderItemId ?? null,
          complaintReason: dto.complaintReason ?? null,
        },
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'SUPPORT_TICKET_CREATED',
          entityType: 'SupportTicket',
          entityId: created.id,
          after: { ticketNumber: created.ticketNumber, subject: created.subject },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
      return {
        ...created,
        statusLabel: TICKET_STATUS_LABELS[created.status] ?? created.status,
      };
    });
  }

  async listMyTickets(actor: AuthenticatedUser) {
    if (!actor.customerProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }
    const rows = await this.prisma.supportTicket.findMany({
      where: { customerId: actor.customerProfileId },
      orderBy: { createdAt: 'desc' },
      include: {
        messages: {
          where: { isInternal: false },
          orderBy: { createdAt: 'asc' },
          include: { senderUser: { select: { id: true, fullName: true, role: true } } },
        },
      },
    });
    return {
      items: rows.map((r) => ({
        ...r,
        statusLabel: TICKET_STATUS_LABELS[r.status] ?? r.status,
      })),
    };
  }

  async listAllTickets(status?: TicketStatus) {
    const rows = await this.prisma.supportTicket.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        customer: {
          select: { id: true, user: { select: { fullName: true, phone: true } } },
        },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: { senderUser: { select: { id: true, fullName: true, role: true } } },
        },
      },
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        ticketNumber: r.ticketNumber,
        customerId: r.customerId,
        customerName: r.customer.user.fullName,
        customerPhone: r.customer.user.phone,
        subject: r.subject,
        category: r.category,
        description: r.description,
        priority: r.priority,
        status: r.status,
        statusLabel: TICKET_STATUS_LABELS[r.status] ?? r.status,
        resolutionNote: r.resolutionNote,
        resolvedAt: r.resolvedAt,
        createdAt: r.createdAt,
        messages: r.messages.map((m) => ({
          id: m.id,
          message: m.message,
          isInternal: m.isInternal,
          senderName: m.senderUser.fullName,
          senderRole: m.senderUser.role,
          createdAt: m.createdAt,
        })),
      })),
    };
  }

  async replyToTicket(
    id: string,
    dto: { message: string; isInternal?: boolean },
    actor: AuthenticatedUser,
  ) {
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!ticket) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }
    if (
      actor.role === UserRole.CONSUMER &&
      ticket.customerId !== actor.customerProfileId
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: getPlainErrorMessage('FORBIDDEN'),
        userMessage: getPlainErrorMessage('FORBIDDEN'),
      });
    }

    return this.prisma.supportTicketMessage.create({
      data: {
        ticketId: id,
        senderUserId: actor.userId,
        message: dto.message.trim(),
        isInternal: actor.role === UserRole.CONSUMER ? false : Boolean(dto.isInternal),
      },
    });
  }

  async updateStatus(
    id: string,
    dto: { status: TicketStatus; resolutionNote?: string },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!ticket) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    return this.prisma.runInTransaction(async (tx) => {
      const updated = await tx.supportTicket.update({
        where: { id },
        data: {
          status: dto.status,
          ...(dto.resolutionNote !== undefined
            ? { resolutionNote: dto.resolutionNote.trim() || null }
            : {}),
          ...(dto.status === TicketStatus.RESOLVED || dto.status === TicketStatus.CLOSED
            ? { resolvedAt: new Date() }
            : {}),
        },
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'SUPPORT_TICKET_UPDATED',
          entityType: 'SupportTicket',
          entityId: id,
          after: { status: updated.status, resolutionNote: updated.resolutionNote },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
      return updated;
    });
  }
}
