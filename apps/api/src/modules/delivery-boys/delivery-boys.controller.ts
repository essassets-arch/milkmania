import {
  BadRequestException,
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
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { DeliveryBoysService, type DeliveryBoyDocType } from './delivery-boys.service';
import { CreateDeliveryBoyDto } from './dto/create-delivery-boy.dto';
import { ListDeliveryBoysDto } from './dto/list-delivery-boys.dto';
import { UpdateDeliveryBoyDto } from './dto/update-delivery-boy.dto';

function parseDocType(docType: string): DeliveryBoyDocType {
  if (docType === 'aadhaar' || docType === 'pan' || docType === 'non-criminal') {
    return docType;
  }
  throw new BadRequestException({
    code: 'VALIDATION_ERROR',
    message: 'Document type must be aadhaar, pan, or non-criminal.',
    userMessage: 'Please choose Aadhaar Card, PAN Card, or Non-Criminal Certificate.',
  });
}

@Controller('delivery-boys')
@Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
@RequirePermissions('MANAGE_DELIVERY_BOYS')
export class DeliveryBoysController {
  constructor(private readonly deliveryBoysService: DeliveryBoysService) {}

  @Get()
  @RequireAuthority({
    ADMIN_STAFF: {
      anyOf: [
        { section: 'admin_delivery_boys', action: 'READ' },
        { section: 'admin_customers', action: 'READ' },
        { section: 'admin_zones', action: 'READ' },
        { section: 'admin_salaries', action: 'READ' },
        { section: 'admin_vendor_ops', action: 'READ' },
      ],
    },
    VENDOR: {
      anyOf: [
        { section: 'vendor_delivery_boys', action: 'READ' },
        { section: 'vendor_zones', action: 'READ' },
        { section: 'vendor_customers', action: 'READ' },
        { section: 'vendor_dispatch', action: 'READ' },
      ],
    },
  })
  async list(@Query() query: ListDeliveryBoysDto) {
    return this.deliveryBoysService.list(query);
  }

  @Post()
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_delivery_boys', action: 'WRITE' },
    VENDOR: { section: 'vendor_delivery_boys', action: 'WRITE' },
  })
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateDeliveryBoyDto,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveryBoysService.create(dto, req);
  }

  @Get(':id')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_delivery_boys', action: 'READ' },
    VENDOR: { section: 'vendor_delivery_boys', action: 'READ' },
  })
  async getById(@Param('id', ParseEntityIdPipe) id: string) {
    return this.deliveryBoysService.getById(id);
  }

  @Patch(':id')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_delivery_boys', action: 'EDIT' },
    VENDOR: { section: 'vendor_delivery_boys', action: 'EDIT' },
  })
  async update(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateDeliveryBoyDto,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveryBoysService.update(id, dto, req);
  }

  @Delete(':id')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_delivery_boys', action: 'DELETE' },
    VENDOR: { section: 'vendor_delivery_boys', action: 'DELETE' },
  })
  async deactivate(
    @Param('id', ParseEntityIdPipe) id: string,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveryBoysService.deactivate(id, req);
  }

  @Post(':id/documents/:docType')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_delivery_boys', action: 'WRITE' },
    VENDOR: { section: 'vendor_delivery_boys', action: 'WRITE' },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async uploadDocument(
    @Param('id', ParseEntityIdPipe) id: string,
    @Param('docType') docType: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveryBoysService.uploadDocument(id, parseDocType(docType), file, req);
  }

  @Get(':id/documents/:docType')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_delivery_boys', action: 'READ' },
    VENDOR: { section: 'vendor_delivery_boys', action: 'READ' },
  })
  async getDocument(
    @Param('id', ParseEntityIdPipe) id: string,
    @Param('docType') docType: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { stream, mimeType, sizeBytes } = await this.deliveryBoysService.getDocumentStream(
      id,
      parseDocType(docType),
    );
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Length', String(sizeBytes));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(stream);
  }

  @Delete(':id/documents/:docType')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_delivery_boys', action: 'DELETE' },
    VENDOR: { section: 'vendor_delivery_boys', action: 'DELETE' },
  })
  async deleteDocument(
    @Param('id', ParseEntityIdPipe) id: string,
    @Param('docType') docType: string,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveryBoysService.deleteDocument(id, parseDocType(docType), req);
  }
}
