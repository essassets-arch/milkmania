import { Body, Controller, Get, Headers, Post, Req } from '@nestjs/common';
import { CodSourceType, UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { IsIstDateString } from '../../common/decorators/is-ist-date.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { CodCashService } from './cod-cash.service';

class RecordCodCollectionDto {
  @IsString()
  customerId!: string;

  @IsEnum(CodSourceType)
  sourceType!: CodSourceType;

  @IsOptional()
  @IsString()
  sourceId?: string;

  @IsOptional()
  @IsIstDateString()
  collectionDate?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountMinor!: number;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  notes?: string;
}

class ConfirmHandoverDto {
  @IsString()
  deliveryBoyId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountMinor!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  declaredMinor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  verifiedMinor?: number;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  notes?: string;
}

@Controller('cod-cash')
export class CodCashController {
  constructor(private readonly codCashService: CodCashService) {}

  @Get('balances')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_COD_CASH')
  @RequireAuthority({
    FINANCE: { section: 'finance_cod_cash', action: 'READ' },
    ADMIN_STAFF: { section: 'admin_cod_cash', action: 'READ' },
  })
  getBalances() {
    return this.codCashService.getBalances();
  }

  @Get('my')
  @Roles(UserRole.DELIVERY_BOY)
  @RequireAuthority({
    DELIVERY: {
      anyOf: [
        { section: 'delivery_account', action: 'READ' },
        { section: 'delivery_route', action: 'READ' },
      ],
    },
  })
  getMyCash(@CurrentUser() user: AuthenticatedUser) {
    return this.codCashService.getMyCash(user);
  }

  @Post('collect')
  @Roles(UserRole.DELIVERY_BOY)
  @RequireAuthority({
    DELIVERY: { section: 'delivery_route', action: 'WRITE' },
  })
  recordCollection(
    @Body() dto: RecordCodCollectionDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.codCashService.recordCollection(dto, user, req);
  }

  @Post('handovers')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_COD_CASH')
  @RequireAuthority({
    FINANCE: { section: 'finance_cod_cash', action: 'WRITE' },
    ADMIN_STAFF: { section: 'admin_cod_cash', action: 'WRITE' },
  })
  confirmHandover(
    @Body() dto: ConfirmHandoverDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.codCashService.confirmHandover(dto, user, req, idempotencyKey);
  }
}
