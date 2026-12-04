import { Module } from '@nestjs/common';
import { UploadsModule } from '../../common/uploads/uploads.module';
import { DeliveryBoysController } from './delivery-boys.controller';
import { DeliveryBoysService } from './delivery-boys.service';

@Module({
  imports: [UploadsModule],
  controllers: [DeliveryBoysController],
  providers: [DeliveryBoysService],
  exports: [DeliveryBoysService],
})
export class DeliveryBoysModule {}
