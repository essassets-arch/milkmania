import { Module } from '@nestjs/common';
import { UploadsModule } from '../../common/uploads/uploads.module';
import { AuthModule } from '../auth/auth.module';
import { SettingsModule } from '../settings/settings.module';
import { ZonesModule } from '../zones/zones.module';
import { PublicStoreController } from './public-store.controller';
import { PublicStoreService } from './public-store.service';

@Module({
  imports: [AuthModule, ZonesModule, SettingsModule, UploadsModule],
  controllers: [PublicStoreController],
  providers: [PublicStoreService],
})
export class PublicStoreModule {}
