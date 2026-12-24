import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  LedgerDirection,
  LedgerEntryType,
  PaymentGatewayStatus,
  PaymentMethod,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CashfreeGatewayAdapter } from './payment-gateway.adapter';

export interface CashfreeWebhookPayload {
  type?: string;
  data?: {
    order?: {
      order_id?: string;
      order_amount?: number;
    };
    payment?: {
      cf_payment_id?: string | number;
      payment_status?: string;
      payment_amount?: number;
    };
  };
}

@Injectable()
export class PaymentsGatewayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cashfree: CashfreeGatewayAdapter,
  ) {}

  async handleCashfreeWebhook(
    rawBody: string,
    timestamp: string,
    signature: string,
    payload: CashfreeWebhookPayload,
  ) {
    if (!this.cashfree.verifyWebhookSignature(rawBody, timestamp, signature)) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Invalid payment webhook signature.',
        userMessage: 'Invalid payment webhook signature.',
      });
    }

    const gatewayOrderId = payload?.data?.order?.order_id;
    const cfPaymentId = payload?.data?.payment?.cf_payment_id
      ? String(payload.data.payment.cf_payment_id)
      : null;
    const paymentStatus = (payload?.data?.payment?.payment_status ?? '').toUpperCase();

    if (!gatewayOrderId) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Missing order_id in webhook payload.',
        userMessage: 'Missing order_id in webhook payload.',
      });
    }

    const mappedStatus: PaymentGatewayStatus =
      paymentStatus === 'SUCCESS'
        ? PaymentGatewayStatus.PAID
        : paymentStatus === 'FAILED' || paymentStatus === 'USER_DROPPED'
          ? PaymentGatewayStatus.FAILED
          : PaymentGatewayStatus.PENDING;

    return this.prisma.runInTransaction(async (tx) => {
      const txRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM payment_transactions WHERE gateway_order_id = ${gatewayOrderId} FOR UPDATE
      `;
      if (txRows.length === 0) {
        return { ok: true, ignored: true };
      }

      const paymentTx = await tx.paymentTransaction.findUnique({
        where: { gatewayOrderId },
        include: {
          order: { select: { id: true, customerId: true, paymentMethod: true, orderNumber: true } },
        },
      });
      if (!paymentTx) {
        return { ok: true, ignored: true };
      }

      // Idempotent guard: never double-credit an already settled transaction
      if (paymentTx.status === PaymentGatewayStatus.PAID) {
        return { ok: true, alreadySettled: true, gatewayOrderId };
      }

      await tx.paymentTransaction.update({
        where: { id: paymentTx.id },
        data: {
          status: mappedStatus,
          gatewayPaymentId: cfPaymentId,
          rawWebhookJson: payload as unknown as object,
        },
      });

      const orderGatewayStatus =
        mappedStatus === PaymentGatewayStatus.PAID
          ? paymentTx.order.paymentMethod === PaymentMethod.PARTIAL_COD
            ? PaymentGatewayStatus.PARTIALLY_PAID
            : PaymentGatewayStatus.PAID
          : mappedStatus;

      await tx.addonOrder.update({
        where: { id: paymentTx.orderId },
        data: { paymentGatewayStatus: orderGatewayStatus },
      });

      if (mappedStatus === PaymentGatewayStatus.PAID && paymentTx.amountMinor > 0) {
        const lockedCustomers = await tx.$queryRaw<
          Array<{ id: string; user_id: string; balance_minor: number }>
        >`
          SELECT id, user_id, balance_minor
          FROM customer_profiles
          WHERE id = ${paymentTx.customerId}
          FOR UPDATE
        `;
        const customer = lockedCustomers[0];
        if (customer) {
          const nextBalance = customer.balance_minor + paymentTx.amountMinor;
          await tx.customerProfile.update({
            where: { id: customer.id },
            data: { balanceMinor: nextBalance },
          });
          await tx.ledgerEntry.create({
            data: {
              customerId: customer.id,
              entryType: LedgerEntryType.P2P_PAYMENT_CREDIT,
              direction: LedgerDirection.CREDIT,
              amountMinor: paymentTx.amountMinor,
              balanceAfterMinor: nextBalance,
              description: `Online payment via Cashfree for ${paymentTx.order.orderNumber}`,
              addonOrderId: paymentTx.orderId,
              createdByUserId: customer.user_id,
              idempotencyKey: `cf_settle_${gatewayOrderId}`,
            },
          });
        }
      }

      await this.audit.log(
        {
          actorUserId: null,
          actorRole: null,
          action: 'PAYMENT_WEBHOOK_PROCESSED',
          entityType: 'PaymentTransaction',
          entityId: paymentTx.id,
          after: { gatewayOrderId, status: mappedStatus, cfPaymentId },
        },
        tx,
      );

      return { ok: true, gatewayOrderId, status: mappedStatus };
    });
  }
}
