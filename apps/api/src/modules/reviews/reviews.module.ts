import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';
import { ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [ReviewsController],
  providers: [ReviewsService, ReceiptStorageService],
  exports: [ReviewsService],
})
export class ReviewsModule {}
