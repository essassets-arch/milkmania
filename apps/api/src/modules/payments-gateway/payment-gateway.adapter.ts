import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';

export interface CreateGatewayOrderInput {
  gatewayOrderId: string;
  amountMinor: number;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
}

export interface CreateGatewayOrderResult {
  gateway: 'CASHFREE' | 'RAZORPAY';
  gatewayOrderId: string;
  paymentSessionId: string;
  mode: 'LIVE' | 'SANDBOX' | 'MOCK';
}

export interface PaymentGatewayAdapter {
  createOrderSession(input: CreateGatewayOrderInput): Promise<CreateGatewayOrderResult>;
  verifyWebhookSignature(rawBody: string, timestamp: string, signature: string): boolean;
}

@Injectable()
export class CashfreeGatewayAdapter implements PaymentGatewayAdapter {
  private readonly appId = process.env.CASHFREE_APP_ID ?? '';
  private readonly secretKey = process.env.CASHFREE_SECRET_KEY ?? '';
  private readonly envMode =
    (process.env.CASHFREE_ENV ?? 'SANDBOX').toUpperCase() === 'PRODUCTION'
      ? 'LIVE'
      : 'SANDBOX';

  async createOrderSession(
    input: CreateGatewayOrderInput,
  ): Promise<CreateGatewayOrderResult> {
    if (!this.appId || !this.secretKey) {
      return {
        gateway: 'CASHFREE',
        gatewayOrderId: input.gatewayOrderId,
        paymentSessionId: `cf_mock_session_${input.gatewayOrderId}`,
        mode: 'MOCK',
      };
    }

    const baseUrl =
      this.envMode === 'LIVE'
        ? 'https://api.cashfree.com/pg/orders'
        : 'https://sandbox.cashfree.com/pg/orders';

    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-version': '2023-08-01',
        'x-client-id': this.appId,
        'x-client-secret': this.secretKey,
      },
      body: JSON.stringify({
        order_id: input.gatewayOrderId,
        order_amount: Number((input.amountMinor / 100).toFixed(2)),
        order_currency: 'INR',
        customer_details: {
          customer_id: input.customerId,
          customer_name: input.customerName,
          customer_phone: input.customerPhone.replace(/[^\d]/g, '').slice(-10),
          ...(input.customerEmail ? { customer_email: input.customerEmail } : {}),
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Cashfree order creation failed with status ${res.status}`);
    }
    const json = (await res.json()) as { payment_session_id?: string };
    return {
      gateway: 'CASHFREE',
      gatewayOrderId: input.gatewayOrderId,
      paymentSessionId: json.payment_session_id ?? `cf_sess_${input.gatewayOrderId}`,
      mode: this.envMode,
    };
  }

  verifyWebhookSignature(rawBody: string, timestamp: string, signature: string): boolean {
    const secret = process.env.CASHFREE_WEBHOOK_SECRET || this.secretKey;
    if (!secret || !timestamp || !signature) {
      return false;
    }
    const expected = createHmac('sha256', secret)
      .update(`${timestamp}${rawBody}`)
      .digest('base64');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }
}
