import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  formatInrFromMinor,
  getIstMonthBounds,
  getPlainErrorMessage,
  getTodayIst,
  PAYMENT_METHOD_LABELS,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EffectiveMilkResolver } from '../calendar/effective-milk.resolver';
import { buildInvoicePdfBuffer } from './simple-pdf.util';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly resolver: EffectiveMilkResolver,
  ) {}

  async generateOrderInvoicePdf(orderId: string, actor: AuthenticatedUser) {
    const order = await this.prisma.addonOrder.findUnique({
      where: { id: orderId },
      include: {
        customer: {
          include: { user: { select: { fullName: true, phone: true } } },
        },
        items: { orderBy: { id: 'asc' } },
      },
    });

    if (!order) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    if (
      actor.role === UserRole.CONSUMER &&
      order.customerId !== actor.customerProfileId
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: getPlainErrorMessage('FORBIDDEN'),
        userMessage: getPlainErrorMessage('FORBIDDEN'),
      });
    }

    const lines: Array<{ text: string; bold?: boolean; size?: number }> = [
      { text: 'ORGANIC HILLS - TAX & DELIVERY INVOICE', bold: true, size: 15 },
      { text: `Invoice / Order No: ${order.orderNumber}`, bold: true, size: 11 },
      { text: `Date: ${order.createdAt.toISOString().slice(0, 10)}` },
      { text: '' },
      { text: `Billed To: ${order.customer.user.fullName} (${order.customer.user.phone})`, bold: true },
      { text: `Address: ${order.deliveryAddress}` },
      { text: `Payment Mode: ${PAYMENT_METHOD_LABELS[order.paymentMethod] ?? order.paymentMethod}` },
      { text: '--------------------------------------------------------------------------' },
      { text: 'ITEMIZED DETAILS', bold: true, size: 11 },
    ];

    for (const item of order.items) {
      lines.push({
        text: `${item.productNameSnapshot} (${item.unitLabelSnapshot}) x ${item.quantity}   =   ${formatInrFromMinor(item.lineTotalMinor)}`,
      });
    }

    lines.push({ text: '--------------------------------------------------------------------------' });
    if (order.subtotalMinor > 0) {
      lines.push({ text: `Subtotal: ${formatInrFromMinor(order.subtotalMinor)}` });
    }
    if (order.discountMinor > 0) {
      lines.push({
        text: `Coupon Discount (${order.couponCode ?? ''}): -${formatInrFromMinor(order.discountMinor)}`,
      });
    }
    lines.push({
      text: `TOTAL PAYABLE: ${formatInrFromMinor(order.totalAmountMinor)}`,
      bold: true,
      size: 13,
    });
    if (order.onlinePayableMinor > 0 && order.codPayableMinor > 0) {
      lines.push({
        text: `Online Advance: ${formatInrFromMinor(order.onlinePayableMinor)} | Cash on Delivery: ${formatInrFromMinor(order.codPayableMinor)}`,
      });
    }

    return {
      filename: `OrganicHILLS-Invoice-${order.orderNumber}.pdf`,
      buffer: buildInvoicePdfBuffer(lines),
    };
  }

  async generateMonthlyStatementPdf(
    monthStr: string | undefined,
    requestedCustomerId: string | undefined,
    actor: AuthenticatedUser,
  ) {
    const ym = monthStr ?? getTodayIst().slice(0, 7);
    if (!MONTH_RE.test(ym)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Month must be in YYYY-MM format.',
        userMessage: 'Month must be in YYYY-MM format.',
      });
    }

    const customerId =
      actor.role === UserRole.CONSUMER ? actor.customerProfileId : requestedCustomerId;
    if (!customerId) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Customer ID is required for monthly statement.',
        userMessage: 'Customer ID is required for monthly statement.',
      });
    }

    const customer = await this.prisma.customerProfile.findFirst({
      where: { id: customerId, deletedAt: null },
      include: { user: { select: { fullName: true, phone: true, isActive: true } } },
    });
    if (!customer) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const [y, m] = ym.split('-').map(Number);
    const { startDate, endDate } = getIstMonthBounds(y!, m!);
    const resolved = await this.resolver.resolveForCustomersInDateRange(
      startDate,
      endDate,
      [
        {
          id: customer.id,
          approvalStatus: customer.approvalStatus,
          deletedAt: customer.deletedAt,
          isUserActive: customer.user.isActive,
        },
      ],
    );
    const days = resolved.byCustomer.get(customer.id) ?? [];
    let activeDeliveryDays = 0;
    let leaveDaysExcluded = 0;
    let totalLitresMl = 0;
    let milkAmountMinor = 0;
    for (const d of days) {
      if (d.onLeave) {
        leaveDaysExcluded += 1;
      } else if (d.isDeliverable && d.totalLitresMl > 0) {
        activeDeliveryDays += 1;
        totalLitresMl += d.totalLitresMl;
        milkAmountMinor += d.estimatedAmountMinor;
      }
    }

    const lines: Array<{ text: string; bold?: boolean; size?: number }> = [
      { text: 'ORGANIC HILLS - MONTHLY MILK STATEMENT', bold: true, size: 15 },
      { text: `Billing Period: ${ym} (${startDate} to ${endDate})`, bold: true, size: 11 },
      { text: '' },
      { text: `Customer: ${customer.user.fullName} (${customer.user.phone})`, bold: true },
      { text: `Address: ${customer.addressLine || 'On file'}` },
      { text: '--------------------------------------------------------------------------' },
      { text: `Active Milk Delivery Days: ${activeDeliveryDays} days` },
      { text: `Leave Days Excluded (Zero Charge): ${leaveDaysExcluded} days` },
      { text: `Total Milk Delivered: ${(totalLitresMl / 1000).toFixed(2)} Litres` },
      { text: '--------------------------------------------------------------------------' },
      {
        text: `TOTAL MILK BILL FOR ${ym}: ${formatInrFromMinor(milkAmountMinor)}`,
        bold: true,
        size: 13,
      },
      {
        text: `Current Account Balance: ${formatInrFromMinor(customer.balanceMinor)}`,
        bold: true,
      },
    ];

    return {
      filename: `OrganicHILLS-Milk-Statement-${ym}.pdf`,
      buffer: buildInvoicePdfBuffer(lines),
    };
  }
}
