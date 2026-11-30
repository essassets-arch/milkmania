import { Module } from '@nestjs/common';
import { CashfreeGatewayAdapter } from './payment-gateway.adapter';
import { PaymentsGatewayController } from './payments-gateway.controller';
import { PaymentsGatewayService } from './payments-gateway.service';

@Module({
  controllers: [PaymentsGatewayController],
  providers: [CashfreeGatewayAdapter, PaymentsGatewayService],
  exports: [CashfreeGatewayAdapter, PaymentsGatewayService],
})
export class PaymentsGatewayModule {}
