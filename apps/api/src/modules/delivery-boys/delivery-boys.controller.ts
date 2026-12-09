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

  @Post(':id/documents/:docType')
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
  async deleteDocument(
    @Param('id', ParseEntityIdPipe) id: string,
    @Param('docType') docType: string,
    @Req() req: RequestWithContext,
  ) {
    return this.deliveryBoysService.deleteDocument(id, parseDocType(docType), req);
  }
}
