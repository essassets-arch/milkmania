import { Module } from '@nestjs/common';
import { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';
import { ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';

@Module({
  controllers: [ReviewsController],
  providers: [ReviewsService, ReceiptStorageService],
  exports: [ReviewsService],
})
export class ReviewsModule {}
