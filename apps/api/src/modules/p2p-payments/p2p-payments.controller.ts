import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { CreateP2pPaymentDto } from './dto/create-p2p-payment.dto';
import {
  ListMyP2pPaymentsDto,
  ListP2pPaymentsDto,
} from './dto/list-p2p-payments.dto';
import {
  ApproveP2pPaymentDto,
  OverrideP2pPaymentDto,
  RejectP2pPaymentDto,
} from './dto/review-p2p-payment.dto';
import { P2pPaymentsService } from './p2p-payments.service';

@Controller('p2p-payments')
export class P2pPaymentsController {
  constructor(private readonly p2pPaymentsService: P2pPaymentsService) {}

  @Post()
  @Roles(UserRole.CONSUMER)
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('screenshot', {
      storage: memoryStorage(),
      limits: {
        fileSize: Number(process.env.MAX_UPLOAD_BYTES || 5242880),
        files: 1,
      },
    }),
  )
  async submit(
    @Body() dto: CreateP2pPaymentDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.p2pPaymentsService.submit(dto, file, user, req);
  }

  @Get('my')
  @Roles(UserRole.CONSUMER)
  async listMy(
    @Query() query: ListMyP2pPaymentsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.p2pPaymentsService.listMy(query, user);
  }

  @Get()
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('VIEW_FINANCE')
  @RequireAuthority({
    FINANCE: {
      anyOf: [
        { section: 'finance_payments', action: 'READ' },
        { section: 'finance_accounts', action: 'READ' },
        { section: 'finance_overview', action: 'READ' },
      ],
    },
    ADMIN_STAFF: {
      anyOf: [
        { section: 'admin_payments', action: 'READ' },
        { section: 'admin_finance', action: 'READ' },
      ],
    },
  })
  async listAll(@Query() query: ListP2pPaymentsDto) {
    return this.p2pPaymentsService.listAll(query);
  }

  @Get(':id')
  @Roles(UserRole.CONSUMER, UserRole.FINANCE, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('VIEW_FINANCE')
  @RequireAuthority({
    FINANCE: {
      anyOf: [
        { section: 'finance_payments', action: 'READ' },
        { section: 'finance_accounts', action: 'READ' },
      ],
    },
    ADMIN_STAFF: {
      anyOf: [
        { section: 'admin_payments', action: 'READ' },
        { section: 'admin_finance', action: 'READ' },
      ],
    },
  })
  async getById(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.p2pPaymentsService.getById(id, user);
  }

  @Get(':id/screenshot')
  @Roles(UserRole.CONSUMER, UserRole.FINANCE, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('VIEW_FINANCE')
  @RequireAuthority({
    FINANCE: {
      anyOf: [
        { section: 'finance_payments', action: 'READ' },
        { section: 'finance_accounts', action: 'READ' },
      ],
    },
    ADMIN_STAFF: {
      anyOf: [
        { section: 'admin_payments', action: 'READ' },
        { section: 'admin_finance', action: 'READ' },
      ],
    },
  })
  async getScreenshot(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.p2pPaymentsService.getScreenshotStream(id, user);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return result.streamable;
  }

  @Post(':id/approve')
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN)
  @RequireAuthority({
    FINANCE: { section: 'finance_payments', action: 'EDIT' },
  })
  @HttpCode(HttpStatus.OK)
  async approve(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: ApproveP2pPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.p2pPaymentsService.approve(id, dto, user, req);
  }

  @Post(':id/reject')
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN)
  @RequireAuthority({
    FINANCE: { section: 'finance_payments', action: 'EDIT' },
  })
  @HttpCode(HttpStatus.OK)
  async reject(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: RejectP2pPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.p2pPaymentsService.reject(id, dto, user, req);
  }

  @Post(':id/override')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async override(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: OverrideP2pPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.p2pPaymentsService.override(id, dto, user, req);
  }
}
