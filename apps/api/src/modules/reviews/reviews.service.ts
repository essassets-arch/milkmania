import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ReviewMediaType } from '@prisma/client';
import { fromBuffer } from 'file-type';
import { getPlainErrorMessage } from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';

const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/quicktime', 'video/webm']);

export interface ReviewMediaResponse {
  stream: fs.ReadStream;
  mimeType: string;
  sizeBytes: number;
  start?: number;
  end?: number;
  isPartial: boolean;
  acceptRanges: boolean;
}

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly receiptStorage: ReceiptStorageService,
    private readonly audit: AuditService,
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

    return {
      ...created,
      mediaUrl: created.mediaFileKey ? `/api/v1/reviews/${created.id}/media` : null,
    };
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
        mediaUrl: r.mediaFileKey ? `/api/v1/reviews/${r.id}/media` : null,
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
        mediaUrl: r.mediaFileKey ? `/api/v1/reviews/${r.id}/media` : null,
        isApproved: r.isApproved,
        createdAt: r.createdAt,
      })),
    };
  }

  async moderate(
    id: string,
    isApproved: boolean,
    actor?: AuthenticatedUser,
    req?: RequestWithContext,
  ) {
    const existing = await this.prisma.customerReview.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }
    const updated = await this.prisma.customerReview.update({
      where: { id },
      data: { isApproved },
    });
    if (actor) {
      await this.audit.log({
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'REVIEW_MODERATED',
        entityType: 'CustomerReview',
        entityId: id,
        before: { isApproved: existing.isApproved },
        after: { isApproved: updated.isApproved },
        ipAddress: req ? getTrustedClientIp(req) : null,
        userAgent: req?.header('user-agent') ?? null,
        requestId: req?.requestId ?? null,
      });
    }
    return updated;
  }

  async remove(id: string, actor: AuthenticatedUser, req: RequestWithContext) {
    const existing = await this.prisma.customerReview.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    await this.prisma.customerReview.delete({ where: { id } });

    if (existing.mediaFileKey) {
      try {
        if (existing.mediaType === ReviewMediaType.VIDEO) {
          const fullPath = path.join(this.getMediaDir(), path.basename(existing.mediaFileKey));
          if (fs.existsSync(fullPath)) {
            await fs.promises.unlink(fullPath);
          }
        } else {
          await this.receiptStorage.deleteQuietly(existing.mediaFileKey);
        }
      } catch {
        // Non-blocking best-effort file cleanup
      }
    }

    await this.audit.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'REVIEW_DELETED',
      entityType: 'CustomerReview',
      entityId: id,
      before: {
        rating: existing.rating,
        isApproved: existing.isApproved,
        mediaType: existing.mediaType,
      },
      ipAddress: getTrustedClientIp(req),
      userAgent: req.header('user-agent') ?? null,
      requestId: req.requestId,
    });

    return { id, deleted: true, message: 'Customer review removed.' };
  }

  async getMediaStream(id: string, rangeHeader?: string): Promise<ReviewMediaResponse> {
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
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Media file not found.',
          userMessage: 'This review video could not be found.',
        });
      }
      const stat = fs.statSync(fullPath);
      const fileSize = stat.size;

      if (rangeHeader && rangeHeader.startsWith('bytes=')) {
        const [rawStart, rawEnd] = rangeHeader.replace(/bytes=/, '').split('-');
        const start = rawStart ? parseInt(rawStart, 10) : 0;
        const end = rawEnd ? Math.min(parseInt(rawEnd, 10), fileSize - 1) : fileSize - 1;
        if (
          Number.isFinite(start) &&
          Number.isFinite(end) &&
          start >= 0 &&
          start <= end &&
          start < fileSize
        ) {
          return {
            stream: fs.createReadStream(fullPath, { start, end }),
            mimeType: review.mediaMimeType,
            sizeBytes: fileSize,
            start,
            end,
            isPartial: true,
            acceptRanges: true,
          };
        }
      }

      return {
        stream: fs.createReadStream(fullPath),
        mimeType: review.mediaMimeType,
        sizeBytes: fileSize,
        isPartial: false,
        acceptRanges: true,
      };
    }

    const file = await this.receiptStorage.openReadStream(review.mediaFileKey);
    return {
      stream: file.stream,
      mimeType: review.mediaMimeType,
      sizeBytes: file.sizeBytes,
      isPartial: false,
      acceptRanges: false,
    };
  }
}
