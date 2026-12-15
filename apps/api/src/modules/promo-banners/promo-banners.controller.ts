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
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import {
  CreatePromoBannerDto,
  ListPromoBannersDto,
  UpdatePromoBannerDto,
} from './dto/promo-banners.dto';
import { PromoBannersService } from './promo-banners.service';

@Controller('promo-banners')
export class PromoBannersController {
  constructor(private readonly promoBannersService: PromoBannersService) {}

  @Get()
  @Authenticated()
  async list(
    @Query() query: ListPromoBannersDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.promoBannersService.list(query, user);
  }

  @Get(':id')
  @Authenticated()
  async getById(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.promoBannersService.getById(id, user);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_catalog', action: 'WRITE' },
  })
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreatePromoBannerDto,
    @Req() req: RequestWithContext,
  ) {
    return this.promoBannersService.create(dto, req);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_catalog', action: 'EDIT' },
  })
  async update(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdatePromoBannerDto,
    @Req() req: RequestWithContext,
  ) {
    return this.promoBannersService.update(id, dto, req);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_catalog', action: 'DELETE' },
  })
  async remove(
    @Param('id', ParseEntityIdPipe) id: string,
    @Req() req: RequestWithContext,
  ) {
    return this.promoBannersService.softDelete(id, req);
  }
}
