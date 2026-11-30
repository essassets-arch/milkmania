import { UserRole } from '@prisma/client';
import { addDaysIst, getTodayIst, istDateToDbDate } from '@milkmania/shared';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import { MilkCatalogService } from './milk-catalog.service';

const mockReq = {
  requestId: 'req_milk_test',
  user: {
    userId: 'usr_admin_1',
    role: UserRole.SUPER_ADMIN,
    sessionId: 'sess_1',
    deliveryBoyProfileId: null,
    customerProfileId: null,
  },
  header: jest.fn().mockReturnValue('jest-agent'),
  ip: '127.0.0.1',
  socket: { remoteAddress: '127.0.0.1' },
} as unknown as RequestWithContext;

describe('MilkCatalogService', () => {
  it('keeps milkPouch.priceMinor synced to today IST price on future and backdated effectiveFromDate updates', async () => {
    const todayYmd = getTodayIst();
    const futureYmd = addDaysIst(todayYmd, 30);
    const pastBaselineYmd = '2026-01-01';
    const backdatedYmd = '2026-06-01';
    const activeRecentYmd = '2026-11-01';

    const historyStore = new Map<string, { effectiveFromDate: Date; priceMinor: number }>();
    historyStore.set(pastBaselineYmd, {
      effectiveFromDate: istDateToDbDate(pastBaselineYmd),
      priceMinor: 7000,
    });

    let storedPriceMinor = 7000;
    const basePouch = {
      id: 'pouch_test_1',
      name: '1 Litre Test Pouch',
      volumeMl: 1000,
      priceMinor: storedPriceMinor,
      description: null,
      isActive: true,
      sortOrder: 1,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-11-01T00:00:00.000Z'),
      deletedAt: null,
    };

    const getSortedHistory = () =>
      Array.from(historyStore.values()).sort(
        (a, b) => a.effectiveFromDate.getTime() - b.effectiveFromDate.getTime(),
      );

    const tx = {
      milkPouch: {
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(async ({ data }: { data: { priceMinor?: number } }) => {
          if (typeof data.priceMinor === 'number') {
            storedPriceMinor = data.priceMinor;
          }
          return {
            ...basePouch,
            priceMinor: storedPriceMinor,
            priceHistory: getSortedHistory(),
          };
        }),
      },
      milkPouchPriceHistory: {
        count: jest.fn(async () => historyStore.size),
        upsert: jest.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: { milkPouchId_effectiveFromDate: { effectiveFromDate: Date } };
            create: { effectiveFromDate: Date; priceMinor: number };
            update: { priceMinor: number };
          }) => {
            const key = where.milkPouchId_effectiveFromDate.effectiveFromDate
              .toISOString()
              .slice(0, 10);
            if (historyStore.has(key)) {
              historyStore.set(key, {
                effectiveFromDate: create.effectiveFromDate,
                priceMinor: update.priceMinor,
              });
            } else {
              historyStore.set(key, {
                effectiveFromDate: create.effectiveFromDate,
                priceMinor: create.priceMinor,
              });
            }
          },
        ),
        findMany: jest.fn(async () => getSortedHistory()),
      },
    };

    const prisma = {
      milkPouch: {
        findFirst: jest.fn(async () => ({
          ...basePouch,
          priceMinor: storedPriceMinor,
          priceHistory: getSortedHistory(),
        })),
      },
      runInTransaction: jest.fn(async (cb: (client: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
    } as unknown as PrismaService;
    const audit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;

    const service = new MilkCatalogService(prisma, audit);

    // 1. Schedule future price 9500 -> active price today MUST remain 7000
    const futureRes = await service.update(
      'pouch_test_1',
      { priceMinor: 9500, effectiveFromDate: futureYmd },
      mockReq,
    );
    expect(futureRes.priceMinor).toBe(7000);
    expect(storedPriceMinor).toBe(7000);

    // 2. Set active price 7500 from 2026-11-01 -> active price becomes 7500
    const activeRes = await service.update(
      'pouch_test_1',
      { priceMinor: 7500, effectiveFromDate: activeRecentYmd },
      mockReq,
    );
    expect(activeRes.priceMinor).toBe(7500);
    expect(storedPriceMinor).toBe(7500);

    // 3. Backdate 2026-06-01 -> 6000 -> active price MUST remain 7500
    const backdatedRes = await service.update(
      'pouch_test_1',
      { priceMinor: 6000, effectiveFromDate: backdatedYmd },
      mockReq,
    );
    expect(backdatedRes.priceMinor).toBe(7500);
    expect(storedPriceMinor).toBe(7500);
  });
});
