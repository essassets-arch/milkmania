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
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { CreateMilkPouchDto } from './dto/create-milk-pouch.dto';
import { ListMilkPouchesDto } from './dto/list-milk-pouches.dto';
import { UpdateMilkPouchDto } from './dto/update-milk-pouch.dto';
import { MilkCatalogService } from './milk-catalog.service';

@Controller('milk-pouches')
export class MilkCatalogController {
  constructor(private readonly milkCatalogService: MilkCatalogService) {}

  @Get()
  @Authenticated()
  async list(
    @Query() query: ListMilkPouchesDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.milkCatalogService.list(query, user);
  }

  @Get(':id')
  @Authenticated()
  async getById(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.milkCatalogService.getById(id, user);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_CATALOG')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_catalog', action: 'WRITE' },
  })
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateMilkPouchDto,
    @Req() req: RequestWithContext,
  ) {
    return this.milkCatalogService.create(dto, req);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_CATALOG')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_catalog', action: 'EDIT' },
  })
  async update(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateMilkPouchDto,
    @Req() req: RequestWithContext,
  ) {
    return this.milkCatalogService.update(id, dto, req);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_CATALOG')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_catalog', action: 'DELETE' },
  })
  async remove(
    @Param('id', ParseEntityIdPipe) id: string,
    @Req() req: RequestWithContext,
  ) {
    return this.milkCatalogService.softDelete(id, req);
  }
}
