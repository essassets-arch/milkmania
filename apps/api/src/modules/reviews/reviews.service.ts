import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, ReviewMediaType, UserRole } from '@prisma/client';
import { fromBuffer } from 'file-type';
import { getPlainErrorMessage } from '@milkmania/shared';
import { AUTH_COOKIES } from '../../common/constants/auth.constants';
import { getEnv } from '../../common/config/env';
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

export interface PublicReviewsQuery {
  productId?: string;
  rating?: number;
  hasMedia?: boolean;
  limit?: number;
}

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly receiptStorage: ReceiptStorageService,
    private readonly audit: AuditService,
    private readonly jwtService: JwtService,
  ) {}

  private getMediaDir(): string {
    const base = process.env.UPLOAD_DIR || path.resolve(process.cwd(), 'uploads', 'receipts');
    const dir = path.resolve(path.dirname(base), 'reviews');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  private buildRatingBreakdown(rows: Array<{ rating: number }>): Record<'5' | '4' | '3' | '2' | '1', number> {
    const breakdown: Record<'5' | '4' | '3' | '2' | '1', number> = {
      '5': 0,
      '4': 0,
      '3': 0,
      '2': 0,
      '1': 0,
    };
    for (const row of rows) {
      const key = String(Math.min(5, Math.max(1, row.rating))) as '5' | '4' | '3' | '2' | '1';
      breakdown[key] += 1;
    }
    return breakdown;
  }

  async submitReview(
    file: Express.Multer.File | undefined,
    dto: { rating: number; comment?: string; addonOrderId?: string; addonProductId?: string },
    actor: AuthenticatedUser,
    req?: RequestWithContext,
  ) {
    if (!actor.customerProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const orderId = dto.addonOrderId?.trim() || null;
    const productId = dto.addonProductId?.trim() || null;

    let linkedOrderNumber: string | null = null;
    if (orderId) {
      const order = await this.prisma.addonOrder.findFirst({
        where: { id: orderId, customerId: actor.customerProfileId },
        select: { id: true, orderNumber: true },
      });
      if (!order) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'We could not find that order on your account.',
          userMessage: 'We could not find that order on your account.',
        });
      }
      linkedOrderNumber = order.orderNumber;
    }

    let linkedProductName: string | null = null;
    if (productId) {
      const product = await this.prisma.addonProduct.findFirst({
        where: { id: productId, deletedAt: null },
        select: { id: true, name: true },
      });
      if (!product) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'We could not find that product in our store.',
          userMessage: 'We could not find that product in our store.',
        });
      }
      linkedProductName = product.name;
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
        addonOrderId: orderId,
        addonProductId: productId,
        rating: dto.rating,
        comment: dto.comment?.trim() || null,
        mediaFileKey,
        mediaMimeType,
        mediaType,
        isApproved: false,
      },
    });

    await this.audit.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'REVIEW_SUBMITTED',
      entityType: 'CustomerReview',
      entityId: created.id,
      after: {
        rating: created.rating,
        hasComment: Boolean(created.comment),
        mediaType: created.mediaType,
        orderNumber: linkedOrderNumber,
        productName: linkedProductName,
        isApproved: created.isApproved,
      },
      ipAddress: req ? getTrustedClientIp(req) : null,
      userAgent: req?.header('user-agent') ?? null,
      requestId: req?.requestId ?? null,
    });

    return {
      id: created.id,
      rating: created.rating,
      comment: created.comment,
      addonOrderId: created.addonOrderId,
      orderNumber: linkedOrderNumber,
      addonProductId: created.addonProductId,
      productName: linkedProductName,
      mediaType: created.mediaType,
      mediaUrl: created.mediaFileKey ? `/api/v1/reviews/${created.id}/media` : null,
      isApproved: created.isApproved,
      statusLabel: created.isApproved ? 'Published' : 'Waiting for approval',
      adminReply: created.adminReply,
      repliedAt: created.repliedAt,
      createdAt: created.createdAt,
      message: 'Thank you! Your review has been sent to our team for quick verification.',
    };
  }

  async listMyReviews(actor: AuthenticatedUser) {
    if (!actor.customerProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const rows = await this.prisma.customerReview.findMany({
      where: { customerId: actor.customerProfileId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        addonOrder: { select: { orderNumber: true } },
        addonProduct: { select: { name: true, unitLabel: true } },
      },
    });

    return {
      items: rows.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        addonOrderId: r.addonOrderId,
        orderNumber: r.addonOrder?.orderNumber ?? null,
        addonProductId: r.addonProductId,
        productName: r.addonProduct?.name ?? null,
        mediaType: r.mediaType,
        mediaUrl: r.mediaFileKey ? `/api/v1/reviews/${r.id}/media` : null,
        isApproved: r.isApproved,
        statusLabel: r.isApproved ? 'Published' : 'Waiting for approval',
        adminReply: r.adminReply,
        repliedAt: r.repliedAt,
        createdAt: r.createdAt,
      })),
    };
  }

  async listPublicReviews(query: PublicReviewsQuery = {}) {
    const baseWhere: Prisma.CustomerReviewWhereInput = {
      isApproved: true,
      ...(query.productId ? { addonProductId: query.productId } : {}),
    };

    const filteredWhere: Prisma.CustomerReviewWhereInput = {
      ...baseWhere,
      ...(query.rating ? { rating: query.rating } : {}),
      ...(query.hasMedia ? { mediaType: { not: ReviewMediaType.NONE } } : {}),
    };

    const [allForSummary, rows] = await Promise.all([
      this.prisma.customerReview.findMany({
        where: baseWhere,
        select: { rating: true },
      }),
      this.prisma.customerReview.findMany({
        where: filteredWhere,
        orderBy: { createdAt: 'desc' },
        take: query.limit ?? 60,
        include: {
          customer: { select: { user: { select: { fullName: true } } } },
          addonOrder: { select: { orderNumber: true } },
          addonProduct: { select: { name: true, unitLabel: true } },
        },
      }),
    ]);

    const totalCount = allForSummary.length;
    const averageRating =
      totalCount > 0
        ? Number(
            (
              allForSummary.reduce((sum, r) => sum + r.rating, 0) / totalCount
            ).toFixed(1),
          )
        : 0;

    return {
      summary: {
        totalCount,
        averageRating,
        ratingBreakdown: this.buildRatingBreakdown(allForSummary),
      },
      items: rows.map((r) => ({
        id: r.id,
        customerName: r.customer.user.fullName,
        rating: r.rating,
        comment: r.comment,
        addonOrderId: r.addonOrderId,
        orderNumber: r.addonOrder?.orderNumber ?? null,
        addonProductId: r.addonProductId,
        productName: r.addonProduct?.name ?? null,
        isVerifiedPurchase: Boolean(r.addonOrderId),
        mediaType: r.mediaType,
        mediaUrl: r.mediaFileKey ? `/api/v1/reviews/${r.id}/media` : null,
        adminReply: r.adminReply,
        repliedAt: r.repliedAt,
        createdAt: r.createdAt,
      })),
    };
  }

  async listAdminReviews(query: { status?: string } = {}) {
    const rows = await this.prisma.customerReview.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        customer: { select: { user: { select: { fullName: true, phone: true } } } },
        addonOrder: { select: { orderNumber: true } },
        addonProduct: { select: { name: true, unitLabel: true } },
        repliedByUser: { select: { fullName: true } },
      },
    });

    const total = rows.length;
    const publishedCount = rows.filter((r) => r.isApproved).length;
    const pendingCount = total - publishedCount;
    const unrepliedCount = rows.filter((r) => !r.adminReply?.trim()).length;
    const averageRating =
      total > 0
        ? Number((rows.reduce((sum, r) => sum + r.rating, 0) / total).toFixed(1))
        : 0;

    const filteredRows = rows.filter((r) => {
      if (query.status === 'PENDING' || query.status === 'HIDDEN') return !r.isApproved;
      if (query.status === 'PUBLISHED' || query.status === 'APPROVED') return r.isApproved;
      if (query.status === 'UNREPLIED') return !r.adminReply?.trim();
      return true;
    });

    return {
      summary: {
        total,
        publishedCount,
        pendingCount,
        unrepliedCount,
        averageRating,
      },
      items: filteredRows.map((r) => ({
        id: r.id,
        customerId: r.customerId,
        customerName: r.customer.user.fullName,
        customerPhone: r.customer.user.phone,
        addonOrderId: r.addonOrderId,
        orderNumber: r.addonOrder?.orderNumber ?? null,
        addonProductId: r.addonProductId,
        productName: r.addonProduct?.name ?? null,
        rating: r.rating,
        comment: r.comment,
        mediaType: r.mediaType,
        mediaUrl: r.mediaFileKey ? `/api/v1/reviews/${r.id}/media` : null,
        isApproved: r.isApproved,
        statusLabel: r.isApproved ? 'Published' : 'Waiting for approval',
        adminReply: r.adminReply,
        repliedAt: r.repliedAt,
        repliedByName: r.repliedByUser?.fullName ?? null,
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

  async reply(
    id: string,
    adminReply: string,
    actor: AuthenticatedUser,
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

    const trimmed = adminReply.trim();
    const nextReply = trimmed.length > 0 ? trimmed : null;
    const updated = await this.prisma.customerReview.update({
      where: { id },
      data: {
        adminReply: nextReply,
        repliedAt: nextReply ? new Date() : null,
        repliedByUserId: nextReply ? actor.userId : null,
      },
      include: {
        repliedByUser: { select: { fullName: true } },
      },
    });

    await this.audit.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'REVIEW_REPLIED',
      entityType: 'CustomerReview',
      entityId: id,
      before: { adminReply: existing.adminReply },
      after: { adminReply: updated.adminReply },
      ipAddress: req ? getTrustedClientIp(req) : null,
      userAgent: req?.header('user-agent') ?? null,
      requestId: req?.requestId ?? null,
    });

    return {
      id: updated.id,
      adminReply: updated.adminReply,
      repliedAt: updated.repliedAt,
      repliedByName: updated.repliedByUser?.fullName ?? null,
      message: nextReply ? 'Reply saved for this review.' : 'Reply cleared.',
    };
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

  private async canViewUnapprovedReviewMedia(
    reviewCustomerId: string,
    req?: RequestWithContext,
  ): Promise<boolean> {
    if (!req) return false;

    const candidateTokens: string[] = [];
    const authHeader = typeof req.header === 'function' ? req.header('authorization') : undefined;
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) candidateTokens.push(token);
    }

    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const cookieKeys = [
      'mm_admin_access_token',
      'mm_store_access_token',
      AUTH_COOKIES.ACCESS_TOKEN,
    ];
    for (const key of cookieKeys) {
      const val = cookies[key];
      if (typeof val === 'string' && val.trim().length > 0) {
        candidateTokens.push(val.trim());
      }
    }

    if (candidateTokens.length === 0) return false;
    const env = getEnv();

    for (const token of candidateTokens) {
      try {
        const payload = await this.jwtService.verifyAsync<{
          sub?: string;
          sid?: string;
          type?: string;
        }>(token, {
          secret: env.JWT_ACCESS_SECRET,
          algorithms: ['HS256'],
        });
        if (!payload?.sub || !payload?.sid || (payload.type && payload.type !== 'access')) {
          continue;
        }

        const session = await this.prisma.userSession.findFirst({
          where: {
            id: payload.sid,
            userId: payload.sub,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: { id: true },
        });
        if (!session) continue;

        const user = await this.prisma.user.findFirst({
          where: { id: payload.sub, isActive: true, deletedAt: null },
          select: {
            role: true,
            staffRole: { select: { isActive: true, permissions: true } },
            customerProfile: { select: { id: true } },
          },
        });
        if (!user) continue;

        if (user.role === UserRole.SUPER_ADMIN) return true;
        if (
          user.role === UserRole.STAFF &&
          user.staffRole?.isActive &&
          user.staffRole.permissions.includes('MANAGE_REVIEWS')
        ) {
          return true;
        }
        if (
          user.role === UserRole.CONSUMER &&
          user.customerProfile?.id === reviewCustomerId
        ) {
          return true;
        }
      } catch {
        // Try next candidate token
      }
    }

    return false;
  }

  async getMediaStream(
    id: string,
    rangeHeader?: string,
    req?: RequestWithContext,
  ): Promise<ReviewMediaResponse> {
    const review = await this.prisma.customerReview.findUnique({ where: { id } });
    if (!review || !review.mediaFileKey || !review.mediaMimeType) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    if (!review.isApproved) {
      const allowed = await this.canViewUnapprovedReviewMedia(review.customerId, req);
      if (!allowed) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }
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
