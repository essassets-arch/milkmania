import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ReviewMediaType } from '@prisma/client';
import { fromBuffer } from 'file-type';
import { getPlainErrorMessage } from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';

const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/quicktime', 'video/webm']);

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly receiptStorage: ReceiptStorageService,
  ) {}

  private getMediaDir(): string {
    const base = process.env.UPLOAD_DIR || path.resolve(process.cwd(), 'uploads', 'receipts');
    const dir = path.resolve(path.dirname(base), 'reviews');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  async submitReview(
    file: Express.Multer.File | undefined,
    dto: { rating: number; comment?: string; addonOrderId?: string; addonProductId?: string },
    actor: AuthenticatedUser,
  ) {
    if (!actor.customerProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    let mediaFileKey: string | null = null;
    let mediaMimeType: string | null = null;
    let mediaType: ReviewMediaType = ReviewMediaType.NONE;

    if (file && file.buffer?.length > 0) {
      let detected: { ext: string; mime: string } | undefined;
      try {
        detected = await fromBuffer(file.buffer);
      } catch {
        detected = undefined;
      }

      if (detected && ALLOWED_VIDEO_MIMES.has(detected.mime)) {
        const key = `vid_${randomUUID()}.${detected.ext}`;
        fs.writeFileSync(path.join(this.getMediaDir(), key), file.buffer);
        mediaFileKey = key;
        mediaMimeType = detected.mime;
        mediaType = ReviewMediaType.VIDEO;
      } else {
        const saved = await this.receiptStorage.saveValidatedReceipt(file);
        mediaFileKey = saved.fileKey;
        mediaMimeType = saved.mimeType;
        mediaType = ReviewMediaType.PHOTO;
      }
    }

    const created = await this.prisma.customerReview.create({
      data: {
        customerId: actor.customerProfileId,
        addonOrderId: dto.addonOrderId ?? null,
        addonProductId: dto.addonProductId ?? null,
        rating: dto.rating,
        comment: dto.comment?.trim() || null,
        mediaFileKey,
        mediaMimeType,
        mediaType,
        isApproved: true,
      },
    });

    return created;
  }

  async listPublicReviews() {
    const rows = await this.prisma.customerReview.findMany({
      where: { isApproved: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        customer: { select: { user: { select: { fullName: true } } } },
      },
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        customerName: r.customer.user.fullName,
        rating: r.rating,
        comment: r.comment,
        mediaType: r.mediaType,
        mediaUrl: r.mediaFileKey ? `/reviews/${r.id}/media` : null,
        createdAt: r.createdAt,
      })),
    };
  }

  async listAdminReviews() {
    const rows = await this.prisma.customerReview.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        customer: { select: { user: { select: { fullName: true, phone: true } } } },
      },
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        customerName: r.customer.user.fullName,
        customerPhone: r.customer.user.phone,
        rating: r.rating,
        comment: r.comment,
        mediaType: r.mediaType,
        mediaUrl: r.mediaFileKey ? `/reviews/${r.id}/media` : null,
        isApproved: r.isApproved,
        createdAt: r.createdAt,
      })),
    };
  }

  async moderate(id: string, isApproved: boolean) {
    const existing = await this.prisma.customerReview.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }
    return this.prisma.customerReview.update({
      where: { id },
      data: { isApproved },
    });
  }

  async getMediaStream(id: string) {
    const review = await this.prisma.customerReview.findUnique({ where: { id } });
    if (!review || !review.mediaFileKey || !review.mediaMimeType) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    if (review.mediaType === ReviewMediaType.VIDEO) {
      const fullPath = path.join(this.getMediaDir(), path.basename(review.mediaFileKey));
      if (!fs.existsSync(fullPath)) {
        throw new BadRequestException({ code: 'NOT_FOUND', message: 'Media file missing.' });
      }
      const stat = fs.statSync(fullPath);
      return {
        stream: fs.createReadStream(fullPath),
        mimeType: review.mediaMimeType,
        sizeBytes: stat.size,
      };
    }

    const file = await this.receiptStorage.openReadStream(review.mediaFileKey);
    return {
      stream: file.stream,
      mimeType: review.mediaMimeType,
      sizeBytes: file.sizeBytes,
    };
  }
}
