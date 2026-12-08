import { Module } from '@nestjs/common';
import { VendorModule } from '../vendor/vendor.module';
import { V3CommerceController } from './v3-commerce.controller';
import { V3CommerceService } from './v3-commerce.service';

@Module({
  imports: [VendorModule],
  controllers: [V3CommerceController],
  providers: [V3CommerceService],
  exports: [V3CommerceService],
})
export class V3CommerceModule {}
