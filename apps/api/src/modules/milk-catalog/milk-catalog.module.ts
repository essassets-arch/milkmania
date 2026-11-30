import { Module } from '@nestjs/common';
import { MilkCatalogController } from './milk-catalog.controller';
import { MilkCatalogService } from './milk-catalog.service';

@Module({
  controllers: [MilkCatalogController],
  providers: [MilkCatalogService],
  exports: [MilkCatalogService],
})
export class MilkCatalogModule {}
