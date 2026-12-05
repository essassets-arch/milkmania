import { Injectable } from '@nestjs/common';
import {
  getIstDateTimeParts,
  getTomorrowIst,
  isBeforeCutoffForDeliveryDate,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';

export interface OperationalRuleDto {
  cutoffHourIst: number;
  cutoffMinuteIst: number;
  cutoffEnabled: boolean;
  businessName: string;
  gstNumber: string | null;
  fssaiNumber: string | null;
  maintenanceMode: boolean;
  defaultGstBps: number;
  defaultDeliveryFeeMinor: number;
  freeDeliveryThresholdMinor: number;
  globalCodCashLimitMinor: number;
  homeSectionsJson?: unknown;
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getOperationalRules(now: Date = new Date()) {
    const row = await this.prisma.operationalRule.findUnique({
      where: { id: 'default' },
    });
    const cutoffHourIst = row?.cutoffHourIst ?? 19;
    const cutoffMinuteIst = row?.cutoffMinuteIst ?? 0;
    const cutoffEnabled = row?.cutoffEnabled ?? true;

    const istNow = getIstDateTimeParts(now);
    const tomorrowIst = getTomorrowIst(now);
    const tomorrowEditable =
      !cutoffEnabled ||
      isBeforeCutoffForDeliveryDate(
        tomorrowIst,
        cutoffHourIst,
        cutoffMinuteIst,
        now,
      );

    return {
      cutoffHourIst,
      cutoffMinuteIst,
      cutoffEnabled,
      cutoffLabel: `${String(cutoffHourIst).padStart(2, '0')}:${String(cutoffMinuteIst).padStart(2, '0')} IST`,
      currentIstDate: istNow.dateYmd,
      currentIstTime: `${String(istNow.hour).padStart(2, '0')}:${String(istNow.minute).padStart(2, '0')}`,
      tomorrowDate: tomorrowIst,
      tomorrowLocked: !tomorrowEditable,
      businessName: row?.businessName ?? 'Organic HILLS™',
      gstNumber: row?.gstNumber ?? null,
      fssaiNumber: row?.fssaiNumber ?? null,
      maintenanceMode: row?.maintenanceMode ?? false,
      defaultGstBps: row?.defaultGstBps ?? 500,
      defaultDeliveryFeeMinor: row?.defaultDeliveryFeeMinor ?? 2500,
      freeDeliveryThresholdMinor: row?.freeDeliveryThresholdMinor ?? 50000,
      globalCodCashLimitMinor: row?.globalCodCashLimitMinor ?? 1500000,
      homeSectionsJson: row?.homeSectionsJson ?? [
        'DAILY_ESSENTIALS',
        'BEST_SELLERS',
        'OFFERS',
      ],
      updatedAt: row?.updatedAt ?? null,
    };
  }

  async updateOperationalRules(
    dto: Partial<OperationalRuleDto>,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const before = await this.prisma.operationalRule.findUnique({
      where: { id: 'default' },
    });
    const nextHour = dto.cutoffHourIst ?? before?.cutoffHourIst ?? 19;
    const nextMin = dto.cutoffMinuteIst ?? before?.cutoffMinuteIst ?? 0;
    const nextEnabled = dto.cutoffEnabled ?? before?.cutoffEnabled ?? true;
    const nextBusinessName =
      dto.businessName !== undefined
        ? dto.businessName.trim() || 'Organic HILLS™'
        : (before?.businessName ?? 'Organic HILLS™');
    const nextGst =
      dto.gstNumber !== undefined
        ? dto.gstNumber?.trim() || null
        : (before?.gstNumber ?? null);
    const nextFssai =
      dto.fssaiNumber !== undefined
        ? dto.fssaiNumber?.trim() || null
        : (before?.fssaiNumber ?? null);
    const nextMaintenance =
      dto.maintenanceMode ?? before?.maintenanceMode ?? false;
    const nextGstBps = dto.defaultGstBps ?? before?.defaultGstBps ?? 500;
    const nextDeliveryFee =
      dto.defaultDeliveryFeeMinor ?? before?.defaultDeliveryFeeMinor ?? 2500;
    const nextFreeThreshold =
      dto.freeDeliveryThresholdMinor ??
      before?.freeDeliveryThresholdMinor ??
      50000;
    const nextCodLimit =
      dto.globalCodCashLimitMinor ?? before?.globalCodCashLimitMinor ?? 1500000;
    const nextHomeSections =
      dto.homeSectionsJson !== undefined
        ? (dto.homeSectionsJson as object)
        : ((before?.homeSectionsJson as object | undefined) ?? [
            'DAILY_ESSENTIALS',
            'BEST_SELLERS',
            'OFFERS',
          ]);

    await this.prisma.runInTransaction(async (tx) => {
      await tx.operationalRule.upsert({
        where: { id: 'default' },
        update: {
          cutoffHourIst: nextHour,
          cutoffMinuteIst: nextMin,
          cutoffEnabled: nextEnabled,
          businessName: nextBusinessName,
          gstNumber: nextGst,
          fssaiNumber: nextFssai,
          maintenanceMode: nextMaintenance,
          defaultGstBps: nextGstBps,
          defaultDeliveryFeeMinor: nextDeliveryFee,
          freeDeliveryThresholdMinor: nextFreeThreshold,
          globalCodCashLimitMinor: nextCodLimit,
          homeSectionsJson: nextHomeSections,
        },
        create: {
          id: 'default',
          cutoffHourIst: nextHour,
          cutoffMinuteIst: nextMin,
          cutoffEnabled: nextEnabled,
          businessName: nextBusinessName,
          gstNumber: nextGst,
          fssaiNumber: nextFssai,
          maintenanceMode: nextMaintenance,
          defaultGstBps: nextGstBps,
          defaultDeliveryFeeMinor: nextDeliveryFee,
          freeDeliveryThresholdMinor: nextFreeThreshold,
          globalCodCashLimitMinor: nextCodLimit,
          homeSectionsJson: nextHomeSections,
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'OPERATIONAL_RULES_UPDATED',
          entityType: 'OperationalRule',
          entityId: 'default',
          before: before
            ? {
                cutoffHourIst: before.cutoffHourIst,
                cutoffMinuteIst: before.cutoffMinuteIst,
                cutoffEnabled: before.cutoffEnabled,
                businessName: before.businessName,
                gstNumber: before.gstNumber,
                fssaiNumber: before.fssaiNumber,
                maintenanceMode: before.maintenanceMode,
                defaultGstBps: before.defaultGstBps,
                defaultDeliveryFeeMinor: before.defaultDeliveryFeeMinor,
                freeDeliveryThresholdMinor: before.freeDeliveryThresholdMinor,
                globalCodCashLimitMinor: before.globalCodCashLimitMinor,
              }
            : null,
          after: {
            cutoffHourIst: nextHour,
            cutoffMinuteIst: nextMin,
            cutoffEnabled: nextEnabled,
            businessName: nextBusinessName,
            gstNumber: nextGst,
            fssaiNumber: nextFssai,
            maintenanceMode: nextMaintenance,
            defaultGstBps: nextGstBps,
            defaultDeliveryFeeMinor: nextDeliveryFee,
            freeDeliveryThresholdMinor: nextFreeThreshold,
            globalCodCashLimitMinor: nextCodLimit,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });

    return this.getOperationalRules();
  }
}
