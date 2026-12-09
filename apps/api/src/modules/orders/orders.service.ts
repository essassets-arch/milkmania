import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  AddonOrderStatus,
  CustomerApprovalStatus,
  LedgerDirection,
  LedgerEntryType,
  PaymentGatewayStatus,
  PaymentMethod,
  Prisma,
  ProductCategory,
  UserRole,
} from '@prisma/client';
import {
  compareIstDates,
  computeCheckoutQuote,
  formatInrFromMinor,
  getPlainErrorMessage,
  getTodayIst,
  multiplyMinorByQty,
  ORDER_STATUS_LABELS,
  PAYMENT_GATEWAY_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { istDateEndUtc, istDateStartUtc } from '../../common/utils/ist-range.util';
import { AuditService } from '../audit/audit.service';
import { CashfreeGatewayAdapter } from '../payments-gateway/payment-gateway.adapter';
import type {
  CreateOrderDto,
  ListMyOrdersDto,
  ListOrdersDto,
  ProductDemandQueryDto,
  UpdateOrderStatusDto,
} from './dto/orders.dto';
import { assertValidOrderTransition } from './orders-state-machine';

const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = {
  MILK: 'Milk',
  DAIRY: 'Dairy & Ghee',
  VEGETABLES: 'Vegetables',
  FRUITS: 'Fruits',
  SEASONAL: 'Seasonal Specials',
};

const IDEMPOTENCY_KEY_RE = /^[a-zA-Z0-9_.:-]{8,128}$/;

const ORDER_INCLUDE = {
  customer: {
    select: {
      id: true,
      balanceMinor: true,
      user: {
        select: {
          id: true,
          fullName: true,
          phone: true,
        },
      },
    },
  },
  items: {
    orderBy: { id: 'asc' as const },
  },
} satisfies Prisma.AddonOrderInclude;

type OrderWithRelations = Prisma.AddonOrderGetPayload<{
  include: typeof ORDER_INCLUDE;
}>;

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cashfree: CashfreeGatewayAdapter,
  ) {}

  private parseIdempotencyHeader(req: RequestWithContext): string | undefined {
    const raw = req.header('idempotency-key');
    if (raw === undefined) {
      return undefined;
    }
    const trimmed = raw.trim();
    if (!IDEMPOTENCY_KEY_RE.test(trimmed)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: getPlainErrorMessage('VALIDATION_ERROR'),
        userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
      });
    }
    return trimmed;
  }

  private toDto(row: OrderWithRelations) {
    return {
      id: row.id,
      orderNumber: row.orderNumber,
      customerId: row.customerId,
      customer: {
        id: row.customer.id,
        fullName: row.customer.user.fullName,
        phone: row.customer.user.phone,
        balanceMinor: row.customer.balanceMinor,
        balanceFormatted: formatInrFromMinor(row.customer.balanceMinor),
      },
      subtotalMinor: row.subtotalMinor,
      discountMinor: row.discountMinor,
      gstMinor: row.gstMinor,
      gstFormatted: formatInrFromMinor(row.gstMinor),
      deliveryFeeMinor: row.deliveryFeeMinor,
      deliveryFeeFormatted: formatInrFromMinor(row.deliveryFeeMinor),
      couponCode: row.couponCode,
      totalAmountMinor: row.totalAmountMinor,
      totalAmountFormatted: formatInrFromMinor(row.totalAmountMinor),
      paymentMethod: row.paymentMethod,
      paymentMethodLabel:
        PAYMENT_METHOD_LABELS[row.paymentMethod] ?? row.paymentMethod,
      paymentGatewayStatus: row.paymentGatewayStatus,
      paymentGatewayStatusLabel:
        PAYMENT_GATEWAY_STATUS_LABELS[row.paymentGatewayStatus] ??
        row.paymentGatewayStatus,
      onlinePayableMinor: row.onlinePayableMinor,
      codPayableMinor: row.codPayableMinor,
      gatewayOrderId: row.gatewayOrderId,
      gatewayPaymentSessionId: row.gatewayPaymentSessionId,
      deliveryAddress: row.deliveryAddress,
      deliveryNote: row.deliveryNote,
      status: row.status,
      statusLabel:
        ORDER_STATUS_LABELS[row.status as keyof typeof ORDER_STATUS_LABELS] ??
        row.status,
      items: row.items.map((item) => ({
        id: item.id,
        addonProductId: item.addonProductId,
        productNameSnapshot: item.productNameSnapshot,
        unitLabelSnapshot: item.unitLabelSnapshot,
        quantity: item.quantity,
        unitPriceMinor: item.unitPriceMinor,
        unitPriceFormatted: formatInrFromMinor(item.unitPriceMinor),
        lineTotalMinor: item.lineTotalMinor,
        lineTotalFormatted: formatInrFromMinor(item.lineTotalMinor),
      })),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private isSameOrderPayload(
    existing: OrderWithRelations,
    customerId: string,
    sortedItems: ReadonlyArray<{ addonProductId: string; quantity: number }>,
    deliveryAddress: string,
    deliveryNote: string | null,
  ): boolean {
    if (existing.customerId !== customerId) return false;
    if (existing.deliveryAddress.trim() !== deliveryAddress.trim()) return false;
    if ((existing.deliveryNote?.trim() || null) !== deliveryNote) return false;
    if (existing.items.length !== sortedItems.length) return false;
    const existingSorted = [...existing.items]
      .map((i) => ({ addonProductId: i.addonProductId, quantity: i.quantity }))
      .sort((a, b) => a.addonProductId.localeCompare(b.addonProductId));
    return existingSorted.every(
      (item, idx) =>
        item.addonProductId === sortedItems[idx]!.addonProductId &&
        item.quantity === sortedItems[idx]!.quantity,
    );
  }

  private async resolveApprovedCustomer(user: AuthenticatedUser) {
    if (!user.customerProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const customer = await this.prisma.customerProfile.findFirst({
      where: {
        id: user.customerProfileId,
        deletedAt: null,
        user: { deletedAt: null, isActive: true },
      },
      select: {
        id: true,
        approvalStatus: true,
        addressLine: true,
        balanceMinor: true,
        user: {
          select: {
            fullName: true,
            phone: true,
            email: true,
          },
        },
      },
    });

    if (!customer) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    if (customer.approvalStatus !== CustomerApprovalStatus.APPROVED) {
      throw new ForbiddenException({
        code: 'CUSTOMER_NOT_APPROVED',
        message: getPlainErrorMessage('CUSTOMER_NOT_APPROVED'),
        userMessage: getPlainErrorMessage('CUSTOMER_NOT_APPROVED'),
      });
    }

    return customer;
  }

  async create(
    dto: CreateOrderDto,
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const customer = await this.resolveApprovedCustomer(user);
    const reqKey = this.parseIdempotencyHeader(req);

    const seenProductIds = new Set<string>();
    for (const item of dto.items) {
      if (seenProductIds.has(item.addonProductId)) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Each product can only appear once in an order.',
          userMessage: 'Each product can only appear once in an order.',
        });
      }
      seenProductIds.add(item.addonProductId);
    }

    const sortedItems = [...dto.items].sort((a, b) =>
      a.addonProductId.localeCompare(b.addonProductId),
    );
    const sortedIds = sortedItems.map((i) => i.addonProductId);
    const deliveryAddress =
      dto.deliveryAddress?.trim() || customer.addressLine;
    const deliveryNote = dto.deliveryNote?.trim() || null;

    if (reqKey) {
      const existing = await this.prisma.addonOrder.findUnique({
        where: { idempotencyKey: reqKey },
        include: ORDER_INCLUDE,
      });
      if (existing) {
        if (
          !this.isSameOrderPayload(
            existing,
            customer.id,
            sortedItems,
            deliveryAddress,
            deliveryNote,
          )
        ) {
          throw new ConflictException({
            code: 'DUPLICATE_REQUEST_CONFLICT',
            message: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
            userMessage: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
          });
        }
        return this.toDto(existing);
      }
    }

    try {
      const created = await this.prisma.runInTransaction(async (tx) => {
        if (reqKey) {
          const existingInTx = await tx.addonOrder.findUnique({
            where: { idempotencyKey: reqKey },
            include: ORDER_INCLUDE,
          });
          if (existingInTx) {
            if (
              !this.isSameOrderPayload(
                existingInTx,
                customer.id,
                sortedItems,
                deliveryAddress,
                deliveryNote,
              )
            ) {
              throw new ConflictException({
                code: 'DUPLICATE_REQUEST_CONFLICT',
                message: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
                userMessage: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
              });
            }
            return existingInTx;
          }
        }

        const lockedProducts = await tx.$queryRaw<
          Array<{
            id: string;
            name: string;
            unit_label: string;
            price_minor: number;
            stock_qty: number;
            allow_cod: boolean;
            allow_partial_cod: boolean;
            partial_cod_bps: number;
            min_order_qty: number;
            min_order_amount_minor: number;
            is_active: boolean;
            deleted_at: Date | null;
          }>
        >`
          SELECT id, name, unit_label, price_minor, stock_qty,
                 allow_cod, allow_partial_cod, partial_cod_bps,
                 min_order_qty, min_order_amount_minor,
                 is_active, deleted_at
          FROM addon_products
          WHERE id IN (${Prisma.join(sortedIds)})
          ORDER BY id ASC
          FOR UPDATE
        `;

        const productMap = new Map(lockedProducts.map((p) => [p.id, p]));

        for (const item of sortedItems) {
          const product = productMap.get(item.addonProductId);
          if (!product || product.deleted_at !== null || !product.is_active) {
            throw new BadRequestException({
              code: 'PRODUCT_UNAVAILABLE',
              message: getPlainErrorMessage('PRODUCT_UNAVAILABLE'),
              userMessage: getPlainErrorMessage('PRODUCT_UNAVAILABLE'),
            });
          }
        }

        // Evaluate per-product checkout rules (COD, Partial COD, min thresholds) & coupon
        const paymentMethod = dto.paymentMethod ?? PaymentMethod.COD;
        let lockedCoupon: {
          id: string;
          code: string;
          type: 'PERCENTAGE' | 'FLAT_MINOR';
          value: number;
          minOrderMinor: number;
          maxDiscountMinor: number | null;
          usageLimit: number | null;
          usedCount: number;
          startsAt: Date | null;
          endsAt: Date | null;
          isActive: boolean;
        } | null = null;

        if (dto.couponCode?.trim()) {
          const codeNorm = dto.couponCode.trim().toUpperCase();
          await tx.$queryRaw`SELECT id FROM coupons WHERE code = ${codeNorm} FOR UPDATE`;
          const found = await tx.coupon.findUnique({ where: { code: codeNorm } });
          if (!found) {
            throw new BadRequestException({
              code: 'COUPON_INVALID',
              message: getPlainErrorMessage('COUPON_INVALID'),
              userMessage: getPlainErrorMessage('COUPON_INVALID'),
            });
          }
          if (found.assignedCustomerId && found.assignedCustomerId !== customer.id) {
            throw new BadRequestException({
              code: 'COUPON_INVALID',
              message: 'This voucher code is reserved for another customer.',
              userMessage: 'This voucher code is reserved for another customer.',
            });
          }
          lockedCoupon = found;
        }

        const opRule = await tx.operationalRule.findUnique({
          where: { id: 'default' },
          select: {
            defaultGstBps: true,
            defaultDeliveryFeeMinor: true,
            freeDeliveryThresholdMinor: true,
          },
        });

        const quote = computeCheckoutQuote({
          items: sortedItems.map((item) => {
            const p = productMap.get(item.addonProductId)!;
            return {
              productId: p.id,
              productName: p.name,
              unitPriceMinor: p.price_minor,
              quantity: item.quantity,
              allowCod: p.allow_cod ?? true,
              allowPartialCod: p.allow_partial_cod ?? false,
              partialCodBps: p.partial_cod_bps ?? 2000,
              minOrderQty: p.min_order_qty ?? 1,
              minOrderAmountMinor: p.min_order_amount_minor ?? 0,
            };
          }),
          paymentMethod,
          coupon: lockedCoupon,
          gstBps: opRule?.defaultGstBps ?? 0,
          deliveryFeeMinor: opRule?.defaultDeliveryFeeMinor ?? 0,
          freeDeliveryThresholdMinor: opRule?.freeDeliveryThresholdMinor ?? 0,
          isSubscriptionOrder: dto.isSubscriptionOrder ?? false,
        });

        if (quote.violations.length > 0) {
          const first = quote.violations[0]!;
          throw new BadRequestException({
            code: first.code,
            message: first.message,
            userMessage: first.message,
          });
        }

        const orderItemCreates: Array<{
          addonProductId: string;
          productNameSnapshot: string;
          unitLabelSnapshot: string;
          quantity: number;
          unitPriceMinor: number;
          lineTotalMinor: number;
        }> = [];

        for (const item of sortedItems) {
          const product = productMap.get(item.addonProductId)!;
          const updatedCount = await tx.$executeRaw`
            UPDATE addon_products
            SET stock_qty = stock_qty - ${item.quantity}, updated_at = NOW()
            WHERE id = ${item.addonProductId} AND stock_qty >= ${item.quantity}
          `;
          if (updatedCount !== 1) {
            throw new ConflictException({
              code: 'INSUFFICIENT_STOCK',
              message: getPlainErrorMessage('INSUFFICIENT_STOCK'),
              userMessage: getPlainErrorMessage('INSUFFICIENT_STOCK'),
            });
          }

          const lineTotalMinor = multiplyMinorByQty(
            product.price_minor,
            item.quantity,
          );
          orderItemCreates.push({
            addonProductId: product.id,
            productNameSnapshot: product.name,
            unitLabelSnapshot: product.unit_label,
            quantity: item.quantity,
            unitPriceMinor: product.price_minor,
            lineTotalMinor,
          });
        }

        if (lockedCoupon) {
          await tx.coupon.update({
            where: { id: lockedCoupon.id },
            data: { usedCount: { increment: 1 } },
          });
        }

        const totalAmountMinor = quote.totalAmountMinor;
        if (totalAmountMinor <= 0 && quote.subtotalMinor <= 0) {
          throw new BadRequestException({
            code: 'VALIDATION_ERROR',
            message: getPlainErrorMessage('VALIDATION_ERROR'),
            userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
          });
        }

        const custRows = await tx.$queryRaw<
          Array<{ id: string; balance_minor: number }>
        >`
          SELECT id, balance_minor
          FROM customer_profiles
          WHERE id = ${customer.id}
          FOR UPDATE
        `;
        const custRow = custRows[0];
        if (!custRow) {
          throw new NotFoundException({
            code: 'NOT_FOUND',
            message: getPlainErrorMessage('NOT_FOUND'),
            userMessage: getPlainErrorMessage('NOT_FOUND'),
          });
        }

        const newBalance = custRow.balance_minor - totalAmountMinor;
        if (!Number.isSafeInteger(newBalance)) {
          throw new BadRequestException({
            code: 'VALIDATION_ERROR',
            message: getPlainErrorMessage('VALIDATION_ERROR'),
            userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
          });
        }

        await tx.customerProfile.update({
          where: { id: customer.id },
          data: { balanceMinor: newBalance },
        });

        const orderNumber = `OH-${getTodayIst().replace(/-/g, '')}-${randomBytes(4).toString('hex').toUpperCase()}`;
        const gatewayOrderId =
          quote.onlinePayableMinor > 0 ? `CF_${orderNumber}` : null;

        let gatewayPaymentSessionId: string | null = null;
        if (gatewayOrderId && quote.onlinePayableMinor > 0) {
          const session = await this.cashfree.createOrderSession({
            gatewayOrderId,
            amountMinor: quote.onlinePayableMinor,
            customerId: customer.id,
            customerName: customer.user.fullName,
            customerPhone: customer.user.phone,
            customerEmail: customer.user.email,
          });
          gatewayPaymentSessionId = session.paymentSessionId;
        }

        const order = await tx.addonOrder.create({
          data: {
            orderNumber,
            customerId: customer.id,
            subtotalMinor: quote.subtotalMinor,
            discountMinor: quote.discountMinor,
            gstMinor: quote.gstMinor,
            deliveryFeeMinor: quote.deliveryFeeMinor,
            couponCode: quote.appliedCouponCode,
            totalAmountMinor,
            paymentMethod,
            paymentGatewayStatus: PaymentGatewayStatus.PENDING,
            onlinePayableMinor: quote.onlinePayableMinor,
            codPayableMinor: quote.codPayableMinor,
            gatewayOrderId,
            gatewayPaymentSessionId,
            deliveryAddress,
            deliveryNote,
            status: AddonOrderStatus.PLACED,
            idempotencyKey: reqKey ?? null,
            items: {
              create: orderItemCreates,
            },
          },
          include: ORDER_INCLUDE,
        });

        if (gatewayOrderId && quote.onlinePayableMinor > 0) {
          await tx.paymentTransaction.create({
            data: {
              orderId: order.id,
              customerId: customer.id,
              gateway: 'CASHFREE',
              gatewayOrderId,
              amountMinor: quote.onlinePayableMinor,
              status: PaymentGatewayStatus.PENDING,
            },
          });
        }

        await tx.ledgerEntry.create({
          data: {
            customerId: customer.id,
            entryType: LedgerEntryType.ADDON_ORDER_CHARGE,
            direction: LedgerDirection.DEBIT,
            amountMinor: totalAmountMinor,
            balanceAfterMinor: newBalance,
            description: `Extra product order ${order.orderNumber}`,
            addonOrderId: order.id,
            createdByUserId: user.userId,
            idempotencyKey: `addon_order:${order.id}`,
          },
        });

        await this.audit.log(
          {
            actorUserId: user.userId,
            actorRole: user.role,
            action: 'ADDON_ORDER_PLACED',
            entityType: 'AddonOrder',
            entityId: order.id,
            after: {
              orderNumber: order.orderNumber,
              customerId: order.customerId,
              totalAmountMinor: order.totalAmountMinor,
              status: order.status,
              itemCount: order.items.length,
            },
            ipAddress: getTrustedClientIp(req),
            userAgent: req.header('user-agent') ?? null,
            requestId: req.requestId,
          },
          tx,
        );

        return order;
      });

      return this.toDto(created);
    } catch (error) {
      if (
        reqKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.addonOrder.findUnique({
          where: { idempotencyKey: reqKey },
          include: ORDER_INCLUDE,
        });
        if (existing) {
          if (
            !this.isSameOrderPayload(
              existing,
              customer.id,
              sortedItems,
              deliveryAddress,
              deliveryNote,
            )
          ) {
            throw new ConflictException({
              code: 'DUPLICATE_REQUEST_CONFLICT',
              message: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
              userMessage: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
            });
          }
          return this.toDto(existing);
        }
      }
      throw error;
    }
  }

  async listMy(query: ListMyOrdersDto, user: AuthenticatedUser) {
    if (!user.customerProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const where: Prisma.AddonOrderWhereInput = {
      customerId: user.customerProfileId,
      ...(query.status ? { status: query.status } : {}),
    };

    if (query.search && query.search.trim().length > 0) {
      where.orderNumber = {
        contains: query.search.trim(),
        mode: 'insensitive',
      };
    }

    let orderBy: Prisma.AddonOrderOrderByWithRelationInput[];
    if (query.sortBy === 'totalAmountMinor') {
      orderBy = [{ totalAmountMinor: query.sortOrder }, { id: 'desc' }];
    } else if (query.sortBy === 'status') {
      orderBy = [{ status: query.sortOrder }, { createdAt: 'desc' }, { id: 'desc' }];
    } else {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    }

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.addonOrder.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: ORDER_INCLUDE,
      }),
      this.prisma.addonOrder.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  private buildOrderListWhere(query: {
    status?: AddonOrderStatus;
    customerId?: string;
    productId?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
  }): Prisma.AddonOrderWhereInput {
    if (
      query.fromDate &&
      query.toDate &&
      compareIstDates(query.fromDate, query.toDate) > 0
    ) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: getPlainErrorMessage('INVALID_DATE_RANGE'),
        userMessage: getPlainErrorMessage('INVALID_DATE_RANGE'),
      });
    }

    const where: Prisma.AddonOrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.productId
        ? { items: { some: { addonProductId: query.productId } } }
        : {}),
    };

    if (query.fromDate || query.toDate) {
      where.createdAt = {
        ...(query.fromDate ? { gte: istDateStartUtc(query.fromDate) } : {}),
        ...(query.toDate ? { lte: istDateEndUtc(query.toDate) } : {}),
      };
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { orderNumber: { contains: q, mode: 'insensitive' } },
        { customer: { user: { fullName: { contains: q, mode: 'insensitive' } } } },
        { customer: { user: { phone: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    return where;
  }

  async listAll(query: ListOrdersDto) {
    const where = this.buildOrderListWhere(query);

    let orderBy: Prisma.AddonOrderOrderByWithRelationInput[];
    if (query.sortBy === 'totalAmountMinor') {
      orderBy = [{ totalAmountMinor: query.sortOrder }, { id: 'desc' }];
    } else if (query.sortBy === 'status') {
      orderBy = [{ status: query.sortOrder }, { createdAt: 'desc' }, { id: 'desc' }];
    } else {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    }

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.addonOrder.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: ORDER_INCLUDE,
      }),
      this.prisma.addonOrder.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async getProductDemand(query: ProductDemandQueryDto) {
    // Exclude productId from the order filter so the dropdown always receives
    // accurate demand numbers for every product while one product is selected.
    const orderWhere = this.buildOrderListWhere({
      status: query.status,
      fromDate: query.fromDate,
      toDate: query.toDate,
      search: query.search,
    });

    const [catalogProducts, orderItems] = await Promise.all([
      this.prisma.addonProduct.findMany({
        where: { deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          unitLabel: true,
          category: true,
          stockQty: true,
          priceMinor: true,
          isActive: true,
        },
      }),
      this.prisma.addonOrderItem.findMany({
        where: { addonOrder: orderWhere },
        select: {
          addonOrderId: true,
          addonProductId: true,
          productNameSnapshot: true,
          unitLabelSnapshot: true,
          quantity: true,
          lineTotalMinor: true,
          addonOrder: {
            select: {
              status: true,
            },
          },
        },
      }),
    ]);

    interface ProductDemandBucket {
      addonProductId: string;
      productName: string;
      unitLabel: string;
      category: ProductCategory | null;
      categoryLabel: string;
      currentStockQty: number;
      unitPriceMinor: number;
      isActive: boolean;
      placedQty: number;
      confirmedQty: number;
      outForDeliveryQty: number;
      deliveredQty: number;
      cancelledQty: number;
      totalValueMinor: number;
      orderIds: Set<string>;
      cancelledOrderIds: Set<string>;
    }

    const buckets = new Map<string, ProductDemandBucket>();
    for (const prod of catalogProducts) {
      buckets.set(prod.id, {
        addonProductId: prod.id,
        productName: prod.name,
        unitLabel: prod.unitLabel,
        category: prod.category,
        categoryLabel: PRODUCT_CATEGORY_LABELS[prod.category] ?? 'Farm Store',
        currentStockQty: prod.stockQty,
        unitPriceMinor: prod.priceMinor,
        isActive: prod.isActive,
        placedQty: 0,
        confirmedQty: 0,
        outForDeliveryQty: 0,
        deliveredQty: 0,
        cancelledQty: 0,
        totalValueMinor: 0,
        orderIds: new Set<string>(),
        cancelledOrderIds: new Set<string>(),
      });
    }

    const includeCancelledInTotals = query.status === AddonOrderStatus.CANCELLED;
    const distinctActiveOrderIds = new Set<string>();
    const distinctSelectedOrderIds = new Set<string>();

    for (const item of orderItems) {
      let bucket = buckets.get(item.addonProductId);
      if (!bucket) {
        bucket = {
          addonProductId: item.addonProductId,
          productName: item.productNameSnapshot,
          unitLabel: item.unitLabelSnapshot,
          category: null,
          categoryLabel: 'Farm Store',
          currentStockQty: 0,
          unitPriceMinor: 0,
          isActive: false,
          placedQty: 0,
          confirmedQty: 0,
          outForDeliveryQty: 0,
          deliveredQty: 0,
          cancelledQty: 0,
          totalValueMinor: 0,
          orderIds: new Set<string>(),
          cancelledOrderIds: new Set<string>(),
        };
        buckets.set(item.addonProductId, bucket);
      }

      const st = item.addonOrder.status;
      if (st === AddonOrderStatus.PLACED) {
        bucket.placedQty += item.quantity;
      } else if (st === AddonOrderStatus.CONFIRMED) {
        bucket.confirmedQty += item.quantity;
      } else if (st === AddonOrderStatus.OUT_FOR_DELIVERY) {
        bucket.outForDeliveryQty += item.quantity;
      } else if (st === AddonOrderStatus.DELIVERED) {
        bucket.deliveredQty += item.quantity;
      } else if (st === AddonOrderStatus.CANCELLED) {
        bucket.cancelledQty += item.quantity;
      }

      const countsInPrimary = includeCancelledInTotals
        ? st === AddonOrderStatus.CANCELLED
        : st !== AddonOrderStatus.CANCELLED;

      if (countsInPrimary) {
        bucket.totalValueMinor += item.lineTotalMinor;
        bucket.orderIds.add(item.addonOrderId);
        distinctActiveOrderIds.add(item.addonOrderId);
        if (!query.productId || item.addonProductId === query.productId) {
          distinctSelectedOrderIds.add(item.addonOrderId);
        }
      } else if (st === AddonOrderStatus.CANCELLED) {
        bucket.cancelledOrderIds.add(item.addonOrderId);
      }
    }

    const products = Array.from(buckets.values())
      .map((b) => {
        const pendingToDeliverQty =
          b.placedQty + b.confirmedQty + b.outForDeliveryQty;
        const totalDemandQty = includeCancelledInTotals
          ? b.cancelledQty
          : pendingToDeliverQty + b.deliveredQty;
        const stockShortfallQty = Math.max(
          0,
          pendingToDeliverQty - b.currentStockQty,
        );

        return {
          addonProductId: b.addonProductId,
          productName: b.productName,
          unitLabel: b.unitLabel,
          category: b.category,
          categoryLabel: b.categoryLabel,
          currentStockQty: b.currentStockQty,
          unitPriceMinor: b.unitPriceMinor,
          unitPriceFormatted: formatInrFromMinor(b.unitPriceMinor),
          isActive: b.isActive,
          totalDemandQty,
          pendingToDeliverQty,
          placedQty: b.placedQty,
          confirmedQty: b.confirmedQty,
          outForDeliveryQty: b.outForDeliveryQty,
          deliveredQty: b.deliveredQty,
          cancelledQty: b.cancelledQty,
          orderCount: b.orderIds.size,
          cancelledOrderCount: b.cancelledOrderIds.size,
          totalValueMinor: b.totalValueMinor,
          totalValueFormatted: formatInrFromMinor(b.totalValueMinor),
          stockShortfallQty,
        };
      })
      .sort((a, b) => {
        if (b.totalDemandQty !== a.totalDemandQty) {
          return b.totalDemandQty - a.totalDemandQty;
        }
        if (b.pendingToDeliverQty !== a.pendingToDeliverQty) {
          return b.pendingToDeliverQty - a.pendingToDeliverQty;
        }
        return a.productName.localeCompare(b.productName);
      });

    const selectedProduct = query.productId
      ? (products.find((p) => p.addonProductId === query.productId) ?? null)
      : null;

    const scopedList = selectedProduct ? [selectedProduct] : products;
    const totalUnitsDemanded = scopedList.reduce(
      (sum, p) => sum + p.totalDemandQty,
      0,
    );
    const pendingUnitsToDeliver = scopedList.reduce(
      (sum, p) => sum + p.pendingToDeliverQty,
      0,
    );
    const deliveredUnits = scopedList.reduce(
      (sum, p) => sum + p.deliveredQty,
      0,
    );
    const cancelledUnits = scopedList.reduce(
      (sum, p) => sum + p.cancelledQty,
      0,
    );
    const totalValueMinor = scopedList.reduce(
      (sum, p) => sum + p.totalValueMinor,
      0,
    );

    return {
      statusFilter: query.status ?? null,
      fromDate: query.fromDate ?? null,
      toDate: query.toDate ?? null,
      selectedProductId: query.productId ?? null,
      selectedProduct,
      summary: {
        productsWithDemandCount: products.filter((p) => p.totalDemandQty > 0)
          .length,
        totalCatalogProducts: products.length,
        totalOrdersCount: query.productId
          ? distinctSelectedOrderIds.size
          : distinctActiveOrderIds.size,
        totalUnitsDemanded,
        pendingUnitsToDeliver,
        deliveredUnits,
        cancelledUnits,
        totalValueMinor,
        totalValueFormatted: formatInrFromMinor(totalValueMinor),
      },
      products,
    };
  }

  async getById(id: string, user: AuthenticatedUser) {
    const where: Prisma.AddonOrderWhereInput =
      user.role === UserRole.CONSUMER
        ? { id, customerId: user.customerProfileId ?? '__none__' }
        : { id };

    const row = await this.prisma.addonOrder.findFirst({
      where,
      include: ORDER_INCLUDE,
    });

    if (!row) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    return this.toDto(row);
  }

  async updateStatus(
    id: string,
    dto: UpdateOrderStatusDto,
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const reason = dto.reason?.trim() || null;

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{
          id: string;
          customer_id: string;
          order_number: string;
          total_amount_minor: number;
          status: AddonOrderStatus;
        }>
      >`
        SELECT id, customer_id, order_number, total_amount_minor, status
        FROM addon_orders
        WHERE id = ${id}
        FOR UPDATE
      `;

      const locked = lockedRows[0];
      if (!locked) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      assertValidOrderTransition(locked.status, dto.status);

      let restoredStock = false;
      let ledgerCreditId: string | null = null;

      if (dto.status === AddonOrderStatus.CANCELLED) {
        const orderItems = await tx.addonOrderItem.findMany({
          where: { addonOrderId: locked.id },
          orderBy: { addonProductId: 'asc' },
          select: { addonProductId: true, quantity: true },
        });

        if (orderItems.length > 0) {
          const prodIds = orderItems.map((i) => i.addonProductId);
          await tx.$queryRaw`
            SELECT id
            FROM addon_products
            WHERE id IN (${Prisma.join(prodIds)})
            ORDER BY id ASC
            FOR UPDATE
          `;

          for (const item of orderItems) {
            await tx.addonProduct.update({
              where: { id: item.addonProductId },
              data: { stockQty: { increment: item.quantity } },
            });
          }
          restoredStock = true;
        }

        const custRows = await tx.$queryRaw<
          Array<{ id: string; balance_minor: number }>
        >`
          SELECT id, balance_minor
          FROM customer_profiles
          WHERE id = ${locked.customer_id}
          FOR UPDATE
        `;
        const custRow = custRows[0];
        if (!custRow) {
          throw new NotFoundException({
            code: 'NOT_FOUND',
            message: getPlainErrorMessage('NOT_FOUND'),
            userMessage: getPlainErrorMessage('NOT_FOUND'),
          });
        }

        const newBalance = custRow.balance_minor + locked.total_amount_minor;
        if (!Number.isSafeInteger(newBalance)) {
          throw new BadRequestException({
            code: 'VALIDATION_ERROR',
            message: getPlainErrorMessage('VALIDATION_ERROR'),
            userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
          });
        }

        await tx.customerProfile.update({
          where: { id: locked.customer_id },
          data: { balanceMinor: newBalance },
        });

        const ledgerEntry = await tx.ledgerEntry.create({
          data: {
            customerId: locked.customer_id,
            entryType: LedgerEntryType.MANUAL_ADJUSTMENT_CREDIT,
            direction: LedgerDirection.CREDIT,
            amountMinor: locked.total_amount_minor,
            balanceAfterMinor: newBalance,
            description: `Order ${locked.order_number} cancelled — amount credited back`,
            addonOrderId: locked.id,
            createdByUserId: user.userId,
            idempotencyKey: `addon_order_cancel:${locked.id}`,
          },
        });
        ledgerCreditId = ledgerEntry.id;
      }

      const order = await tx.addonOrder.update({
        where: { id: locked.id },
        data: { status: dto.status },
        include: ORDER_INCLUDE,
      });

      await this.audit.log(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: 'ADDON_ORDER_STATUS_UPDATED',
          entityType: 'AddonOrder',
          entityId: locked.id,
          before: { status: locked.status },
          after: {
            status: order.status,
            restoredStock,
            ledgerCreditId,
          },
          reason,
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return order;
    });

    return this.toDto(updated);
  }
}
