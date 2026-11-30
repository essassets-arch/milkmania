import { createHmac } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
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

  it('verifies valid HMAC-SHA256 webhook signature and rejects tampered payload', () => {
    const adapter = new CashfreeGatewayAdapter();
    const ts = '1732960000';
    const raw = JSON.stringify({ data: { order: { order_id: 'ORD_1' } } });
    const sig = createHmac('sha256', 'test_webhook_secret_123')
      .update(`${ts}${raw}`)
      .digest('base64');

    expect(adapter.verifyWebhookSignature(raw, ts, sig)).toBe(true);
    expect(adapter.verifyWebhookSignature(`${raw}tampered`, ts, sig)).toBe(false);
    expect(adapter.verifyWebhookSignature(raw, ts, 'bad_sig')).toBe(false);
  });

  it('throws UnauthorizedException on invalid webhook signature', async () => {
    const adapter = new CashfreeGatewayAdapter();
    const svc = new PaymentsGatewayService({} as never, {} as never, adapter);

    await expect(
      svc.handleCashfreeWebhook('{}', '12345', 'invalid', {}),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
