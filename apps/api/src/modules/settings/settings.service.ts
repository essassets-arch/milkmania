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

    await this.prisma.runInTransaction(async (tx) => {
      await tx.operationalRule.upsert({
        where: { id: 'default' },
        update: {
          cutoffHourIst: nextHour,
          cutoffMinuteIst: nextMin,
          cutoffEnabled: nextEnabled,
        },
        create: {
          id: 'default',
          cutoffHourIst: nextHour,
          cutoffMinuteIst: nextMin,
          cutoffEnabled: nextEnabled,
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
              }
            : null,
          after: {
            cutoffHourIst: nextHour,
            cutoffMinuteIst: nextMin,
            cutoffEnabled: nextEnabled,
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
