jest.mock('argon2', () => ({
  argon2id: 2,
  hash: jest.fn(),
  verify: jest.fn(),
}));

import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import { ReviewMediaType, UserRole } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';
import type { AuditService } from '../audit/audit.service';
import { ReviewsService } from './reviews.service';

describe('ReviewsService', () => {
  const consumerActor: AuthenticatedUser = {
    userId: 'usr_cust_1',
    role: UserRole.CONSUMER,
    sessionId: 'sess_cust_1',
    customerProfileId: 'cust_1',
  };

  const adminActor: AuthenticatedUser = {
    userId: 'usr_admin_1',
    role: UserRole.SUPER_ADMIN,
    sessionId: 'sess_admin_1',
  };

  const mockReq = (opts?: { cookies?: Record<string, string>; authHeader?: string }) =>
    ({
      header: (name: string) =>
        name.toLowerCase() === 'authorization' ? opts?.authHeader : undefined,
      cookies: opts?.cookies ?? {},
      ip: '127.0.0.1',
      requestId: 'req_rev_test',
    }) as unknown as RequestWithContext;

  function buildService(overrides?: {
    prisma?: Record<string, unknown>;
    receiptStorage?: Record<string, unknown>;
    audit?: Record<string, unknown>;
    jwtService?: Record<string, unknown>;
  }) {
    const prisma = (overrides?.prisma ?? {}) as unknown as PrismaService;
    const receiptStorage = (overrides?.receiptStorage ?? {
      saveValidatedReceipt: jest.fn(),
      deleteQuietly: jest.fn(),
      openReadStream: jest.fn(),
    }) as unknown as ReceiptStorageService;
    const audit = (overrides?.audit ?? {
      log: jest.fn().mockResolvedValue(undefined),
    }) as unknown as AuditService;
    const jwtService = (overrides?.jwtService ?? {
      verifyAsync: jest.fn(),
    }) as unknown as JwtService;

    return {
      service: new ReviewsService(prisma, receiptStorage, audit, jwtService),
      prisma,
      receiptStorage,
      audit,
      jwtService,
    };
  }

  it('submits a customer review in pending-approval state, validates linked order & product, and writes AuditLog', async () => {
    const createdAt = new Date('2026-12-08T06:00:00Z');
    const prisma = {
      addonOrder: {
        findFirst: jest.fn().mockResolvedValue({ id: 'ord_1', orderNumber: 'OH-2026-0042' }),
      },
      addonProduct: {
        findFirst: jest.fn().mockResolvedValue({ id: 'prod_1', name: 'A2 Bilona Desi Ghee' }),
      },
      customerReview: {
        create: jest.fn().mockResolvedValue({
          id: 'rev_1',
          customerId: 'cust_1',
          addonOrderId: 'ord_1',
          addonProductId: 'prod_1',
          rating: 5,
          comment: 'Rich aroma and pure taste!',
          mediaFileKey: null,
          mediaMimeType: null,
          mediaType: ReviewMediaType.NONE,
          isApproved: false,
          adminReply: null,
          repliedAt: null,
          createdAt,
        }),
      },
    };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };

    const { service } = buildService({ prisma, audit });
    const result = await service.submitReview(
      undefined,
      {
        rating: 5,
        comment: '  Rich aroma and pure taste!  ',
        addonOrderId: 'ord_1',
        addonProductId: 'prod_1',
      },
      consumerActor,
      mockReq(),
    );

    expect(prisma.customerReview.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          customerId: 'cust_1',
          addonOrderId: 'ord_1',
          addonProductId: 'prod_1',
          isApproved: false,
        }),
      }),
    );
    expect(result.isApproved).toBe(false);
    expect(result.statusLabel).toBe('Waiting for approval');
    expect(result.orderNumber).toBe('OH-2026-0042');
    expect(result.productName).toBe('A2 Bilona Desi Ghee');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'REVIEW_SUBMITTED',
        entityType: 'CustomerReview',
        entityId: 'rev_1',
      }),
    );
  });

  it('rejects review submission when addonOrderId does not belong to the signed-in customer', async () => {
    const prisma = {
      addonOrder: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const { service } = buildService({ prisma });

    await expect(
      service.submitReview(
        undefined,
        { rating: 4, addonOrderId: 'ord_other_customer' },
        consumerActor,
        mockReq(),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns signed-in customer reviews with approval status and official Organic HILLS reply', async () => {
    const prisma = {
      customerReview: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'rev_1',
            rating: 5,
            comment: 'Super fresh morning milk!',
            addonOrderId: 'ord_1',
            addonProductId: 'prod_1',
            mediaFileKey: null,
            mediaType: ReviewMediaType.NONE,
            isApproved: false,
            adminReply: 'Thank you so much for your kind words!',
            repliedAt: new Date('2026-12-08T07:00:00Z'),
            createdAt: new Date('2026-12-08T06:00:00Z'),
            addonOrder: { orderNumber: 'OH-101' },
            addonProduct: { name: 'A2 Gir Cow Milk', unitLabel: '1 Litre' },
          },
        ]),
      },
    };
    const { service } = buildService({ prisma });
    const res = await service.listMyReviews(consumerActor);

    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      id: 'rev_1',
      isApproved: false,
      statusLabel: 'Waiting for approval',
      orderNumber: 'OH-101',
      productName: 'A2 Gir Cow Milk',
      adminReply: 'Thank you so much for your kind words!',
    });
  });

  it('returns public reviews summary breakdown and supports productId filtering', async () => {
    const prisma = {
      customerReview: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([{ rating: 5 }, { rating: 5 }, { rating: 4 }])
          .mockResolvedValueOnce([
            {
              id: 'rev_pub_1',
              rating: 5,
              comment: 'Best ghee!',
              addonOrderId: 'ord_1',
              addonProductId: 'prod_ghee',
              mediaFileKey: null,
              mediaType: ReviewMediaType.NONE,
              adminReply: 'Delighted your family loved it!',
              repliedAt: new Date('2026-12-08T08:00:00Z'),
              createdAt: new Date('2026-12-08T06:30:00Z'),
              customer: { user: { fullName: 'Anita Sharma' } },
              addonOrder: { orderNumber: 'OH-88' },
              addonProduct: { name: 'A2 Bilona Ghee', unitLabel: '500 ml' },
            },
          ]),
      },
    };

    const { service } = buildService({ prisma });
    const res = await service.listPublicReviews({ productId: 'prod_ghee', rating: 5 });

    expect(res.summary).toEqual({
      totalCount: 3,
      averageRating: 4.7,
      ratingBreakdown: { '5': 2, '4': 1, '3': 0, '2': 0, '1': 0 },
    });
    expect(res.items[0]).toMatchObject({
      customerName: 'Anita Sharma',
      productName: 'A2 Bilona Ghee',
      isVerifiedPurchase: true,
      adminReply: 'Delighted your family loved it!',
    });
  });

  it('saves and clears official Super Admin reply with AuditLog', async () => {
    const prisma = {
      customerReview: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'rev_1',
          adminReply: null,
        }),
        update: jest.fn().mockResolvedValue({
          id: 'rev_1',
          adminReply: 'Thank you for trusting Organic HILLS!',
          repliedAt: new Date('2026-12-08T09:00:00Z'),
          repliedByUser: { fullName: 'Super Admin' },
        }),
      },
    };
    const audit = { log: jest.fn().mockResolvedValue(undefined) };

    const { service } = buildService({ prisma, audit });
    const res = await service.reply(
      'rev_1',
      '  Thank you for trusting Organic HILLS!  ',
      adminActor,
      mockReq(),
    );

    expect(res.adminReply).toBe('Thank you for trusting Organic HILLS!');
    expect(res.repliedByName).toBe('Super Admin');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'REVIEW_REPLIED',
        entityType: 'CustomerReview',
        entityId: 'rev_1',
      }),
    );
  });

  it('blocks unauthenticated access to media of an unapproved review', async () => {
    const prisma = {
      customerReview: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'rev_pending',
          customerId: 'cust_1',
          isApproved: false,
          mediaFileKey: 'photo_1.jpg',
          mediaMimeType: 'image/jpeg',
          mediaType: ReviewMediaType.PHOTO,
        }),
      },
    };
    const { service } = buildService({ prisma });

    await expect(
      service.getMediaStream('rev_pending', undefined, mockReq()),
    ).rejects.toThrow(NotFoundException);
  });

  it('allows Super Admin with admin portal cookie to view media of a pending review', async () => {
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET || 'test-access-secret-value-at-least-32-chars-long';
    process.env.JWT_REFRESH_SECRET =
      process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-value-at-least-32-chars-long';
    process.env.CSRF_SECRET =
      process.env.CSRF_SECRET || 'test-csrf-secret-value-at-least-32-chars-long';
    process.env.DATABASE_URL =
      process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5433/milkmania';
    process.env.REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

    const fakeStream = { pipe: jest.fn() };
    const prisma = {
      customerReview: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'rev_pending',
          customerId: 'cust_1',
          isApproved: false,
          mediaFileKey: 'photo_1.jpg',
          mediaMimeType: 'image/jpeg',
          mediaType: ReviewMediaType.PHOTO,
        }),
      },
      userSession: {
        findFirst: jest.fn().mockResolvedValue({ id: 'sess_admin_1' }),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue({
          role: UserRole.SUPER_ADMIN,
          staffRole: null,
          customerProfile: null,
        }),
      },
    };
    const jwtService = {
      verifyAsync: jest.fn().mockResolvedValue({
        sub: 'usr_admin_1',
        sid: 'sess_admin_1',
        type: 'access',
      }),
    };
    const receiptStorage = {
      openReadStream: jest.fn().mockResolvedValue({
        stream: fakeStream,
        sizeBytes: 1234,
      }),
    };

    const { service } = buildService({ prisma, jwtService, receiptStorage });
    const res = await service.getMediaStream(
      'rev_pending',
      undefined,
      mockReq({ cookies: { mm_admin_access_token: 'valid-admin-jwt' } }),
    );

    expect(res.mimeType).toBe('image/jpeg');
    expect(res.sizeBytes).toBe(1234);
  });

  it('auto-links addonProductId from a single-product order when omitted so approved review shows on product cards', async () => {
    const createdAt = new Date('2026-12-09T05:00:00Z');
    const prisma = {
      addonOrder: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ord_single',
          orderNumber: 'OH-2026-0099',
          items: [{ addonProductId: 'prod_ghee' }],
        }),
      },
      addonProduct: {
        findFirst: jest.fn().mockResolvedValue({ id: 'prod_ghee', name: 'Pure A2 Gir Cow Ghee' }),
      },
      customerReview: {
        create: jest.fn().mockResolvedValue({
          id: 'rev_auto',
          customerId: 'cust_1',
          addonOrderId: 'ord_single',
          addonProductId: 'prod_ghee',
          rating: 5,
          comment: 'Authentic bilona taste!',
          mediaFileKey: null,
          mediaMimeType: null,
          mediaType: ReviewMediaType.NONE,
          isApproved: false,
          adminReply: null,
          repliedAt: null,
          createdAt,
        }),
      },
    };
    const { service } = buildService({ prisma });
    const result = await service.submitReview(
      undefined,
      { rating: 5, comment: 'Authentic bilona taste!', addonOrderId: 'ord_single' },
      consumerActor,
      mockReq(),
    );

    expect(prisma.customerReview.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          addonOrderId: 'ord_single',
          addonProductId: 'prod_ghee',
        }),
      }),
    );
    expect(result.addonProductId).toBe('prod_ghee');
    expect(result.productName).toBe('Pure A2 Gir Cow Ghee');
  });

  it('paginates and filters admin reviews with accurate global summary and meta', async () => {
    const prisma = {
      customerReview: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([
            { isApproved: true, rating: 5, adminReply: 'Thanks!' },
            { isApproved: true, rating: 4, adminReply: null },
            { isApproved: false, rating: 5, adminReply: null },
          ])
          .mockResolvedValueOnce([
            {
              id: 'rev_page2',
              customerId: 'cust_2',
              addonOrderId: 'ord_2',
              addonProductId: 'prod_ghee',
              rating: 5,
              comment: 'Loved the ghee!',
              mediaFileKey: null,
              mediaType: ReviewMediaType.NONE,
              isApproved: true,
              adminReply: 'Thanks!',
              repliedAt: new Date('2026-12-09T06:00:00Z'),
              createdAt: new Date('2026-12-09T05:00:00Z'),
              customer: { user: { fullName: 'Suresh Bhai', phone: '+919104082239' } },
              addonOrder: { orderNumber: 'OH-20261208-4DB99A95' },
              addonProduct: { name: 'Pure A2 Gir Cow Ghee', unitLabel: '500 ml' },
              repliedByUser: { fullName: 'Super Admin' },
            },
          ]),
        count: jest.fn().mockResolvedValue(2),
      },
    };

    const { service } = buildService({ prisma });
    const res = await service.listAdminReviews({
      status: 'PUBLISHED',
      rating: 5,
      productId: 'prod_ghee',
      search: 'ghee',
      page: 2,
      limit: 1,
    });

    expect(res.summary).toEqual({
      total: 3,
      publishedCount: 2,
      pendingCount: 1,
      unrepliedCount: 2,
      averageRating: 4.7,
    });
    expect(res.meta).toEqual({
      page: 2,
      limit: 1,
      total: 2,
      totalPages: 2,
    });
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      id: 'rev_page2',
      productName: 'Pure A2 Gir Cow Ghee',
      orderNumber: 'OH-20261208-4DB99A95',
      isApproved: true,
    });
    expect(prisma.customerReview.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        skip: 1,
        take: 1,
        where: expect.objectContaining({
          isApproved: true,
          rating: 5,
          addonProductId: 'prod_ghee',
        }),
      }),
    );
  });
});
