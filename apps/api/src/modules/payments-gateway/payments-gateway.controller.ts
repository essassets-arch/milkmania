import { Body, Controller, Headers, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { SkipCsrf } from '../../common/decorators/skip-csrf.decorator';
import {
  type CashfreeWebhookPayload,
  PaymentsGatewayService,
} from './payments-gateway.service';

@Controller('payments/webhooks')
export class PaymentsGatewayController {
  constructor(private readonly gatewayService: PaymentsGatewayService) {}

  @Post('cashfree')
  @Public()
  @SkipCsrf()
  handleCashfree(
    @Headers('x-webhook-timestamp') timestamp = '',
    @Headers('x-webhook-signature') signature = '',
    @Body() body: CashfreeWebhookPayload,
    @Req() req: Request & { rawBody?: Buffer },
  ) {
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(body ?? {});
    return this.gatewayService.handleCashfreeWebhook(rawBody, timestamp, signature, body);
  }
}
