import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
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
import { RequireAuthority } from '../../common/decorators/authority.decorator';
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
  @MaxLength(64)
  addonOrderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  addonProductId?: string;
}

class ModerateReviewDto {
  @IsBoolean()
  isApproved!: boolean;
}

class ReplyReviewDto {
  @IsString()
  @MaxLength(1000)
  adminReply!: string;
}

@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Get('public')
  @Public()
  listPublic(
    @Query('productId') productId?: string,
    @Query('rating') rating?: string,
    @Query('hasMedia') hasMedia?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedRating = rating ? Number.parseInt(rating, 10) : undefined;
    const parsedPage = page ? Number.parseInt(page, 10) : undefined;
    const parsedLimit = limit ? Number.parseInt(limit, 10) : undefined;
    return this.reviewsService.listPublicReviews({
      productId: productId?.trim() || undefined,
      rating:
        parsedRating && Number.isFinite(parsedRating) && parsedRating >= 1 && parsedRating <= 5
          ? parsedRating
          : undefined,
      hasMedia: hasMedia === 'true' || hasMedia === '1',
      page:
        parsedPage && Number.isFinite(parsedPage) && parsedPage >= 1
          ? Math.min(parsedPage, 1000000)
          : undefined,
      limit:
        parsedLimit && Number.isFinite(parsedLimit) && parsedLimit > 0
          ? Math.min(parsedLimit, 100)
          : undefined,
    });
  }

  @Get('my')
  @Roles(UserRole.CONSUMER)
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.reviewsService.listMyReviews(user);
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_REVIEWS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_reviews', action: 'READ' },
  })
  listAdmin(
    @Query('status') status?: string,
    @Query('rating') rating?: string,
    @Query('productId') productId?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedRating = rating ? Number.parseInt(rating, 10) : undefined;
    const parsedPage = page ? Number.parseInt(page, 10) : undefined;
    const parsedLimit = limit ? Number.parseInt(limit, 10) : undefined;
    return this.reviewsService.listAdminReviews({
      status: status?.trim().toUpperCase() || undefined,
      rating:
        parsedRating && Number.isFinite(parsedRating) && parsedRating >= 1 && parsedRating <= 5
          ? parsedRating
          : undefined,
      productId: productId?.trim() || undefined,
      search: search?.trim() || undefined,
      page:
        parsedPage && Number.isFinite(parsedPage) && parsedPage >= 1
          ? Math.min(parsedPage, 1000000)
          : 1,
      limit:
        parsedLimit && Number.isFinite(parsedLimit) && parsedLimit >= 1
          ? Math.min(parsedLimit, 100)
          : 25,
    });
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
    @Req() req: RequestWithContext,
  ) {
    return this.reviewsService.submitReview(file, dto, user, req);
  }

  @Patch(':id/moderate')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_REVIEWS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_reviews', action: 'EDIT' },
  })
  moderate(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: ModerateReviewDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.reviewsService.moderate(id, dto.isApproved, user, req);
  }

  @Patch(':id/reply')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_REVIEWS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_reviews', action: 'EDIT' },
  })
  reply(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: ReplyReviewDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.reviewsService.reply(id, dto.adminReply, user, req);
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
    @Req() req: RequestWithContext,
    @Res() res: Response,
  ) {
    const file = await this.reviewsService.getMediaStream(id, rangeHeader, req);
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
