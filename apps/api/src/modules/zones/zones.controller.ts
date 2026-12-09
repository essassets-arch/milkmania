import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { CreateZoneDto } from './dto/create-zone.dto';
import { DetectPincodesDto } from './dto/detect-pincodes.dto';
import { ListZonesDto } from './dto/list-zones.dto';
import { TestPointDto } from './dto/test-point.dto';
import { UpdateZoneDto } from './dto/update-zone.dto';
import { ZonesService } from './zones.service';

@Controller('zones')
export class ZonesController {
  constructor(private readonly zonesService: ZonesService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_ZONES')
  async list(@Query() query: ListZonesDto) {
    return this.zonesService.list(query);
  }

  @Get('search-place')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_ZONES')
  async searchPlace(@Query('q') q?: string) {
    return this.zonesService.searchPlaces(q ?? '');
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_ZONES')
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateZoneDto, @Req() req: RequestWithContext) {
    return this.zonesService.create(dto, req);
  }

  @Post('test-point')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_ZONES')
  @HttpCode(HttpStatus.OK)
  async testPoint(@Body() dto: TestPointDto) {
    return this.zonesService.testPoint(dto);
  }

  @Post('detect-pincodes')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_ZONES')
  @HttpCode(HttpStatus.OK)
  async detectPincodes(@Body() dto: DetectPincodesDto) {
    return this.zonesService.detectPincodesForPolygon(dto.geoJsonPolygon);
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_ZONES')
  async getById(@Param('id', ParseEntityIdPipe) id: string) {
    return this.zonesService.getById(id);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_ZONES')
  async update(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateZoneDto,
    @Req() req: RequestWithContext,
  ) {
    return this.zonesService.update(id, dto, req);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_ZONES')
  async softDelete(
    @Param('id', ParseEntityIdPipe) id: string,
    @Req() req: RequestWithContext,
  ) {
    return this.zonesService.softDelete(id, req);
  }
}
