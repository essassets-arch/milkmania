import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AddonOrderStatus,
  CodSourceType,
  CustomerApprovalStatus,
  DeliveryStatus,
  LeakageClaimStatus,
  LedgerDirection,
  LedgerEntryType,
} from '@prisma/client';
import {
  ORDER_STATUS_LABELS,
  dbDateToIstString,
  formatInrFromMinor,
  getPlainErrorMessage,
  getTodayIst,
  istDateToDbDate,
  PAYMENT_METHOD_LABELS,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';
import { EffectiveMilkResolver } from '../calendar/effective-milk.resolver';
import { ZonesService } from '../zones/zones.service';

export interface PouchTotalSummary {
  milkPouchId: string;
  name: string;
  volumeMl: number;
  totalQuantity: number;
  totalVolumeMl: number;
}

export interface PartnerOtherOrderItemDto {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  zoneName: string | null;
  pincode: string | null;
  deliveryAddress: string;
  deliveryNote: string | null;
  latitude: number | null;
  longitude: number | null;
  status: AddonOrderStatus;
  statusLabel: string;
  paymentMethod: string;
  paymentMethodLabel: string;
  totalAmountMinor: number;
  totalAmountFormatted: string;
  codPayableMinor: number;
  codPayableFormatted: string;
  items: Array<{
    productName: string;
    unitLabel: string;
    quantity: number;
    lineTotalMinor: number;
  }>;
  itemsSummary: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PartnerOtherOrdersResponseDto {
  summary: {
    total: number;
    activeCount: number;
    placedCount: number;
    confirmedCount: number;
    outForDeliveryCount: number;
    deliveredCount: number;
    cancelledCount: number;
    activeCodMinor: number;
    activeCodFormatted: string;
  };
  items: PartnerOtherOrderItemDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

@Injectable()
export class DeliveriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly resolver: EffectiveMilkResolver,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly storage?: ReceiptStorageService,
    @Optional() private readonly zonesService?: ZonesService,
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

    const substitutedOutFull = activeSubstitutions.some(
      (s) => s.absentDeliveryBoyId === deliveryBoy.id && !s.zoneId,
    );
    const substitutedOutZoneIds = new Set(
      activeSubstitutions
        .filter((s) => s.absentDeliveryBoyId === deliveryBoy.id && Boolean(s.zoneId))
        .map((s) => s.zoneId!),
    );
    const substitutedOut = substitutedOutFull;
    const coveredSubs = activeSubstitutions.filter(
      (s) => s.substituteDeliveryBoyId === deliveryBoy.id,
    );
    const coveredBoyIds = coveredSubs.map((s) => s.absentDeliveryBoyId);

    const coveredNameMap = new Map(
      coveredSubs.map((s) => [s.absentDeliveryBoyId, s.absentDeliveryBoy.user.fullName]),
    );

    const effectiveOwnerBoyIds: string[] = [];
    if (!substitutedOutFull) {
      effectiveOwnerBoyIds.push(deliveryBoy.id);
    }
    for (const cid of coveredBoyIds) {
      if (!effectiveOwnerBoyIds.includes(cid)) {
        effectiveOwnerBoyIds.push(cid);
      }
    }

    const ownerFilter =
      effectiveOwnerBoyIds.length === 1
        ? effectiveOwnerBoyIds[0]
        : { in: effectiveOwnerBoyIds };

    const [rawAssignedCustomers, assignedZonesRaw] =
      effectiveOwnerBoyIds.length === 0
        ? [[], []]
        : await Promise.all([
            this.prisma.customerProfile.findMany({
              where: {
                OR: [
                  { assignedDeliveryBoyId: ownerFilter },
                  {
                    assignedDeliveryBoyId: null,
                    zone: {
                      isActive: true,
                      deletedAt: null,
                      assignedDeliveryBoyId: ownerFilter,
                    },
                  },
                ],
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
                zoneId: true,
                assignedDeliveryBoyId: true,
                societyGroupId: true,
                routeSequenceOrder: true,
                addressLine: true,
                landmark: true,
                pincode: true,
                latitude: true,
                longitude: true,
                approvalStatus: true,
                deletedAt: true,
                user: {
                  select: {
                    fullName: true,
                  },
                },
                zone: {
                  select: {
                    id: true,
                    name: true,
                    color: true,
                    assignedDeliveryBoyId: true,
                    isActive: true,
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
            }),
            typeof this.prisma.deliveryZone?.findMany === 'function'
              ? this.prisma.deliveryZone.findMany({
                  where: {
                    assignedDeliveryBoyId: ownerFilter,
                    isActive: true,
                    deletedAt: null,
                  },
                  orderBy: [{ priority: 'desc' }, { name: 'asc' }],
                  select: {
                    id: true,
                    name: true,
                    color: true,
                    assignedDeliveryBoyId: true,
                    pincodes: {
                      where: { isActive: true },
                      orderBy: { pincode: 'asc' },
                      select: {
                        pincode: true,
                        areaName: true,
                        city: true,
                      },
                    },
                    _count: {
                      select: {
                        customers: {
                          where: {
                            deletedAt: null,
                            approvalStatus: CustomerApprovalStatus.APPROVED,
                            user: { isActive: true, deletedAt: null },
                          },
                        },
                      },
                    },
                  },
                })
              : Promise.resolve([]),
          ]);

    const assignedCustomers =
      activeSubstitutions.length === 0
        ? rawAssignedCustomers
        : rawAssignedCustomers.filter((c) => {
            const ownerId =
              c.assignedDeliveryBoyId ??
              c.zone?.assignedDeliveryBoyId ??
              deliveryBoy.id;
            const custZoneId = c.zoneId ?? c.zone?.id ?? null;
            if (ownerId === deliveryBoy.id) {
              if (substitutedOutFull) return false;
              if (custZoneId && substitutedOutZoneIds.has(custZoneId)) return false;
              return true;
            }
            return coveredSubs.some(
              (s) =>
                s.absentDeliveryBoyId === ownerId &&
                (!s.zoneId || s.zoneId === custZoneId),
            );
          });

    const assignedZones = assignedZonesRaw
      .filter((z) => {
        if (activeSubstitutions.length === 0) return true;
        if (z.assignedDeliveryBoyId === deliveryBoy.id) {
          return !substitutedOutFull && !substitutedOutZoneIds.has(z.id);
        }
        return coveredSubs.some(
          (s) =>
            s.absentDeliveryBoyId === z.assignedDeliveryBoyId &&
            (!s.zoneId || s.zoneId === z.id),
        );
      })
      .map((z) => ({
        id: z.id,
        name: z.name,
        color: z.color,
        isCoverZone:
          z.assignedDeliveryBoyId !== null &&
          z.assignedDeliveryBoyId !== deliveryBoy.id,
        pincodes: z.pincodes,
        customerCount: z._count.customers,
      }));

    const assignedCustomerIds = assignedCustomers.map((c) => c.id);

    const [
      resolvedByCustomer,
      existingRecords,
      societyGroups,
      allocation,
      dayLeakageClaims,
      activeExtraOrders,
    ] = await Promise.all([
        this.resolver.resolveForCustomersOnDate(
          targetDate,
          assignedCustomers.map((c) => ({
            id: c.id,
            approvalStatus: c.approvalStatus,
            deletedAt: c.deletedAt,
          })),
        ),
        typeof this.prisma.dailyDeliveryRecord?.findMany === 'function' &&
        assignedCustomerIds.length > 0
          ? this.prisma.dailyDeliveryRecord.findMany({
              where: {
                deliveryDate: dbDate,
                customerId: { in: assignedCustomerIds },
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
        typeof this.prisma.leakageClaim?.findMany === 'function'
          ? this.prisma.leakageClaim.findMany({
              where: { deliveryBoyId: deliveryBoy.id, supplyDate: dbDate },
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                allocationId: true,
                wastedPouches: true,
                status: true,
                capturedAt: true,
                notes: true,
                reviewNote: true,
              },
            })
          : Promise.resolve([]),
        typeof this.prisma.addonOrder?.findMany === 'function' &&
        assignedCustomerIds.length > 0
          ? this.prisma.addonOrder.findMany({
              where: {
                customerId: { in: assignedCustomerIds },
                status: {
                  in: [
                    AddonOrderStatus.PLACED,
                    AddonOrderStatus.CONFIRMED,
                    AddonOrderStatus.OUT_FOR_DELIVERY,
                  ],
                },
              },
              orderBy: { createdAt: 'desc' },
              take: 50,
              select: {
                id: true,
                orderNumber: true,
                customerId: true,
                status: true,
                paymentMethod: true,
                totalAmountMinor: true,
                deliveryAddress: true,
                createdAt: true,
                customer: {
                  select: {
                    user: { select: { fullName: true } },
                  },
                },
                items: {
                  select: {
                    productNameSnapshot: true,
                    quantity: true,
                    unitLabelSnapshot: true,
                  },
                },
              },
            })
          : Promise.resolve([]),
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
      addressLine: string;
      landmark: string | null;
      pincode: string | null;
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
      baselinePouches: number;
      baselineLitresMl: number;
      deltaPouches: number;
      deltaLitresMl: number;
    }> = [];

    const unscheduledCustomers: Array<{
      customerId: string;
      fullName: string;
      addressLine: string;
      landmark: string | null;
      pincode: string | null;
      latitude: number | null;
      longitude: number | null;
      zone: { id: string; name: string; color: string } | null;
      reason: 'ON_LEAVE' | 'ZERO_OVERRIDE' | 'NO_MILK_PLAN';
      reasonLabel: string;
    }> = [];

    const pouchMap = new Map<string, PouchTotalSummary>();
    let skippedOnLeaveCount = 0;

    for (const customer of assignedCustomers) {
      const resolved = resolvedByCustomer.get(customer.id);
      const projectedZone =
        customer.zone && customer.zone.deletedAt === null
          ? {
              id: customer.zone.id,
              name: customer.zone.name,
              color: customer.zone.color,
            }
          : null;

      if (!resolved) {
        unscheduledCustomers.push({
          customerId: customer.id,
          fullName: customer.user.fullName,
          addressLine: customer.addressLine,
          landmark: customer.landmark,
          pincode: customer.pincode ?? null,
          latitude: customer.latitude,
          longitude: customer.longitude,
          zone: projectedZone,
          reason: 'NO_MILK_PLAN',
          reasonLabel: 'No daily milk plan set yet',
        });
        continue;
      }

      if (resolved.onLeave) {
        skippedOnLeaveCount += 1;
        unscheduledCustomers.push({
          customerId: customer.id,
          fullName: customer.user.fullName,
          addressLine: customer.addressLine,
          landmark: customer.landmark,
          pincode: customer.pincode ?? null,
          latitude: customer.latitude,
          longitude: customer.longitude,
          zone: projectedZone,
          reason: 'ON_LEAVE',
          reasonLabel: 'On vacation leave today',
        });
        continue;
      }

      if (!resolved.isDeliverable || resolved.totalLitresMl <= 0) {
        const isZeroOverride = resolved.source === 'OVERRIDE';
        unscheduledCustomers.push({
          customerId: customer.id,
          fullName: customer.user.fullName,
          addressLine: customer.addressLine,
          landmark: customer.landmark,
          pincode: customer.pincode ?? null,
          latitude: customer.latitude,
          longitude: customer.longitude,
          zone: projectedZone,
          reason: isZeroOverride ? 'ZERO_OVERRIDE' : 'NO_MILK_PLAN',
          reasonLabel: isZeroOverride
            ? 'Skipped for this date'
            : 'No daily milk plan set yet',
        });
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
      const effectiveOwnerId =
        customer.assignedDeliveryBoyId ?? customer.zone?.assignedDeliveryBoyId ?? null;
      const isSub = effectiveOwnerId !== null && effectiveOwnerId !== deliveryBoy.id;

      activeCustomers.push({
        customerId: customer.id,
        userId: customer.userId,
        fullName: customer.user.fullName,
        addressLine: customer.addressLine,
        landmark: customer.landmark,
        pincode: customer.pincode ?? null,
        latitude: customer.latitude,
        longitude: customer.longitude,
        zone: projectedZone,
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
          ? (coveredNameMap.get(effectiveOwnerId!) ?? null)
          : null,
        deliveryStatus: recStatus?.status ?? DeliveryStatus.SCHEDULED,
        deliveredAt: recStatus?.deliveredAt ?? null,
        source: resolved.source,
        items: resolved.items,
        totalPouches: resolved.totalPouches,
        totalLitresMl: resolved.totalLitresMl,
        baselinePouches: resolved.baselinePouches ?? 0,
        baselineLitresMl: resolved.baselineLitresMl ?? 0,
        deltaPouches: resolved.deltaPouches ?? 0,
        deltaLitresMl: resolved.deltaLitresMl ?? 0,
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

    const extraOrders = activeExtraOrders.map((ord) => ({
      id: ord.id,
      orderNumber: ord.orderNumber,
      customerId: ord.customerId,
      customerName: ord.customer.user.fullName,
      deliveryAddress: ord.deliveryAddress,
      status: ord.status,
      statusLabel:
        ORDER_STATUS_LABELS[
          ord.status as keyof typeof ORDER_STATUS_LABELS
        ] ?? ord.status,
      paymentMethodLabel:
        PAYMENT_METHOD_LABELS[
          ord.paymentMethod as keyof typeof PAYMENT_METHOD_LABELS
        ] ?? ord.paymentMethod,
      totalAmountMinor: ord.totalAmountMinor,
      totalAmountFormatted: formatInrFromMinor(ord.totalAmountMinor),
      itemsSummary: ord.items
        .map((it) => `${it.quantity} × ${it.productNameSnapshot}`)
        .join(', '),
      createdAt: ord.createdAt,
    }));

    return {
      date: targetDate,
      deliveryBoyId: deliveryBoy.id,
      substitutedOut,
      coveringBoyCount: coveredBoyIds.length,
      assignedZones,
      assignedCustomersCount: assignedCustomers.length,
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
      leakageClaims: dayLeakageClaims,
      deliveries: activeCustomers,
      customers: activeCustomers,
      unscheduledCustomers,
      extraOrders,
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
            OR: [
              { assignedDeliveryBoyId: boy.id },
              {
                assignedDeliveryBoyId: null,
                zone: {
                  isActive: true,
                  deletedAt: null,
                  assignedDeliveryBoyId: boy.id,
                },
              },
            ],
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
      deliveryLatitude?: number;
      deliveryLongitude?: number;
      notes?: string;
    },
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const boy = await this.requireDeliveryBoy(user);
    const targetDate = dto.date ?? getTodayIst();
    const dbDate = istDateToDbDate(targetDate);

    // Confirm this boy is authorized to deliver to this customer today (own customer, zone-owned, OR covering substitute)
    const customer = await this.prisma.customerProfile.findFirst({
      where: {
        id: dto.customerId,
        approvalStatus: CustomerApprovalStatus.APPROVED,
        deletedAt: null,
      },
      select: {
        id: true,
        zoneId: true,
        assignedDeliveryBoyId: true,
        approvalStatus: true,
        deletedAt: true,
        balanceMinor: true,
        latitude: true,
        longitude: true,
        zone: {
          select: {
            isActive: true,
            deletedAt: true,
            assignedDeliveryBoyId: true,
          },
        },
      },
    });
    const effectiveOwnerBoyId =
      customer?.assignedDeliveryBoyId ??
      (customer?.zone && customer.zone.isActive && customer.zone.deletedAt === null
        ? customer.zone.assignedDeliveryBoyId
        : null);

    if (!customer || !effectiveOwnerBoyId) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    if (effectiveOwnerBoyId !== boy.id) {
      const sub = await this.prisma.deliveryBoyLeaveSubstitution.findFirst({
        where: {
          absentDeliveryBoyId: effectiveOwnerBoyId,
          substituteDeliveryBoyId: boy.id,
          isActive: true,
          startDate: { lte: dbDate },
          endDate: { gte: dbDate },
          OR: [
            { zoneId: null },
            ...(customer.zoneId ? [{ zoneId: customer.zoneId }] : []),
          ],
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
            deliveryBoyId: effectiveOwnerBoyId,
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
        const [lockedCust] = await tx.$queryRaw<
          Array<{ id: string; balance_minor: number }>
        >`SELECT id, balance_minor FROM customer_profiles WHERE id = ${customer.id} AND deleted_at IS NULL FOR UPDATE`;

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

        // Convention: balanceMinor < 0 = due, > 0 = advance credit, so credits ADD (+)
        const baseBalance = lockedCust ? lockedCust.balance_minor : customer.balanceMinor;
        const nextBalance = baseBalance + dto.codCollectedMinor;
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

    let distanceMeters: number | null = null;
    if (
      typeof dto.deliveryLatitude === 'number' &&
      typeof dto.deliveryLongitude === 'number' &&
      typeof customer.latitude === 'number' &&
      typeof customer.longitude === 'number'
    ) {
      const toRad = (deg: number) => (deg * Math.PI) / 180;
      const dLat = toRad(dto.deliveryLatitude - customer.latitude);
      const dLng = toRad(dto.deliveryLongitude - customer.longitude);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(customer.latitude)) *
          Math.cos(toRad(dto.deliveryLatitude)) *
          Math.sin(dLng / 2) ** 2;
      distanceMeters = Math.round(6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
    }

    return {
      ok: true,
      customerId: customer.id,
      date: targetDate,
      deliveryStatus: DeliveryStatus.DELIVERED,
      deliveredAt: now,
      totalPouches: resolved.totalPouches,
      codCollectionId: saved.codCollectionId,
      distanceMeters,
      tooFarWarning: distanceMeters !== null && distanceMeters > 200,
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

    if (allocation) {
      const existingWasted = allocation.leakageClaims.reduce(
        (s, c) => s + c.wastedPouches,
        0,
      );
      if (
        allocation.allocatedPouches > 0 &&
        existingWasted + dto.wastedPouches > allocation.allocatedPouches
      ) {
        throw new BadRequestException({
          code: 'LEAKAGE_EXCEEDS_ALLOCATION',
          message: getPlainErrorMessage('LEAKAGE_EXCEEDS_ALLOCATION'),
          userMessage: getPlainErrorMessage('LEAKAGE_EXCEEDS_ALLOCATION'),
        });
      }
    } else {
      const existingDayClaims = await this.prisma.leakageClaim.findMany({
        where: {
          deliveryBoyId: boy.id,
          supplyDate: dbDate,
          status: {
            in: [LeakageClaimStatus.PENDING_REVIEW, LeakageClaimStatus.APPROVED],
          },
        },
        select: { wastedPouches: true },
      });
      const existingDayWasted = existingDayClaims.reduce(
        (s, c) => s + c.wastedPouches,
        0,
      );
      if (existingDayWasted + dto.wastedPouches > 200) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Leaked pouches count looks too high for a single day. Please double-check the number.',
          userMessage: 'Leaked pouches count looks too high for a single day. Please double-check the number.',
        });
      }
    }

    const stored = await this.storage.saveValidatedReceipt(file);
    const capturedAt = dto.capturedAt ? new Date(dto.capturedAt) : new Date();
    const validCapturedAt = Number.isNaN(capturedAt.getTime())
      ? new Date()
      : capturedAt;

    const claim = await this.prisma.runInTransaction(async (tx) => {
      const created = await tx.leakageClaim.create({
        data: {
          allocationId: allocation?.id ?? null,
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
              allocationId: allocation?.id ?? null,
              standaloneWithoutDispatch: !allocation,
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

  /**
   * Nearest-neighbor proximity route sequencing for a delivery partner's active stops.
   */
  async optimizeSequenceByProximity(user: AuthenticatedUser) {
    const boy = await this.requireDeliveryBoy(user);
    const customers = await this.prisma.customerProfile.findMany({
      where: {
        assignedDeliveryBoyId: boy.id,
        approvalStatus: CustomerApprovalStatus.APPROVED,
        deletedAt: null,
        user: { isActive: true, deletedAt: null },
      },
      orderBy: [{ routeSequenceOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, latitude: true, longitude: true },
    });

    const withCoords = customers.filter(
      (c) => typeof c.latitude === 'number' && typeof c.longitude === 'number',
    );
    const withoutCoords = customers.filter(
      (c) => typeof c.latitude !== 'number' || typeof c.longitude !== 'number',
    );

    const haversine = (aLat: number, aLng: number, bLat: number, bLng: number) => {
      const toRad = (deg: number) => (deg * Math.PI) / 180;
      const dLat = toRad(bLat - aLat);
      const dLng = toRad(bLng - aLng);
      const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
      return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
    };

    const ordered: Array<{ id: string }> = [];
    const remaining = [...withCoords];
    let current = remaining.shift();
    if (current) {
      ordered.push(current);
      while (remaining.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < remaining.length; i++) {
          const cand = remaining[i]!;
          const d = haversine(
            current.latitude!,
            current.longitude!,
            cand.latitude!,
            cand.longitude!,
          );
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        current = remaining.splice(bestIdx, 1)[0]!;
        ordered.push(current);
      }
    }
    for (const c of withoutCoords) {
      ordered.push(c);
    }

    await this.prisma.runInTransaction(async (tx) => {
      for (let i = 0; i < ordered.length; i++) {
        await tx.customerProfile.update({
          where: { id: ordered[i]!.id },
          data: { routeSequenceOrder: i + 1 },
        });
      }
    });

    return {
      ok: true,
      reorderedCount: ordered.length,
      withCoordinatesCount: withCoords.length,
    };
  }

  /**
   * Weighted auto-assignment scoring (zone match, current load, COD cash headroom).
   */
  async autoAssignRiderForCustomer(
    customerId: string,
    apply: boolean,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const customer = await this.prisma.customerProfile.findFirst({
      where: { id: customerId, deletedAt: null },
      select: {
        id: true,
        zoneId: true,
        assignedDeliveryBoyId: true,
        pincode: true,
        latitude: true,
        longitude: true,
      },
    });
    if (!customer) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    // Attempt to resolve missing delivery area from GPS coordinates first, then pincode
    let resolvedZoneId = customer.zoneId;
    let resolvedZoneName: string | null = null;
    let preferredZoneBoyId: string | null = null;

    if (!resolvedZoneId && this.zonesService) {
      if (
        typeof customer.latitude === 'number' &&
        typeof customer.longitude === 'number'
      ) {
        const coordMatch = await this.zonesService.findZoneForCoordinates(
          customer.latitude,
          customer.longitude,
        );
        if (coordMatch) {
          resolvedZoneId = coordMatch.zoneId;
          resolvedZoneName = coordMatch.zoneName;
          preferredZoneBoyId = coordMatch.assignedDeliveryBoyId;
        }
      }
      if (!resolvedZoneId && customer.pincode) {
        const pinMatch = await this.zonesService.findZoneForPincode(customer.pincode);
        if (pinMatch) {
          resolvedZoneId = pinMatch.zoneId;
          resolvedZoneName = pinMatch.zoneName;
          preferredZoneBoyId = pinMatch.assignedDeliveryBoyId;
        }
      }
    }

    const [boys, colSums, handSums] = await Promise.all([
      this.prisma.deliveryBoyProfile.findMany({
        where: { deletedAt: null, isActive: true, accountStatus: 'ACTIVE' },
        include: {
          user: { select: { fullName: true, phone: true } },
          assignedZones: {
            where: { deletedAt: null, isActive: true },
            orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
            select: { id: true, name: true },
          },
          _count: {
            select: {
              assignedCustomers: { where: { deletedAt: null, user: { isActive: true } } },
            },
          },
        },
      }),
      this.prisma.codCashCollection.groupBy({
        by: ['deliveryBoyId'],
        _sum: { amountMinor: true },
      }),
      this.prisma.codCashHandover.groupBy({
        by: ['deliveryBoyId'],
        _sum: { amountMinor: true },
      }),
    ]);

    const colMap = new Map(colSums.map((r) => [r.deliveryBoyId, r._sum.amountMinor ?? 0]));
    const handMap = new Map(handSums.map((r) => [r.deliveryBoyId, r._sum.amountMinor ?? 0]));

    const candidates = boys
      .map((boy) => {
        const zoneMatch = resolvedZoneId
          ? boy.assignedZones.some((z) => z.id === resolvedZoneId) ||
            boy.id === preferredZoneBoyId
          : false;
        const activeLoad = boy._count.assignedCustomers;
        const cashInHandMinor = (colMap.get(boy.id) ?? 0) - (handMap.get(boy.id) ?? 0);
        const withinCashLimit = cashInHandMinor <= boy.cashLimitMinor;

        const zoneScore = zoneMatch ? 50 : 0;
        const loadScore = Math.max(0, 30 - Math.min(30, activeLoad));
        const cashScore = withinCashLimit ? 20 : -30;
        const totalScore = zoneScore + loadScore + cashScore;

        return {
          deliveryBoyId: boy.id,
          fullName: boy.user.fullName,
          phone: boy.user.phone,
          zoneMatch,
          primaryZoneId: boy.assignedZones[0]?.id ?? null,
          primaryZoneName: boy.assignedZones[0]?.name ?? null,
          activeLoad,
          cashInHandMinor,
          cashLimitMinor: boy.cashLimitMinor,
          withinCashLimit,
          score: totalScore,
        };
      })
      .sort((a, b) => b.score - a.score);

    const recommended = candidates[0] ?? null;

    if (!resolvedZoneId && recommended?.primaryZoneId) {
      resolvedZoneId = recommended.primaryZoneId;
      resolvedZoneName = recommended.primaryZoneName;
    }

    if (apply && recommended) {
      await this.prisma.runInTransaction(async (tx) => {
        await tx.customerProfile.update({
          where: { id: customer.id },
          data: {
            assignedDeliveryBoyId: recommended.deliveryBoyId,
            ...(resolvedZoneId && !customer.zoneId ? { zoneId: resolvedZoneId } : {}),
          },
        });
        if (this.audit) {
          await this.audit.log(
            {
              actorUserId: actor.userId,
              actorRole: actor.role,
              action: 'DELIVERY_PARTNER_AUTO_ASSIGNED',
              entityType: 'CustomerProfile',
              entityId: customer.id,
              before: {
                zoneId: customer.zoneId,
                assignedDeliveryBoyId: customer.assignedDeliveryBoyId,
              },
              after: {
                zoneId: resolvedZoneId,
                assignedDeliveryBoyId: recommended.deliveryBoyId,
                score: recommended.score,
              },
              ipAddress: getTrustedClientIp(req),
              userAgent: req.header('user-agent') ?? null,
              requestId: req.requestId,
            },
            tx,
          );
        }
      });
    }

    return {
      customerId: customer.id,
      applied: Boolean(apply && recommended),
      zoneId: resolvedZoneId,
      zoneName: resolvedZoneName,
      assignedDeliveryBoyId: recommended?.deliveryBoyId ?? null,
      assignedDeliveryBoyName: recommended?.fullName ?? null,
      recommended,
      candidates,
    };
  }

  private async getPartnerRouteCustomerIds(deliveryBoyId: string): Promise<string[]> {
    const todayDbDate = istDateToDbDate(getTodayIst());
    const ownerIds = new Set<string>([deliveryBoyId]);

    if (typeof this.prisma.deliveryBoyLeaveSubstitution?.findMany === 'function') {
      const covering = await this.prisma.deliveryBoyLeaveSubstitution.findMany({
        where: {
          substituteDeliveryBoyId: deliveryBoyId,
          startDate: { lte: todayDbDate },
          endDate: { gte: todayDbDate },
        },
        select: { absentDeliveryBoyId: true },
      });
      for (const row of covering) {
        ownerIds.add(row.absentDeliveryBoyId);
      }
    }

    const ownerFilter = { in: Array.from(ownerIds) };
    const customers = await this.prisma.customerProfile.findMany({
      where: {
        OR: [
          { assignedDeliveryBoyId: ownerFilter },
          {
            assignedDeliveryBoyId: null,
            zone: {
              isActive: true,
              deletedAt: null,
              assignedDeliveryBoyId: ownerFilter,
            },
          },
        ],
        approvalStatus: CustomerApprovalStatus.APPROVED,
        deletedAt: null,
        user: { isActive: true, deletedAt: null },
      },
      select: { id: true },
    });
    return customers.map((c) => c.id);
  }

  async listOtherOrdersForPartner(
    user: AuthenticatedUser,
    query: {
      status?:
        | 'ALL'
        | 'ACTIVE'
        | 'PLACED'
        | 'CONFIRMED'
        | 'OUT_FOR_DELIVERY'
        | 'DELIVERED'
        | 'CANCELLED';
      search?: string;
      page?: number;
      limit?: number;
    } = {},
  ): Promise<PartnerOtherOrdersResponseDto> {
    const deliveryBoy = await this.requireDeliveryBoy(user);
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const customerIds = await this.getPartnerRouteCustomerIds(deliveryBoy.id);

    const emptySummary = {
      total: 0,
      activeCount: 0,
      placedCount: 0,
      confirmedCount: 0,
      outForDeliveryCount: 0,
      deliveredCount: 0,
      cancelledCount: 0,
      activeCodMinor: 0,
      activeCodFormatted: formatInrFromMinor(0),
    };

    if (customerIds.length === 0) {
      return {
        summary: emptySummary,
        items: [],
        meta: { page, limit, total: 0, totalPages: 0 },
      };
    }

    const activeStatuses: AddonOrderStatus[] = [
      AddonOrderStatus.PLACED,
      AddonOrderStatus.CONFIRMED,
      AddonOrderStatus.OUT_FOR_DELIVERY,
    ];

    const statusFilter = query.status ?? 'ALL';
    const search = (query.search ?? '').trim();

    const baseWhere = { customerId: { in: customerIds } };
    const where: Record<string, unknown> = { ...baseWhere };

    if (statusFilter === 'ACTIVE') {
      where.status = { in: activeStatuses };
    } else if (statusFilter !== 'ALL') {
      where.status = statusFilter as AddonOrderStatus;
    }

    if (search.length > 0) {
      where.OR = [
        { orderNumber: { contains: search, mode: 'insensitive' } },
        { deliveryAddress: { contains: search, mode: 'insensitive' } },
        { customer: { user: { fullName: { contains: search, mode: 'insensitive' } } } },
        {
          items: {
            some: { productNameSnapshot: { contains: search, mode: 'insensitive' } },
          },
        },
      ];
    }

    const [allStatusRows, total, rows] = await Promise.all([
      this.prisma.addonOrder.findMany({
        where: baseWhere,
        select: { status: true, codPayableMinor: true },
      }),
      this.prisma.addonOrder.count({ where }),
      this.prisma.addonOrder.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          orderNumber: true,
          customerId: true,
          status: true,
          paymentMethod: true,
          totalAmountMinor: true,
          codPayableMinor: true,
          deliveryAddress: true,
          deliveryNote: true,
          createdAt: true,
          updatedAt: true,
          customer: {
            select: {
              pincode: true,
              latitude: true,
              longitude: true,
              user: { select: { fullName: true } },
              zone: { select: { name: true, deletedAt: true } },
            },
          },
          items: {
            select: {
              productNameSnapshot: true,
              unitLabelSnapshot: true,
              quantity: true,
              lineTotalMinor: true,
            },
          },
        },
      }),
    ]);

    const summary = { ...emptySummary, total: allStatusRows.length };
    for (const r of allStatusRows) {
      if (r.status === AddonOrderStatus.PLACED) summary.placedCount += 1;
      else if (r.status === AddonOrderStatus.CONFIRMED) summary.confirmedCount += 1;
      else if (r.status === AddonOrderStatus.OUT_FOR_DELIVERY)
        summary.outForDeliveryCount += 1;
      else if (r.status === AddonOrderStatus.DELIVERED) summary.deliveredCount += 1;
      else if (r.status === AddonOrderStatus.CANCELLED) summary.cancelledCount += 1;

      if (activeStatuses.includes(r.status)) {
        summary.activeCount += 1;
        summary.activeCodMinor += r.codPayableMinor ?? 0;
      }
    }
    summary.activeCodFormatted = formatInrFromMinor(summary.activeCodMinor);

    const items: PartnerOtherOrderItemDto[] = rows.map((ord) => ({
      id: ord.id,
      orderNumber: ord.orderNumber,
      customerId: ord.customerId,
      customerName: ord.customer.user.fullName,
      zoneName:
        ord.customer.zone && ord.customer.zone.deletedAt === null
          ? ord.customer.zone.name
          : null,
      pincode: ord.customer.pincode ?? null,
      deliveryAddress: ord.deliveryAddress,
      deliveryNote: ord.deliveryNote ?? null,
      latitude: ord.customer.latitude ?? null,
      longitude: ord.customer.longitude ?? null,
      status: ord.status,
      statusLabel:
        ORDER_STATUS_LABELS[ord.status as keyof typeof ORDER_STATUS_LABELS] ??
        ord.status,
      paymentMethod: ord.paymentMethod,
      paymentMethodLabel:
        PAYMENT_METHOD_LABELS[
          ord.paymentMethod as keyof typeof PAYMENT_METHOD_LABELS
        ] ?? ord.paymentMethod,
      totalAmountMinor: ord.totalAmountMinor,
      totalAmountFormatted: formatInrFromMinor(ord.totalAmountMinor),
      codPayableMinor: ord.codPayableMinor,
      codPayableFormatted: formatInrFromMinor(ord.codPayableMinor),
      items: ord.items.map((it) => ({
        productName: it.productNameSnapshot,
        unitLabel: it.unitLabelSnapshot,
        quantity: it.quantity,
        lineTotalMinor: it.lineTotalMinor,
      })),
      itemsSummary: ord.items
        .map((it) => `${it.quantity} × ${it.productNameSnapshot}`)
        .join(', '),
      createdAt: ord.createdAt,
      updatedAt: ord.updatedAt,
    }));

    return {
      summary,
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async updateOtherOrderStatusForPartner(
    orderId: string,
    nextStatus: 'OUT_FOR_DELIVERY' | 'DELIVERED',
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const deliveryBoy = await this.requireDeliveryBoy(user);
    const allowedCustomerIds = new Set(
      await this.getPartnerRouteCustomerIds(deliveryBoy.id),
    );

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{
          id: string;
          customer_id: string;
          order_number: string;
          status: AddonOrderStatus;
        }>
      >`
        SELECT id, customer_id, order_number, status
        FROM addon_orders
        WHERE id = ${orderId}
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

      if (!allowedCustomerIds.has(locked.customer_id)) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'This order is not assigned to your delivery route.',
          userMessage: 'This order is not assigned to your delivery route.',
        });
      }

      const targetStatus =
        nextStatus === 'OUT_FOR_DELIVERY'
          ? AddonOrderStatus.OUT_FOR_DELIVERY
          : AddonOrderStatus.DELIVERED;

      if (
        locked.status === AddonOrderStatus.DELIVERED ||
        locked.status === AddonOrderStatus.CANCELLED
      ) {
        throw new BadRequestException({
          code: 'INVALID_STATE_TRANSITION',
          message: 'This order is already closed and cannot be updated.',
          userMessage: 'This order is already closed and cannot be updated.',
        });
      }

      if (locked.status === targetStatus) {
        return {
          id: locked.id,
          orderNumber: locked.order_number,
          status: locked.status,
          statusLabel:
            ORDER_STATUS_LABELS[
              locked.status as keyof typeof ORDER_STATUS_LABELS
            ] ?? locked.status,
        };
      }

      const saved = await tx.addonOrder.update({
        where: { id: locked.id },
        data: { status: targetStatus },
        select: { id: true, orderNumber: true, status: true },
      });

      if (this.audit) {
        await this.audit.log(
          {
            actorUserId: user.userId,
            actorRole: user.role,
            action: 'ADDON_ORDER_STATUS_UPDATED',
            entityType: 'AddonOrder',
            entityId: saved.id,
            before: { status: locked.status },
            after: { status: saved.status, deliveryBoyId: deliveryBoy.id },
            ipAddress: getTrustedClientIp(req),
            userAgent: req.header('user-agent') ?? null,
            requestId: req.requestId,
          },
          tx,
        );
      }

      return {
        id: saved.id,
        orderNumber: saved.orderNumber,
        status: saved.status,
        statusLabel:
          ORDER_STATUS_LABELS[
            saved.status as keyof typeof ORDER_STATUS_LABELS
          ] ?? saved.status,
      };
    });

    return updated;
  }
}
