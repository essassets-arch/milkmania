import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { SettingsService } from './settings.service';

class UpdateOperationalRulesDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(23)
  cutoffHourIst?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(59)
  cutoffMinuteIst?: number;

  @IsOptional()
  @IsBoolean()
  cutoffEnabled?: boolean;
}

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('operational-rules')
  @Authenticated()
  getOperationalRules() {
    return this.settingsService.getOperationalRules();
  }

  @Patch('operational-rules')
  @Roles(UserRole.SUPER_ADMIN)
  updateOperationalRules(
    @Body() dto: UpdateOperationalRulesDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.settingsService.updateOperationalRules(dto, user, req);
  }
}
