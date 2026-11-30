import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { EffectiveMilkResolver } from '../calendar/effective-milk.resolver';
import { DeliveriesService } from './deliveries.service';

describe('DeliveriesService', () => {
  it('excludes soft-deleted zones (deletedAt !== null) from route customer projection', async () => {
    const prisma = {
      deliveryBoyProfile: {
        findFirst: jest.fn().mockResolvedValue({ id: 'db_boy_01' }),
      },
      customerProfile: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'cust_active_zone',
            userId: 'usr_1',
            addressLine: '1 Active Lane',
            landmark: null,
            latitude: 18.52,
            longitude: 73.85,
            approvalStatus: 'APPROVED',
            deletedAt: null,
            user: { fullName: 'Active Zone Cust', phone: '+919000000101' },
            zone: {
              id: 'zone_1',
              name: 'Green Valley',
              color: '#0E7A3E',
              deletedAt: null,
            },
          },
          {
            id: 'cust_deleted_zone',
            userId: 'usr_2',
            addressLine: '2 Deleted Lane',
            landmark: null,
            latitude: 18.53,
            longitude: 73.86,
            approvalStatus: 'APPROVED',
            deletedAt: null,
            user: { fullName: 'Deleted Zone Cust', phone: '+919000000102' },
            zone: {
              id: 'zone_deleted',
              name: 'Old Zone',
              color: '#4A3525',
              deletedAt: new Date('2026-11-29T09:00:00Z'),
            },
          },
        ]),
      },
    } as unknown as PrismaService;

    const resolvedEntry = {
      date: '2027-01-10',
      isDeliverable: true,
      onLeave: false,
      leaveRangeId: null,
      leaveReason: null,
      source: 'DEFAULT_PLAN' as const,
      items: [
        {
          milkPouchId: 'pouch_1l',
          pouchName: '1 Litre Pouch',
          volumeMl: 1000,
          priceMinor: 7500,
          quantity: 1,
          totalVolumeMl: 1000,
          lineAmountMinor: 7500,
        },
      ],
      totalPouches: 1,
      totalLitresMl: 1000,
      estimatedAmountMinor: 7500,
    };

    const resolver = {
      resolveForCustomersOnDate: jest.fn().mockResolvedValue(
        new Map([
          ['cust_active_zone', resolvedEntry],
          ['cust_deleted_zone', resolvedEntry],
        ]),
      ),
    } as unknown as EffectiveMilkResolver;

    const service = new DeliveriesService(prisma, resolver);
    const user: AuthenticatedUser = {
      userId: 'usr_db_1',
      role: 'DELIVERY_BOY',
      sessionId: 'sess_1',
      deliveryBoyProfileId: 'db_boy_01',
      customerProfileId: null,
    };

    const route = await service.getRouteForDate(user, '2027-01-10');
    expect(route.deliveries).toHaveLength(2);
    expect(route.deliveries[0]!.zone).toEqual({
      id: 'zone_1',
      name: 'Green Valley',
      color: '#0E7A3E',
    });
    expect(route.deliveries[1]!.zone).toBeNull();
  });
});
