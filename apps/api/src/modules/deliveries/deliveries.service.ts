import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import {
  CodSourceType,
  CustomerApprovalStatus,
  DeliveryStatus,
  LeakageClaimStatus,
  LedgerDirection,
  LedgerEntryType,
} from '@prisma/client';
import {
  dbDateToIstString,
  getPlainErrorMessage,
  getTodayIst,
  istDateToDbDate,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';
import { EffectiveMilkResolver } from '../calendar/effective-milk.resolver';

export interface PouchTotalSummary {
  milkPouchId: string;
  name: string;
  volumeMl: number;
  totalQuantity: number;
  totalVolumeMl: number;
}

@Injectable()
export class DeliveriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly resolver: EffectiveMilkResolver,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly storage?: ReceiptStorageService,
  ) {}

  private async requireDeliveryBoy(user: AuthenticatedUser) {
    if (!user.deliveryBoyProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const deliveryBoy = await this.prisma.deliveryBoyProfile.findFirst({
      where: {
        id: user.deliveryBoyProfileId,
        isActive: true,
        deletedAt: null,
        user: { isActive: true, deletedAt: null },
      },
      select: { id: true },
    });

    if (!deliveryBoy) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    return deliveryBoy;
  }

  async getRouteForDate(user: AuthenticatedUser, dateYmd?: string) {
    const deliveryBoy = await this.requireDeliveryBoy(user);
    const targetDate = dateYmd ?? getTodayIst();
    const dbDate = istDateToDbDate(targetDate);

    // Check active leave substitutions on this date
    const activeSubstitutions = this.prisma.deliveryBoyLeaveSubstitution?.findMany
      ? await this.prisma.deliveryBoyLeaveSubstitution.findMany({
          where: {
            isActive: true,
            startDate: { lte: dbDate },
            endDate: { gte: dbDate },
            OR: [
              { absentDeliveryBoyId: deliveryBoy.id },
              { substituteDeliveryBoyId: deliveryBoy.id },
            ],
          },
          include: {
            absentDeliveryBoy: {
              select: { id: true, user: { select: { fullName: true } } },
            },
          },
        })
      : [];

    const substitutedOut = activeSubstitutions.some(
      (s) => s.absentDeliveryBoyId === deliveryBoy.id,
    );
    const coveredBoyIds = activeSubstitutions
      .filter((s) => s.substituteDeliveryBoyId === deliveryBoy.id)
      .map((s) => s.absentDeliveryBoyId);

    const coveredNameMap = new Map(
      activeSubstitutions
        .filter((s) => s.substituteDeliveryBoyId === deliveryBoy.id)
        .map((s) => [s.absentDeliveryBoyId, s.absentDeliveryBoy.user.fullName]),
    );

    const effectiveOwnerBoyIds: string[] = [];
    if (!substitutedOut) {
      effectiveOwnerBoyIds.push(deliveryBoy.id);
    }
    for (const cid of coveredBoyIds) {
      if (!effectiveOwnerBoyIds.includes(cid)) {
        effectiveOwnerBoyIds.push(cid);
      }
    }

    const assignedCustomers =
      effectiveOwnerBoyIds.length === 0
        ? []
        : await this.prisma.customerProfile.findMany({
            where: {
              assignedDeliveryBoyId:
                effectiveOwnerBoyIds.length === 1
                  ? effectiveOwnerBoyIds[0]
                  : { in: effectiveOwnerBoyIds },
              approvalStatus: CustomerApprovalStatus.APPROVED,
              deletedAt: null,
              user: { isActive: true, deletedAt: null },
            },
            orderBy: [
              { routeSequenceOrder: 'asc' },
              { user: { fullName: 'asc' } },
              { id: 'asc' },
            ],
            select: {
              id: true,
              userId: true,
              assignedDeliveryBoyId: true,
              societyGroupId: true,
              routeSequenceOrder: true,
              addressLine: true,
              landmark: true,
              latitude: true,
              longitude: true,
              approvalStatus: true,
              deletedAt: true,
              user: {
                select: {
                  fullName: true,
                  phone: true,
                },
              },
              zone: {
                select: {
                  id: true,
                  name: true,
                  color: true,
                  deletedAt: true,
                },
              },
              societyGroup: {
                select: {
                  id: true,
                  name: true,
                  sortOrder: true,
                },
              },
            },
          });

    const [resolvedByCustomer, existingRecords, societyGroups, allocation] =
      await Promise.all([
        this.resolver.resolveForCustomersOnDate(
          targetDate,
          assignedCustomers.map((c) => ({
            id: c.id,
            approvalStatus: c.approvalStatus,
            deletedAt: c.deletedAt,
          })),
        ),
        typeof this.prisma.dailyDeliveryRecord?.findMany === 'function' &&
        assignedCustomers.length > 0
          ? this.prisma.dailyDeliveryRecord.findMany({
              where: {
                deliveryDate: dbDate,
                customerId: { in: assignedCustomers.map((c) => c.id) },
              },
              select: {
                customerId: true,
                status: true,
                deliveredAt: true,
              },
            })
          : Promise.resolve([]),
        typeof this.prisma.customerSocietyGroup?.findMany === 'function'
          ? this.prisma.customerSocietyGroup.findMany({
              where: { deliveryBoyId: deliveryBoy.id },
              orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
              select: { id: true, name: true, sortOrder: true, zoneId: true },
            })
          : Promise.resolve([]),
        typeof this.prisma.vendorBoyAllocation?.findFirst === 'function'
          ? this.prisma.vendorBoyAllocation.findFirst({
              where: { deliveryBoyId: deliveryBoy.id, supplyDate: dbDate },
              include: {
                leakageClaims: {
                  orderBy: { createdAt: 'desc' },
                  select: {
                    id: true,
                    wastedPouches: true,
                    status: true,
                    capturedAt: true,
                    notes: true,
                  },
                },
              },
            })
          : Promise.resolve(null),
      ]);

    const deliveredMap = new Map<
      string,
      { status: DeliveryStatus; deliveredAt: Date | null }
    >();
    for (const r of existingRecords) {
      const prev = deliveredMap.get(r.customerId);
      if (!prev || r.status === DeliveryStatus.DELIVERED) {
        deliveredMap.set(r.customerId, {
          status: r.status,
          deliveredAt: r.deliveredAt,
        });
      }
    }

    const activeCustomers: Array<{
      customerId: string;
      userId: string;
      fullName: string;
      phone: string;
      addressLine: string;
      landmark: string | null;
      latitude: number | null;
      longitude: number | null;
      zone: { id: string; name: string; color: string } | null;
      societyGroup: { id: string; name: string; sortOrder: number } | null;
      routeSequenceOrder: number;
      isSubstituteStop: boolean;
      originalDeliveryBoyName: string | null;
      deliveryStatus: DeliveryStatus;
      deliveredAt: Date | null;
      source: string;
      items: Array<{
        milkPouchId: string;
        pouchName: string;
        volumeMl: number;
        priceMinor: number;
        quantity: number;
        totalVolumeMl: number;
        lineAmountMinor: number;
      }>;
      totalPouches: number;
      totalLitresMl: number;
    }> = [];

    const pouchMap = new Map<string, PouchTotalSummary>();
    let skippedOnLeaveCount = 0;

    for (const customer of assignedCustomers) {
      const resolved = resolvedByCustomer.get(customer.id);
      if (!resolved) {
        continue;
      }

      if (resolved.onLeave) {
        skippedOnLeaveCount += 1;
        continue;
      }

      if (!resolved.isDeliverable || resolved.totalLitresMl <= 0) {
        continue;
      }

      for (const item of resolved.items) {
        const existing = pouchMap.get(item.milkPouchId);
        if (existing) {
          existing.totalQuantity += item.quantity;
          existing.totalVolumeMl += item.totalVolumeMl;
        } else {
          pouchMap.set(item.milkPouchId, {
            milkPouchId: item.milkPouchId,
            name: item.pouchName,
            volumeMl: item.volumeMl,
            totalQuantity: item.quantity,
            totalVolumeMl: item.totalVolumeMl,
          });
        }
      }

      const recStatus = deliveredMap.get(customer.id);
      const isSub =
        customer.assignedDeliveryBoyId !== null &&
        customer.assignedDeliveryBoyId !== deliveryBoy.id;

      activeCustomers.push({
        customerId: customer.id,
        userId: customer.userId,
        fullName: customer.user.fullName,
        phone: customer.user.phone,
        addressLine: customer.addressLine,
        landmark: customer.landmark,
        latitude: customer.latitude,
        longitude: customer.longitude,
        zone:
          customer.zone && customer.zone.deletedAt === null
            ? {
                id: customer.zone.id,
                name: customer.zone.name,
                color: customer.zone.color,
              }
            : null,
        societyGroup: customer.societyGroup
          ? {
              id: customer.societyGroup.id,
              name: customer.societyGroup.name,
              sortOrder: customer.societyGroup.sortOrder,
            }
          : null,
        routeSequenceOrder: customer.routeSequenceOrder ?? 0,
        isSubstituteStop: isSub,
        originalDeliveryBoyName: isSub
          ? (coveredNameMap.get(customer.assignedDeliveryBoyId!) ?? null)
          : null,
        deliveryStatus: recStatus?.status ?? DeliveryStatus.SCHEDULED,
        deliveredAt: recStatus?.deliveredAt ?? null,
        source: resolved.source,
        items: resolved.items,
        totalPouches: resolved.totalPouches,
        totalLitresMl: resolved.totalLitresMl,
      });
    }

    // Sort straight-line sequence: societyGroup.sortOrder -> routeSequenceOrder -> fullName
    activeCustomers.sort((a, b) => {
      const gA = a.societyGroup ? a.societyGroup.sortOrder : Number.MAX_SAFE_INTEGER;
      const gB = b.societyGroup ? b.societyGroup.sortOrder : Number.MAX_SAFE_INTEGER;
      if (gA !== gB) return gA - gB;
      if (a.routeSequenceOrder !== b.routeSequenceOrder) {
        return a.routeSequenceOrder - b.routeSequenceOrder;
      }
      return a.fullName.localeCompare(b.fullName);
    });

    const pouchTotals = Array.from(pouchMap.values()).sort(
      (a, b) => a.volumeMl - b.volumeMl,
    );
    const totalPouches = pouchTotals.reduce((acc, p) => acc + p.totalQuantity, 0);
    const totalLitresMl = pouchTotals.reduce((acc, p) => acc + p.totalVolumeMl, 0);
    const deliveredCount = activeCustomers.filter(
      (c) => c.deliveryStatus === DeliveryStatus.DELIVERED,
    ).length;

    return {
      date: targetDate,
      deliveryBoyId: deliveryBoy.id,
      substitutedOut,
      coveringBoyCount: coveredBoyIds.length,
      totalActiveCustomers: activeCustomers.length,
      activeCustomerCount: activeCustomers.length,
      deliveredCustomersCount: deliveredCount,
      skippedOnLeaveCount,
      totalPouches,
      totalLitresMl,
      pouchTotals,
      totalsByPouch: pouchTotals,
      societyGroups,
      allocation: allocation
        ? {
            id: allocation.id,
            allocatedPouches: allocation.allocatedPouches,
            returnedPouches: allocation.returnedPouches,
            leakageClaims: allocation.leakageClaims,
          }
        : null,
      deliveries: activeCustomers,
      customers: activeCustomers,
    };
  }

  async listSocietyGroups(user: AuthenticatedUser) {
    const boy = await this.requireDeliveryBoy(user);
    const groups = await this.prisma.customerSocietyGroup.findMany({
      where: { deliveryBoyId: boy.id },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { customers: true } } },
    });
    return {
      items: groups.map((g) => ({
        id: g.id,
        name: g.name,
        sortOrder: g.sortOrder,
        zoneId: g.zoneId,
        customerCount: g._count.customers,
      })),
    };
  }

  async createSocietyGroup(
    dto: { name: string; sortOrder?: number; zoneId?: string },
    user: AuthenticatedUser,
  ) {
    const boy = await this.requireDeliveryBoy(user);
    const count = await this.prisma.customerSocietyGroup.count({
      where: { deliveryBoyId: boy.id },
    });
    const created = await this.prisma.customerSocietyGroup.create({
      data: {
        deliveryBoyId: boy.id,
        name: dto.name.trim(),
        sortOrder: dto.sortOrder ?? count + 1,
        zoneId: dto.zoneId ?? null,
      },
    });
    return created;
  }

  async updateSocietyGroup(
    groupId: string,
    dto: { name?: string; sortOrder?: number },
    user: AuthenticatedUser,
  ) {
    const boy = await this.requireDeliveryBoy(user);
    const existing = await this.prisma.customerSocietyGroup.findFirst({
      where: { id: groupId, deliveryBoyId: boy.id },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }
    return this.prisma.customerSocietyGroup.update({
      where: { id: groupId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });
  }

  async deleteSocietyGroup(groupId: string, user: AuthenticatedUser) {
    const boy = await this.requireDeliveryBoy(user);
    const existing = await this.prisma.customerSocietyGroup.findFirst({
      where: { id: groupId, deliveryBoyId: boy.id },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }
    await this.prisma.customerSocietyGroup.delete({ where: { id: groupId } });
    return { ok: true, id: groupId };
  }

  async updateSequence(
    dto: {
      groupOrders?: Array<{ id: string; sortOrder: number }>;
      customerOrders: Array<{
        customerId: string;
        societyGroupId?: string | null;
        routeSequenceOrder: number;
      }>;
    },
    user: AuthenticatedUser,
  ) {
    const boy = await this.requireDeliveryBoy(user);

    await this.prisma.runInTransaction(async (tx) => {
      if (dto.groupOrders && dto.groupOrders.length > 0) {
        const myGroups = await tx.customerSocietyGroup.findMany({
          where: { deliveryBoyId: boy.id },
          select: { id: true },
        });
        const myGroupIds = new Set(myGroups.map((g) => g.id));
        for (const g of dto.groupOrders) {
          if (!myGroupIds.has(g.id)) {
            throw new ForbiddenException({
              code: 'FORBIDDEN',
              message: getPlainErrorMessage('FORBIDDEN'),
              userMessage: getPlainErrorMessage('FORBIDDEN'),
            });
          }
          await tx.customerSocietyGroup.update({
            where: { id: g.id },
            data: { sortOrder: g.sortOrder },
          });
        }
      }

      if (dto.customerOrders.length > 0) {
        const custIds = dto.customerOrders.map((c) => c.customerId);
        const ownedCustomers = await tx.customerProfile.findMany({
          where: {
            id: { in: custIds },
            assignedDeliveryBoyId: boy.id,
            deletedAt: null,
          },
          select: { id: true },
        });
        const ownedSet = new Set(ownedCustomers.map((c) => c.id));
        for (const item of dto.customerOrders) {
          if (!ownedSet.has(item.customerId)) {
            continue;
          }
          await tx.customerProfile.update({
            where: { id: item.customerId },
            data: {
              routeSequenceOrder: item.routeSequenceOrder,
              ...(item.societyGroupId !== undefined
                ? { societyGroupId: item.societyGroupId }
                : {}),
            },
          });
        }
      }
    });

    return { ok: true, updatedCount: dto.customerOrders.length };
  }

  async markDelivered(
    dto: {
      customerId: string;
      date?: string;
      codCollectedMinor?: number;
      notes?: string;
    },
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const boy = await this.requireDeliveryBoy(user);
    const targetDate = dto.date ?? getTodayIst();
    const dbDate = istDateToDbDate(targetDate);

    // Confirm this boy is authorized to deliver to this customer today (own customer OR covering substitute)
    const customer = await this.prisma.customerProfile.findFirst({
      where: {
        id: dto.customerId,
        approvalStatus: CustomerApprovalStatus.APPROVED,
        deletedAt: null,
      },
      select: {
        id: true,
        assignedDeliveryBoyId: true,
        approvalStatus: true,
        deletedAt: true,
        balanceMinor: true,
      },
    });
    if (!customer || !customer.assignedDeliveryBoyId) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    if (customer.assignedDeliveryBoyId !== boy.id) {
      const sub = await this.prisma.deliveryBoyLeaveSubstitution.findFirst({
        where: {
          absentDeliveryBoyId: customer.assignedDeliveryBoyId,
          substituteDeliveryBoyId: boy.id,
          isActive: true,
          startDate: { lte: dbDate },
          endDate: { gte: dbDate },
        },
        select: { id: true },
      });
      if (!sub) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: getPlainErrorMessage('FORBIDDEN'),
          userMessage: getPlainErrorMessage('FORBIDDEN'),
        });
      }
    }

    const resolvedMap = await this.resolver.resolveForCustomersOnDate(targetDate, [
      {
        id: customer.id,
        approvalStatus: customer.approvalStatus,
        deletedAt: customer.deletedAt,
      },
    ]);
    const resolved = resolvedMap.get(customer.id);
    if (!resolved || resolved.onLeave || resolved.items.length === 0) {
      throw new BadRequestException({
        code: 'INVALID_STATE_TRANSITION',
        message: 'No scheduled milk delivery found for this customer today.',
        userMessage: 'No scheduled milk delivery found for this customer today.',
      });
    }

    const now = new Date();
    const saved = await this.prisma.runInTransaction(async (tx) => {
      const records = [];
      for (const item of resolved.items) {
        const rec = await tx.dailyDeliveryRecord.upsert({
          where: {
            deliveryDate_customerId_milkPouchId: {
              deliveryDate: dbDate,
              customerId: customer.id,
              milkPouchId: item.milkPouchId,
            },
          },
          update: {
            status: DeliveryStatus.DELIVERED,
            deliveredAt: now,
            actualDeliveredByBoyId: boy.id,
            quantity: item.quantity,
            unitPriceMinor: item.priceMinor,
            totalAmountMinor: item.lineAmountMinor,
          },
          create: {
            deliveryDate: dbDate,
            customerId: customer.id,
            deliveryBoyId: customer.assignedDeliveryBoyId!,
            actualDeliveredByBoyId: boy.id,
            milkPouchId: item.milkPouchId,
            pouchNameSnapshot: item.pouchName,
            volumeMlSnapshot: item.volumeMl,
            quantity: item.quantity,
            unitPriceMinor: item.priceMinor,
            totalAmountMinor: item.lineAmountMinor,
            status: DeliveryStatus.DELIVERED,
            deliveredAt: now,
          },
        });
        records.push(rec);
      }

      let codCollectionId: string | null = null;
      if (dto.codCollectedMinor && dto.codCollectedMinor > 0) {
        const col = await tx.codCashCollection.create({
          data: {
            deliveryBoyId: boy.id,
            customerId: customer.id,
            sourceType: CodSourceType.MILK_BILL,
            collectionDate: dbDate,
            amountMinor: dto.codCollectedMinor,
            notes: dto.notes?.trim() || 'Collected at doorstep delivery',
          },
        });
        codCollectionId = col.id;

        const nextBalance = customer.balanceMinor - dto.codCollectedMinor;
        await tx.customerProfile.update({
          where: { id: customer.id },
          data: { balanceMinor: nextBalance },
        });
        await tx.ledgerEntry.create({
          data: {
            customerId: customer.id,
            entryType: LedgerEntryType.MANUAL_ADJUSTMENT_CREDIT,
            direction: LedgerDirection.CREDIT,
            amountMinor: dto.codCollectedMinor,
            balanceAfterMinor: nextBalance,
            description: `COD milk cash collected on ${targetDate}`,
            createdByUserId: user.userId,
          },
        });
      }

      if (this.audit) {
        await this.audit.log(
          {
            actorUserId: user.userId,
            actorRole: user.role,
            action: 'DELIVERY_MARKED_DELIVERED',
            entityType: 'CustomerProfile',
            entityId: customer.id,
            after: {
              date: targetDate,
              actualDeliveredByBoyId: boy.id,
              totalPouches: resolved.totalPouches,
              codCollectedMinor: dto.codCollectedMinor ?? 0,
            },
            ipAddress: getTrustedClientIp(req),
            userAgent: req.header('user-agent') ?? null,
            requestId: req.requestId,
          },
          tx,
        );
      }

      return { recordsCount: records.length, codCollectionId };
    });

    return {
      ok: true,
      customerId: customer.id,
      date: targetDate,
      deliveryStatus: DeliveryStatus.DELIVERED,
      deliveredAt: now,
      totalPouches: resolved.totalPouches,
      codCollectionId: saved.codCollectionId,
    };
  }

  async submitLeakageClaim(
    file: Express.Multer.File | undefined,
    dto: {
      date?: string;
      wastedPouches: number;
      capturedAt?: string;
      captureLatitude?: number;
      captureLongitude?: number;
      notes?: string;
    },
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const boy = await this.requireDeliveryBoy(user);
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException({
        code: 'UPLOAD_REQUIRED',
        message: 'Please take a live camera photo of the leaked milk pouches.',
        userMessage: 'Please take a live camera photo of the leaked milk pouches.',
      });
    }
    if (!this.storage) {
      throw new BadRequestException({
        code: 'SERVICE_UNAVAILABLE',
        message: getPlainErrorMessage('SERVICE_UNAVAILABLE'),
        userMessage: getPlainErrorMessage('SERVICE_UNAVAILABLE'),
      });
    }

    const targetDate = dto.date ?? getTodayIst();
    const dbDate = istDateToDbDate(targetDate);

    const allocation = await this.prisma.vendorBoyAllocation.findFirst({
      where: { deliveryBoyId: boy.id, supplyDate: dbDate },
      include: {
        leakageClaims: {
          where: {
            status: {
              in: [LeakageClaimStatus.PENDING_REVIEW, LeakageClaimStatus.APPROVED],
            },
          },
          select: { wastedPouches: true },
        },
      },
    });
    if (!allocation) {
      throw new BadRequestException({
        code: 'NOT_FOUND',
        message: 'No vendor milk dispatch found for you on this date yet.',
        userMessage: 'No vendor milk dispatch found for you on this date yet.',
      });
    }

    const existingWasted = allocation.leakageClaims.reduce(
      (s, c) => s + c.wastedPouches,
      0,
    );
    if (existingWasted + dto.wastedPouches > allocation.allocatedPouches) {
      throw new BadRequestException({
        code: 'LEAKAGE_EXCEEDS_ALLOCATION',
        message: getPlainErrorMessage('LEAKAGE_EXCEEDS_ALLOCATION'),
        userMessage: getPlainErrorMessage('LEAKAGE_EXCEEDS_ALLOCATION'),
      });
    }

    const stored = await this.storage.saveValidatedReceipt(file);
    const capturedAt = dto.capturedAt ? new Date(dto.capturedAt) : new Date();
    const validCapturedAt = Number.isNaN(capturedAt.getTime())
      ? new Date()
      : capturedAt;

    const claim = await this.prisma.runInTransaction(async (tx) => {
      const created = await tx.leakageClaim.create({
        data: {
          allocationId: allocation.id,
          deliveryBoyId: boy.id,
          supplyDate: dbDate,
          wastedPouches: dto.wastedPouches,
          photoStorageKey: stored.fileKey,
          photoMimeType: stored.mimeType,
          photoSizeBytes: file.size || file.buffer.length,
          capturedAt: validCapturedAt,
          captureLatitude: dto.captureLatitude ?? null,
          captureLongitude: dto.captureLongitude ?? null,
          notes: dto.notes?.trim() || null,
          status: LeakageClaimStatus.PENDING_REVIEW,
        },
      });

      if (this.audit) {
        await this.audit.log(
          {
            actorUserId: user.userId,
            actorRole: user.role,
            action: 'LEAKAGE_CLAIM_SUBMITTED',
            entityType: 'LeakageClaim',
            entityId: created.id,
            after: {
              supplyDate: targetDate,
              wastedPouches: dto.wastedPouches,
              allocationId: allocation.id,
            },
            ipAddress: getTrustedClientIp(req),
            userAgent: req.header('user-agent') ?? null,
            requestId: req.requestId,
          },
          tx,
        );
      }

      return created;
    });

    return {
      id: claim.id,
      allocationId: claim.allocationId,
      supplyDate: dbDateToIstString(claim.supplyDate),
      wastedPouches: claim.wastedPouches,
      status: claim.status,
      capturedAt: claim.capturedAt,
      photoUrl: `/api/v1/vendor/leakage/${claim.id}/photo`,
    };
  }
}
