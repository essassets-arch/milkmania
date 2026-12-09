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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { memoryStorage } from 'multer';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { IsIstDateString } from '../../common/decorators/is-ist-date.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { DeliveriesService } from './deliveries.service';
import { RouteQueryDto } from './dto/route-query.dto';

class CreateSocietyGroupDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @IsString()
  zoneId?: string;
}

class UpdateSocietyGroupDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

class GroupOrderItemDto {
  @IsString()
  id!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder!: number;
}

class CustomerOrderItemDto {
  @IsString()
  customerId!: string;

  @IsOptional()
  @IsString()
  societyGroupId?: string | null;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  routeSequenceOrder!: number;
}

class UpdateSequenceDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => GroupOrderItemDto)
  groupOrders?: GroupOrderItemDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CustomerOrderItemDto)
  customerOrders!: CustomerOrderItemDto[];
}

class MarkDeliveredDto {
  @IsString()
  customerId!: string;

  @IsOptional()
  @IsIstDateString()
  date?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  codCollectedMinor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  deliveryLatitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  deliveryLongitude?: number;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  notes?: string;
}

class SubmitLeakageClaimDto {
  @IsOptional()
  @IsIstDateString()
  date?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  wastedPouches!: number;

  @IsOptional()
  @IsString()
  capturedAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  captureLatitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  captureLongitude?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

class ListOtherOrdersQueryDto {
  @IsOptional()
  @IsIn([
    'ALL',
    'ACTIVE',
    'PLACED',
    'CONFIRMED',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
  ])
  status?:
    | 'ALL'
    | 'ACTIVE'
    | 'PLACED'
    | 'CONFIRMED'
    | 'OUT_FOR_DELIVERY'
    | 'DELIVERED'
    | 'CANCELLED';

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

class PartnerUpdateOrderStatusDto {
  @IsIn(['OUT_FOR_DELIVERY', 'DELIVERED'])
  status!: 'OUT_FOR_DELIVERY' | 'DELIVERED';
}

@Controller('deliveries')
@Roles(UserRole.DELIVERY_BOY)
export class DeliveriesController {
  constructor(private readonly deliveriesService: DeliveriesService) {}

  @Get('today')
  async getToday(@CurrentUser() user: AuthenticatedUser) {
    return this.deliveriesService.getRouteForDate(user);
  }

  @Get('route')
  async getRoute(
    @Query() query: RouteQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.deliveriesService.getRouteForDate(user, query.date);
  }

  @Get('other-orders')
  async listOtherOrders(
    @Query() query: ListOtherOrdersQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.deliveriesService.listOtherOrdersForPartner(user, query);
  }

  @Patch('other-orders/:id/status')
  async updateOtherOrderStatus(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: PartnerUpdateOrderStatusDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveriesService.updateOtherOrderStatusForPartner(
      id,
      dto.status,
      user,
      req,
    );
  }

  @Get('society-groups')
  listSocietyGroups(@CurrentUser() user: AuthenticatedUser) {
    return this.deliveriesService.listSocietyGroups(user);
  }

  @Post('society-groups')
  createSocietyGroup(
    @Body() dto: CreateSocietyGroupDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.deliveriesService.createSocietyGroup(dto, user);
  }

  @Patch('society-groups/:id')
  updateSocietyGroup(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateSocietyGroupDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.deliveriesService.updateSocietyGroup(id, dto, user);
  }

  @Delete('society-groups/:id')
  deleteSocietyGroup(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.deliveriesService.deleteSocietyGroup(id, user);
  }

  @Patch('sequence')
  updateSequence(
    @Body() dto: UpdateSequenceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.deliveriesService.updateSequence(dto, user);
  }

  @Post('mark-delivered')
  markDelivered(
    @Body() dto: MarkDeliveredDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveriesService.markDelivered(dto, user, req);
  }

  @Post('leakage-claims')
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  submitLeakageClaim(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: SubmitLeakageClaimDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveriesService.submitLeakageClaim(file, dto, user, req);
  }

  @Post('optimize-sequence')
  @Roles(UserRole.DELIVERY_BOY)
  optimizeSequence(@CurrentUser() user: AuthenticatedUser) {
    return this.deliveriesService.optimizeSequenceByProximity(user);
  }

  @Post('auto-assign/:customerId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  autoAssignRider(
    @Param('customerId', ParseEntityIdPipe) customerId: string,
    @Body() body: { apply?: boolean },
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveriesService.autoAssignRiderForCustomer(
      customerId,
      Boolean(body?.apply),
      actor,
      req,
    );
  }
}
