import { Module } from '@nestjs/common';
import { PaymentsGatewayModule } from '../payments-gateway/payments-gateway.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [PaymentsGatewayModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
