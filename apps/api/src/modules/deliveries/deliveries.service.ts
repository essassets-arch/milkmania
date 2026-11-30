import { Injectable, UnauthorizedException } from '@nestjs/common';
import { CustomerApprovalStatus } from '@prisma/client';
import { getPlainErrorMessage, getTodayIst } from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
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
  ) {}

  async getRouteForDate(user: AuthenticatedUser, dateYmd?: string) {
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

    const targetDate = dateYmd ?? getTodayIst();

    const assignedCustomers = await this.prisma.customerProfile.findMany({
      where: {
        assignedDeliveryBoyId: deliveryBoy.id,
        approvalStatus: CustomerApprovalStatus.APPROVED,
        deletedAt: null,
        user: { isActive: true, deletedAt: null },
      },
      orderBy: [{ user: { fullName: 'asc' } }, { id: 'asc' }],
      select: {
        id: true,
        userId: true,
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
      },
    });

    const resolvedByCustomer = await this.resolver.resolveForCustomersOnDate(
      targetDate,
      assignedCustomers.map((c) => ({
        id: c.id,
        approvalStatus: c.approvalStatus,
        deletedAt: c.deletedAt,
      })),
    );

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
        source: resolved.source,
        items: resolved.items,
        totalPouches: resolved.totalPouches,
        totalLitresMl: resolved.totalLitresMl,
      });
    }

    const totalsByPouch = Array.from(pouchMap.values()).sort((a, b) => {
      if (a.volumeMl !== b.volumeMl) return a.volumeMl - b.volumeMl;
      return a.name.localeCompare(b.name);
    });

    const totalPouches = totalsByPouch.reduce(
      (acc, p) => acc + p.totalQuantity,
      0,
    );
    const totalLitresMl = totalsByPouch.reduce(
      (acc, p) => acc + p.totalVolumeMl,
      0,
    );

    return {
      date: targetDate,
      deliveryBoyId: deliveryBoy.id,
      deliveries: activeCustomers,
      customers: activeCustomers,
      totalsByPouch,
      totalPouches,
      totalLitresMl,
      activeCustomerCount: activeCustomers.length,
      skippedOnLeaveCount,
    };
  }
}
