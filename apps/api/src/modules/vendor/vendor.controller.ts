import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { UserRole, VendorProductCategory } from '@prisma/client';
import { VENDOR_PRODUCT_CATEGORIES } from '@milkmania/shared';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import type { Response } from 'express';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { IsIstDateString } from '../../common/decorators/is-ist-date.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { VendorService, type VendorAlertsResponse } from './vendor.service';

class VendorSuppliedProductInputDto {
  @IsIn(VENDOR_PRODUCT_CATEGORIES)
  category!: VendorProductCategory;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  productName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  weightLabel!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  priceMinor!: number;
}

class CreateVendorDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null && v !== '')
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  companyName?: string;

  @IsString()
  @MinLength(8)
  @MaxLength(20)
  @Matches(/^(?=(?:.*\d){10,15})\+?[0-9\s()-]{10,20}$/, {
    message: 'Please enter a valid 10-digit phone number.',
  })
  phone!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsString()
  @MinLength(8)
  @MaxLength(100)
  password!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  ratePerLitreMinor?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  locationAddress?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VendorSuppliedProductInputDto)
  suppliedProducts?: VendorSuppliedProductInputDto[];
}

class UpdateVendorDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  companyName?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(20)
  @Matches(/^(?=(?:.*\d){10,15})\+?[0-9\s()-]{10,20}$/, {
    message: 'Please enter a valid 10-digit phone number.',
  })
  phone?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null && v !== '')
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null && v !== '')
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  password?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  ratePerLitreMinor?: number;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(300)
  locationAddress?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(300)
  notes?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VendorSuppliedProductInputDto)
  suppliedProducts?: VendorSuppliedProductInputDto[];
}

class UpsertVendorBatchDto {
  @IsIstDateString()
  supplyDate!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  totalImportedPouches!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  totalImportedVolumeMl?: number;

  @IsOptional()
  @IsString()
  vendorId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VendorSuppliedProductInputDto)
  suppliedProducts?: VendorSuppliedProductInputDto[];
}

class AllocationItemDto {
  @IsString()
  deliveryBoyId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  allocatedPouches!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  allocatedVolumeMl?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;
}

class SetBatchAllocationsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AllocationItemDto)
  allocations!: AllocationItemDto[];
}

class UpdateReturnsDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  returnedPouches!: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;
}

class ReviewLeakageDto {
  @IsIn(['APPROVE', 'REJECT'])
  decision!: 'APPROVE' | 'REJECT';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reviewNote?: string;
}

class DateQueryDto {
  @IsOptional()
  @IsIstDateString()
  date?: string;

  @IsOptional()
  @IsIstDateString()
  fromDate?: string;

  @IsOptional()
  @IsIstDateString()
  toDate?: string;
}

@Controller('vendor')
export class VendorController {
  constructor(private readonly vendorService: VendorService) {}

  @Get('vendors')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_VENDOR_OPS')
  @RequireAuthority({
    ADMIN_STAFF: {
      anyOf: [
        { section: 'admin_vendor_ops', action: 'READ' },
        { section: 'admin_zones', action: 'READ' },
      ],
    },
    FINANCE: { section: 'finance_supply', action: 'READ' },
    VENDOR: {
      anyOf: [
        { section: 'vendor_dispatch', action: 'READ' },
        { section: 'vendor_zones', action: 'READ' },
      ],
    },
  })
  listVendors() {
    return this.vendorService.listVendors();
  }

  @Post('vendors')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_VENDOR_OPS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_vendor_ops', action: 'WRITE' },
  })
  createVendor(
    @Body() dto: CreateVendorDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.vendorService.createVendor(dto, user, req);
  }

  @Patch('vendors/:id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_VENDOR_OPS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_vendor_ops', action: 'EDIT' },
  })
  updateVendor(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateVendorDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.vendorService.updateVendor(id, dto, user, req);
  }

  @Delete('vendors/:id')
  @Roles(UserRole.SUPER_ADMIN)
  deleteVendor(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.vendorService.deleteVendor(id, user, req);
  }

  @Get('alerts')
  @Roles(UserRole.VENDOR, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_VENDOR_OPS')
  @RequireAuthority({
    VENDOR: { section: 'vendor_alerts', action: 'READ' },
    ADMIN_STAFF: { section: 'admin_vendor_ops', action: 'READ' },
  })
  getAlerts(@CurrentUser() user: AuthenticatedUser): Promise<VendorAlertsResponse> {
    return this.vendorService.getVendorAlerts(user);
  }

  @Get('demand')
  @Roles(UserRole.VENDOR, UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_VENDOR_OPS')
  @RequireAuthority({
    VENDOR: { section: 'vendor_dispatch', action: 'READ' },
    ADMIN_STAFF: { section: 'admin_vendor_ops', action: 'READ' },
    FINANCE: { section: 'finance_supply', action: 'READ' },
  })
  getDemand(@Query() query: DateQueryDto) {
    if (query.fromDate && query.toDate && query.fromDate !== query.toDate) {
      return this.vendorService.getDemandForRange(query.fromDate, query.toDate);
    }
    return this.vendorService.getDemandForDate(query.fromDate ?? query.date);
  }

  @Post('batches')
  @Roles(UserRole.VENDOR, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_VENDOR_OPS')
  @RequireAuthority({
    VENDOR: {
      anyOf: [
        { section: 'vendor_dispatch', action: 'WRITE' },
        { section: 'vendor_dispatch', action: 'EDIT' },
      ],
    },
    ADMIN_STAFF: {
      anyOf: [
        { section: 'admin_vendor_ops', action: 'WRITE' },
        { section: 'admin_vendor_ops', action: 'EDIT' },
      ],
    },
  })
  upsertBatch(
    @Body() dto: UpsertVendorBatchDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.vendorService.upsertDailyBatch(dto, user, req);
  }

  @Post('batches/:id/allocations')
  @Roles(UserRole.VENDOR, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_VENDOR_OPS')
  @RequireAuthority({
    VENDOR: {
      anyOf: [
        { section: 'vendor_dispatch', action: 'WRITE' },
        { section: 'vendor_dispatch', action: 'EDIT' },
      ],
    },
    ADMIN_STAFF: {
      anyOf: [
        { section: 'admin_vendor_ops', action: 'WRITE' },
        { section: 'admin_vendor_ops', action: 'EDIT' },
      ],
    },
  })
  setBatchAllocations(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: SetBatchAllocationsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.vendorService.setBatchAllocations(id, dto.allocations, user, req);
  }

  @Patch('allocations/:id/returns')
  @Roles(UserRole.VENDOR, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_VENDOR_OPS')
  @RequireAuthority({
    VENDOR: { section: 'vendor_reconciliation', action: 'EDIT' },
    ADMIN_STAFF: { section: 'admin_vendor_ops', action: 'EDIT' },
  })
  updateReturns(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateReturnsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.vendorService.updateReturnedPouches(
      id,
      dto.returnedPouches,
      dto.notes,
      user,
      req,
    );
  }

  @Get('reconciliation')
  @Roles(UserRole.VENDOR, UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_VENDOR_OPS')
  @RequireAuthority({
    VENDOR: {
      anyOf: [
        { section: 'vendor_reconciliation', action: 'READ' },
        { section: 'vendor_dispatch', action: 'READ' },
      ],
    },
    ADMIN_STAFF: { section: 'admin_vendor_ops', action: 'READ' },
    FINANCE: { section: 'finance_supply', action: 'READ' },
  })
  getReconciliation(
    @Query() query: DateQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.vendorService.getReconciliation(
      query.date,
      user,
      query.fromDate,
      query.toDate,
    );
  }

  @Post('leakage/:id/review')
  @Roles(UserRole.VENDOR, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_VENDOR_OPS')
  @RequireAuthority({
    VENDOR: {
      anyOf: [
        { section: 'vendor_reconciliation', action: 'EDIT' },
        { section: 'vendor_alerts', action: 'EDIT' },
      ],
    },
    ADMIN_STAFF: { section: 'admin_vendor_ops', action: 'EDIT' },
  })
  reviewLeakage(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: ReviewLeakageDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.vendorService.reviewLeakageClaim(
      id,
      dto.decision,
      dto.reviewNote,
      user,
      req,
    );
  }

  @Get('leakage/:id/photo')
  @Roles(
    UserRole.VENDOR,
    UserRole.SUPER_ADMIN,
    UserRole.FINANCE,
    UserRole.DELIVERY_BOY,
    UserRole.STAFF,
  )
  @RequirePermissions('MANAGE_VENDOR_OPS')
  @RequireAuthority({
    VENDOR: {
      anyOf: [
        { section: 'vendor_reconciliation', action: 'READ' },
        { section: 'vendor_alerts', action: 'READ' },
      ],
    },
    ADMIN_STAFF: { section: 'admin_vendor_ops', action: 'READ' },
    FINANCE: { section: 'finance_supply', action: 'READ' },
    DELIVERY: { section: 'delivery_route', action: 'READ' },
  })
  async getLeakagePhoto(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const file = await this.vendorService.getLeakagePhotoFile(id, user);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    file.stream.pipe(res);
  }
}
