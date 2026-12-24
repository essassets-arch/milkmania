import { createHmac } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { PaymentGatewayStatus, PaymentMethod } from '@prisma/client';
import { CashfreeGatewayAdapter } from './payment-gateway.adapter';
import { PaymentsGatewayService } from './payments-gateway.service';

describe('CashfreeGatewayAdapter & PaymentsGatewayService', () => {
  const prevSecret = process.env.CASHFREE_WEBHOOK_SECRET;

  beforeEach(() => {
    process.env.CASHFREE_WEBHOOK_SECRET = 'test_webhook_secret_123';
  });

  afterAll(() => {
    process.env.CASHFREE_WEBHOOK_SECRET = prevSecret;
  });

  it('verifies fresh HMAC-SHA256 webhook signature and rejects tampered, stale, or future-skewed payloads', () => {
    const adapter = new CashfreeGatewayAdapter();
    const nowMs = Date.now();
    const freshTs = String(Math.floor(nowMs / 1000));
    const staleTs = String(Math.floor((nowMs - 10 * 60 * 1000) / 1000));
    const futureTs = String(Math.floor((nowMs + 10 * 60 * 1000) / 1000));
    const raw = JSON.stringify({ data: { order: { order_id: 'ORD_1' } } });

    const sign = (ts: string, body: string) =>
      createHmac('sha256', 'test_webhook_secret_123')
        .update(`${ts}${body}`)
        .digest('base64');

    expect(adapter.verifyWebhookSignature(raw, freshTs, sign(freshTs, raw), nowMs)).toBe(true);
    expect(adapter.verifyWebhookSignature(`${raw}tampered`, freshTs, sign(freshTs, raw), nowMs)).toBe(false);
    expect(adapter.verifyWebhookSignature(raw, freshTs, 'bad_sig', nowMs)).toBe(false);
    expect(adapter.verifyWebhookSignature(raw, staleTs, sign(staleTs, raw), nowMs)).toBe(false);
    expect(adapter.verifyWebhookSignature(raw, futureTs, sign(futureTs, raw), nowMs)).toBe(false);
    expect(adapter.verifyWebhookSignature(raw, 'not-a-timestamp', sign('not-a-timestamp', raw), nowMs)).toBe(false);
  });

  it('throws UnauthorizedException on invalid webhook signature', async () => {
    const adapter = new CashfreeGatewayAdapter();
    const svc = new PaymentsGatewayService({} as never, {} as never, adapter);

    await expect(
      svc.handleCashfreeWebhook('{}', '12345', 'invalid', {}),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('locks both payment_transactions and customer_profiles FOR UPDATE during webhook settlement', async () => {
    const adapter = new CashfreeGatewayAdapter();
    const ts = String(Math.floor(Date.now() / 1000));
    const payload = {
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: { order_id: 'CF_ORD_100', order_amount: 450 },
        payment: { cf_payment_id: '998877', payment_status: 'SUCCESS', payment_amount: 450 },
      },
    };
    const raw = JSON.stringify(payload);
    const sig = createHmac('sha256', 'test_webhook_secret_123')
      .update(`${ts}${raw}`)
      .digest('base64');

    const queryRaw = jest
      .fn()
      .mockResolvedValueOnce([{ id: 'ptx_1' }])
      .mockResolvedValueOnce([{ id: 'cp_1', user_id: 'usr_1', balance_minor: -45000 }]);
    const customerUpdate = jest.fn().mockResolvedValue({});
    const ledgerCreate = jest.fn().mockResolvedValue({});
    const tx = {
      $queryRaw: queryRaw,
      paymentTransaction: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ptx_1',
          orderId: 'ord_1',
          customerId: 'cp_1',
          amountMinor: 45000,
          status: PaymentGatewayStatus.PENDING,
          order: {
            id: 'ord_1',
            customerId: 'cp_1',
            paymentMethod: PaymentMethod.CASHFREE_ONLINE,
            orderNumber: 'OH-100',
          },
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      addonOrder: { update: jest.fn().mockResolvedValue({}) },
      customerProfile: { update: customerUpdate },
      ledgerEntry: { create: ledgerCreate },
    };
    const prisma = {
      runInTransaction: jest.fn(async (cb: (t: typeof tx) => Promise<unknown>) => cb(tx)),
    };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };

    const svc = new PaymentsGatewayService(prisma as never, audit as never, adapter);
    const res = await svc.handleCashfreeWebhook(raw, ts, sig, payload);

    expect(res).toEqual({ ok: true, gatewayOrderId: 'CF_ORD_100', status: PaymentGatewayStatus.PAID });
    expect(queryRaw).toHaveBeenCalledTimes(2);
    expect(customerUpdate).toHaveBeenCalledWith({
      where: { id: 'cp_1' },
      data: { balanceMinor: 0 },
    });
    expect(ledgerCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          customerId: 'cp_1',
          amountMinor: 45000,
          balanceAfterMinor: 0,
          idempotencyKey: 'cf_settle_CF_ORD_100',
        }),
      }),
    );
  });
});
