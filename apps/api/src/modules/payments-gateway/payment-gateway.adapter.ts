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
  verifyWebhookSignature(
    rawBody: string,
    timestamp: string,
    signature: string,
    nowMs?: number,
  ): boolean;
}

const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300; // ±5 minutes replay protection window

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
      signal: AbortSignal.timeout(8000),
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

  verifyWebhookSignature(
    rawBody: string,
    timestamp: string,
    signature: string,
    nowMs = Date.now(),
  ): boolean {
    const secret = process.env.CASHFREE_WEBHOOK_SECRET || this.secretKey;
    const trimmedTs = (timestamp ?? '').trim();
    const trimmedSig = (signature ?? '').trim();
    if (!secret || !trimmedTs || !trimmedSig) {
      return false;
    }

    // Enforce strict replay window (accepts 10-digit Unix seconds or 13-digit Unix ms)
    if (!/^\d{10,13}$/.test(trimmedTs)) {
      return false;
    }
    const parsedNum = Number(trimmedTs);
    if (!Number.isFinite(parsedNum)) {
      return false;
    }
    const tsMs = trimmedTs.length <= 10 ? parsedNum * 1000 : parsedNum;
    const toleranceSec = Number(
      process.env.CASHFREE_WEBHOOK_TOLERANCE_SECONDS || DEFAULT_WEBHOOK_TOLERANCE_SECONDS,
    );
    const maxSkewMs =
      Number.isFinite(toleranceSec) && toleranceSec > 0
        ? toleranceSec * 1000
        : DEFAULT_WEBHOOK_TOLERANCE_SECONDS * 1000;
    if (Math.abs(nowMs - tsMs) > maxSkewMs) {
      return false;
    }

    const expected = createHmac('sha256', secret)
      .update(`${trimmedTs}${rawBody}`)
      .digest('base64');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(trimmedSig, 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }
}
