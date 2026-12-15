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
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { CreateSupplyDto } from './dto/create-supply.dto';
import { ListSupplyDto, ReconciliationQueryDto } from './dto/list-supply.dto';
import { UpdateSupplyDto } from './dto/update-supply.dto';
import { SupplyService } from './supply.service';

@Controller('supply')
export class SupplyController {
  constructor(private readonly supplyService: SupplyService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequireAuthority({
    FINANCE: { section: 'finance_supply', action: 'READ' },
    ADMIN_STAFF: { section: 'admin_supply', action: 'READ' },
  })
  async list(@Query() query: ListSupplyDto) {
    return this.supplyService.list(query);
  }

  @Get('reconciliation')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequireAuthority({
    FINANCE: { section: 'finance_supply', action: 'READ' },
    ADMIN_STAFF: { section: 'admin_supply', action: 'READ' },
  })
  async reconciliation(@Query() query: ReconciliationQueryDto) {
    return this.supplyService.getReconciliation(query.date);
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequireAuthority({
    FINANCE: { section: 'finance_supply', action: 'READ' },
    ADMIN_STAFF: { section: 'admin_supply', action: 'READ' },
  })
  async getById(@Param('id', ParseEntityIdPipe) id: string) {
    return this.supplyService.getById(id);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_supply', action: 'WRITE' },
  })
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateSupplyDto,
    @Req() req: RequestWithContext,
  ) {
    return this.supplyService.create(dto, req);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_supply', action: 'EDIT' },
  })
  async update(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateSupplyDto,
    @Req() req: RequestWithContext,
  ) {
    return this.supplyService.update(id, dto, req);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_supply', action: 'DELETE' },
  })
  async remove(
    @Param('id', ParseEntityIdPipe) id: string,
    @Req() req: RequestWithContext,
  ) {
    return this.supplyService.softDelete(id, req);
  }
}
