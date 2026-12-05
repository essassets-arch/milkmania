import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { ReviewsService } from './reviews.service';

class SubmitReviewDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;

  @IsOptional()
  @IsString()
  addonOrderId?: string;

  @IsOptional()
  @IsString()
  addonProductId?: string;
}

class ModerateReviewDto {
  @IsBoolean()
  isApproved!: boolean;
}

@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Get('public')
  @Public()
  listPublic() {
    return this.reviewsService.listPublicReviews();
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_REVIEWS')
  listAdmin() {
    return this.reviewsService.listAdminReviews();
  }

  @Post()
  @Roles(UserRole.CONSUMER)
  @UseInterceptors(
    FileInterceptor('media', {
      storage: memoryStorage(),
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  submit(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: SubmitReviewDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.reviewsService.submitReview(file, dto, user);
  }

  @Patch(':id/moderate')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_REVIEWS')
  moderate(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: ModerateReviewDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.reviewsService.moderate(id, dto.isApproved, user, req);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  remove(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.reviewsService.remove(id, user, req);
  }

  @Get(':id/media')
  @Public()
  async getMedia(
    @Param('id', ParseEntityIdPipe) id: string,
    @Headers('range') rangeHeader: string | undefined,
    @Res() res: Response,
  ) {
    const file = await this.reviewsService.getMediaStream(id, rangeHeader);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (file.acceptRanges) {
      res.setHeader('Accept-Ranges', 'bytes');
    }
    if (file.isPartial && file.start !== undefined && file.end !== undefined) {
      const chunkSize = file.end - file.start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${file.start}-${file.end}/${file.sizeBytes}`);
      res.setHeader('Content-Length', String(chunkSize));
    } else {
      res.setHeader('Content-Length', String(file.sizeBytes));
    }
    file.stream.pipe(res);
  }
}
