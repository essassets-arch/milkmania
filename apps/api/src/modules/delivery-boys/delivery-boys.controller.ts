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
import { Roles } from '../../common/decorators/roles.decorator';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { DeliveryBoysService } from './delivery-boys.service';
import { CreateDeliveryBoyDto } from './dto/create-delivery-boy.dto';
import { ListDeliveryBoysDto } from './dto/list-delivery-boys.dto';
import { UpdateDeliveryBoyDto } from './dto/update-delivery-boy.dto';

@Controller('delivery-boys')
@Roles(UserRole.SUPER_ADMIN)
export class DeliveryBoysController {
  constructor(private readonly deliveryBoysService: DeliveryBoysService) {}

  @Get()
  async list(@Query() query: ListDeliveryBoysDto) {
    return this.deliveryBoysService.list(query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateDeliveryBoyDto,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveryBoysService.create(dto, req);
  }

  @Get(':id')
  async getById(@Param('id', ParseEntityIdPipe) id: string) {
    return this.deliveryBoysService.getById(id);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateDeliveryBoyDto,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveryBoysService.update(id, dto, req);
  }

  @Delete(':id')
  async deactivate(
    @Param('id', ParseEntityIdPipe) id: string,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveryBoysService.deactivate(id, req);
  }
}
