import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AddonOrderStatus,
  LedgerDirection,
  LedgerEntryType,
  UserRole,
} from '@prisma/client';
import {
  dbDateToIstString,
  formatInrFromMinor,
  getIstMonthBounds,
  getPlainErrorMessage,
  getTodayIst,
  PAYMENT_METHOD_LABELS,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { istDateEndUtc, istDateStartUtc } from '../../common/utils/ist-range.util';
import { EffectiveMilkResolver } from '../calendar/effective-milk.resolver';
import { buildInvoicePdfBuffer } from './simple-pdf.util';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly resolver: EffectiveMilkResolver,
  ) {}

  private async getBusinessProfile() {
    const rule = await this.prisma.operationalRule.findUnique({
      where: { id: 'default' },
      select: {
        businessName: true,
        gstNumber: true,
        fssaiNumber: true,
      },
    });
    return {
      businessName: rule?.businessName?.trim() || 'Organic HILLS',
      gstNumber: rule?.gstNumber?.trim() || null,
      fssaiNumber: rule?.fssaiNumber?.trim() || null,
    };
  }

  async generateOrderInvoicePdf(orderId: string, actor: AuthenticatedUser) {
    const [order, business] = await Promise.all([
      this.prisma.addonOrder.findUnique({
        where: { id: orderId },
        include: {
          customer: {
            include: { user: { select: { fullName: true, phone: true } } },
          },
          items: { orderBy: { id: 'asc' } },
        },
      }),
      this.getBusinessProfile(),
    ]);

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

    const regMeta = [
      business.gstNumber ? `GSTIN: ${business.gstNumber}` : null,
      business.fssaiNumber ? `FSSAI: ${business.fssaiNumber}` : null,
    ]
      .filter(Boolean)
      .join('   |   ');

    const lines: Array<{ text: string; bold?: boolean; size?: number }> = [
      { text: `${business.businessName.toUpperCase()} - TAX & DELIVERY INVOICE`, bold: true, size: 15 },
      ...(regMeta ? [{ text: regMeta, size: 9.5 }] : []),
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
        text: `Coupon Discount${order.couponCode ? ` (${order.couponCode})` : ''}: -${formatInrFromMinor(order.discountMinor)}`,
      });
    }
    if (order.gstMinor > 0) {
      lines.push({
        text: `GST / Tax: ${formatInrFromMinor(order.gstMinor)}`,
      });
    }
    if (order.deliveryFeeMinor > 0) {
      lines.push({
        text: `Delivery Fee: ${formatInrFromMinor(order.deliveryFeeMinor)}`,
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
      buffer: buildInvoicePdfBuffer(
        lines,
        `${business.businessName} - Fresh Farm Milk & Organic Produce | Tax Invoice`,
      ),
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

    const [customer, business] = await Promise.all([
      this.prisma.customerProfile.findFirst({
        where: { id: customerId, deletedAt: null },
        include: { user: { select: { fullName: true, phone: true, isActive: true } } },
      }),
      this.getBusinessProfile(),
    ]);
    if (!customer) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const [y, m] = ym.split('-').map(Number);
    const { startDate, endDate } = getIstMonthBounds(y!, m!);
    const startUtc = istDateStartUtc(startDate);
    const endUtc = istDateEndUtc(endDate);

    const [resolved, addonAgg, periodLedger] = await Promise.all([
      this.resolver.resolveForCustomersInDateRange(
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
      ),
      this.prisma.addonOrder.aggregate({
        where: {
          customerId: customer.id,
          status: { not: AddonOrderStatus.CANCELLED },
          createdAt: { gte: startUtc, lte: endUtc },
        },
        _sum: { totalAmountMinor: true },
        _count: { id: true },
      }),
      this.prisma.ledgerEntry.findMany({
        where: {
          customerId: customer.id,
          createdAt: { gte: startUtc, lte: endUtc },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          entryType: true,
          direction: true,
          amountMinor: true,
          description: true,
          referenceDate: true,
          createdAt: true,
        },
      }),
    ]);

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

    const addonOrdersCount = addonAgg._count.id;
    const addonOrdersTotalMinor = addonAgg._sum.totalAmountMinor ?? 0;

    let adjustmentCreditsMinor = 0;
    let adjustmentDebitsMinor = 0;
    let paymentsReceivedMinor = 0;
    let paymentsCount = 0;
    const adjustmentRows: Array<{
      date: string;
      isCredit: boolean;
      amountMinor: number;
      description: string;
    }> = [];

    for (const entry of periodLedger) {
      if (
        entry.entryType === LedgerEntryType.MANUAL_ADJUSTMENT_CREDIT ||
        entry.entryType === LedgerEntryType.MANUAL_ADJUSTMENT_DEBIT
      ) {
        const isCredit = entry.direction === LedgerDirection.CREDIT;
        if (isCredit) {
          adjustmentCreditsMinor += entry.amountMinor;
        } else {
          adjustmentDebitsMinor += entry.amountMinor;
        }
        adjustmentRows.push({
          date: entry.referenceDate
            ? dbDateToIstString(entry.referenceDate)
            : entry.createdAt.toISOString().slice(0, 10),
          isCredit,
          amountMinor: entry.amountMinor,
          description: entry.description,
        });
      } else if (
        entry.direction === LedgerDirection.CREDIT &&
        (entry.entryType === LedgerEntryType.P2P_PAYMENT_CREDIT ||
          entry.entryType === LedgerEntryType.PREPAID_PACK_PURCHASE ||
          entry.entryType === LedgerEntryType.PREPAID_PACK_BONUS ||
          entry.entryType === LedgerEntryType.REFUND_CREDIT)
      ) {
        paymentsReceivedMinor += entry.amountMinor;
        paymentsCount += 1;
      }
    }

    const netAdjustmentsMinor = adjustmentDebitsMinor - adjustmentCreditsMinor;
    const netPeriodChargesMinor = milkAmountMinor + addonOrdersTotalMinor + netAdjustmentsMinor;
    const balanceQualifier =
      customer.balanceMinor < 0
        ? `${formatInrFromMinor(-customer.balanceMinor)} Due`
        : customer.balanceMinor > 0
          ? `${formatInrFromMinor(customer.balanceMinor)} Advance Credit`
          : 'Settled (Rs. 0.00)';

    const regMeta = [
      business.gstNumber ? `GSTIN: ${business.gstNumber}` : null,
      business.fssaiNumber ? `FSSAI: ${business.fssaiNumber}` : null,
    ]
      .filter(Boolean)
      .join('   |   ');

    const lines: Array<{ text: string; bold?: boolean; size?: number }> = [
      { text: `${business.businessName.toUpperCase()} - MONTHLY STATEMENT`, bold: true, size: 15 },
      ...(regMeta ? [{ text: regMeta, size: 9.5 }] : []),
      { text: `Billing Period: ${ym} (${startDate} to ${endDate})`, bold: true, size: 11 },
      { text: '' },
      { text: `Customer: ${customer.user.fullName} (${customer.user.phone})`, bold: true },
      { text: `Address: ${customer.addressLine || 'On file'}` },
      { text: '--------------------------------------------------------------------------' },
      { text: `Active Milk Delivery Days: ${activeDeliveryDays} days` },
      { text: `Leave Days Excluded (Zero Charge): ${leaveDaysExcluded} days` },
      { text: `Total Milk Delivered: ${(totalLitresMl / 1000).toFixed(2)} Litres` },
      { text: `Daily Milk Bill: ${formatInrFromMinor(milkAmountMinor)}` },
      {
        text: `Extra Product Orders (${addonOrdersCount}): ${formatInrFromMinor(addonOrdersTotalMinor)}`,
      },
      ...(adjustmentRows.length > 0
        ? [
            {
              text: `Billing Adjustments (${adjustmentRows.length}): ${netAdjustmentsMinor >= 0 ? '+' : '-'}${formatInrFromMinor(Math.abs(netAdjustmentsMinor))}`,
            },
          ]
        : []),
      {
        text: `Payments & Credits Received (${paymentsCount}): -${formatInrFromMinor(paymentsReceivedMinor)}`,
      },
      { text: '--------------------------------------------------------------------------' },
      {
        text: `NET PERIOD CHARGES (${ym}): ${formatInrFromMinor(netPeriodChargesMinor)}`,
        bold: true,
        size: 12.5,
      },
      {
        text: `CURRENT ACCOUNT BALANCE: ${balanceQualifier}`,
        bold: true,
        size: 12,
      },
    ];

    if (adjustmentRows.length > 0) {
      lines.push({ text: '' });
      lines.push({ text: 'BILLING ADJUSTMENTS DETAIL', bold: true, size: 10.5 });
      const shown = adjustmentRows.slice(0, 8);
      for (const adj of shown) {
        const sign = adj.isCredit ? 'Credit -' : 'Charge +';
        const cleanDesc = adj.description.slice(0, 52);
        lines.push({
          text: `${adj.date} | ${sign}${formatInrFromMinor(adj.amountMinor)} | ${cleanDesc}`,
          size: 9.5,
        });
      }
      if (adjustmentRows.length > shown.length) {
        lines.push({
          text: `... and ${adjustmentRows.length - shown.length} more adjustment(s) recorded in wallet ledger.`,
          size: 9,
        });
      }
    }

    return {
      filename: `OrganicHILLS-Milk-Statement-${ym}.pdf`,
      buffer: buildInvoicePdfBuffer(
        lines,
        `${business.businessName} - Fresh Farm Milk & Organic Produce | Monthly Statement`,
      ),
    };
  }
}
