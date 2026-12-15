import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { TicketPriority, TicketStatus, UserRole } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { TicketsService } from './tickets.service';

class CreateTicketDto {
  @IsString()
  @MinLength(3)
  @MaxLength(140)
  subject!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  description!: string;

  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  orderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  orderItemId?: string;

  @IsOptional()
  @IsIn(['DAMAGED', 'MISSING', 'QUALITY', 'WEIGHT', 'LATE'])
  complaintReason?: 'DAMAGED' | 'MISSING' | 'QUALITY' | 'WEIGHT' | 'LATE';
}

class ReplyTicketDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message!: string;

  @IsOptional()
  @IsBoolean()
  isInternal?: boolean;
}

class UpdateTicketStatusDto {
  @IsEnum(TicketStatus)
  status!: TicketStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  resolutionNote?: string;
}

@Controller('tickets')
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Post()
  @Roles(UserRole.CONSUMER)
  create(
    @Body() dto: CreateTicketDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.ticketsService.createTicket(dto, user, req);
  }

  @Get('my')
  @Roles(UserRole.CONSUMER)
  listMy(@CurrentUser() user: AuthenticatedUser) {
    return this.ticketsService.listMyTickets(user);
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_TICKETS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_tickets', action: 'READ' },
  })
  listAll(@Query('status') status?: TicketStatus) {
    return this.ticketsService.listAllTickets(status);
  }

  @Post(':id/reply')
  @Roles(UserRole.CONSUMER, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_TICKETS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_tickets', action: 'WRITE' },
  })
  reply(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: ReplyTicketDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ticketsService.replyToTicket(id, dto, user);
  }

  @Patch(':id/status')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_TICKETS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_tickets', action: 'EDIT' },
  })
  updateStatus(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateTicketStatusDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.ticketsService.updateStatus(id, dto, user, req);
  }
}
