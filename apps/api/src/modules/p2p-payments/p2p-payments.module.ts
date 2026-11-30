import { Module } from '@nestjs/common';
import { UploadsModule } from '../../common/uploads/uploads.module';
import { P2pPaymentsController } from './p2p-payments.controller';
import { P2pPaymentsService } from './p2p-payments.service';

@Module({
  imports: [UploadsModule],
  controllers: [P2pPaymentsController],
  providers: [P2pPaymentsService],
  exports: [P2pPaymentsService],
})
export class P2pPaymentsModule {}
