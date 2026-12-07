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

  it('returns assignedZones with pincodes, resolves zone-owned customers, and separates unscheduledCustomers from scheduled milk deliveries', async () => {
    const prisma = {
      deliveryBoyProfile: {
        findFirst: jest.fn().mockResolvedValue({ id: 'db_macos' }),
      },
      deliveryZone: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'zone_ahm',
            name: 'Ambawadi Route',
            color: '#0E7A3E',
            assignedDeliveryBoyId: 'db_macos',
            pincodes: [
              { pincode: '380006', areaName: 'Ambawadi', city: 'Ahmedabad' },
            ],
            _count: { customers: 2 },
          },
        ]),
      },
      customerProfile: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'cust_with_plan',
            userId: 'usr_1',
            zoneId: 'zone_ahm',
            assignedDeliveryBoyId: null,
            societyGroupId: null,
            routeSequenceOrder: 0,
            addressLine: '202 Siti Ratna',
            landmark: null,
            pincode: '380006',
            latitude: 23.0225,
            longitude: 72.5512,
            approvalStatus: 'APPROVED',
            deletedAt: null,
            user: { fullName: 'Active Customer', phone: '+919104082239' },
            zone: {
              id: 'zone_ahm',
              name: 'Ambawadi Route',
              color: '#0E7A3E',
              assignedDeliveryBoyId: 'db_macos',
              isActive: true,
              deletedAt: null,
            },
            societyGroup: null,
          },
          {
            id: 'cust_no_plan',
            userId: 'usr_2',
            zoneId: 'zone_ahm',
            assignedDeliveryBoyId: 'db_macos',
            societyGroupId: null,
            routeSequenceOrder: 1,
            addressLine: '104 Navrangpura',
            landmark: null,
            pincode: '380006',
            latitude: null,
            longitude: null,
            approvalStatus: 'APPROVED',
            deletedAt: null,
            user: { fullName: 'No Plan Customer', phone: '+919104082238' },
            zone: {
              id: 'zone_ahm',
              name: 'Ambawadi Route',
              color: '#0E7A3E',
              assignedDeliveryBoyId: 'db_macos',
              isActive: true,
              deletedAt: null,
            },
            societyGroup: null,
          },
        ]),
      },
    } as unknown as PrismaService;

    const resolver = {
      resolveForCustomersOnDate: jest.fn().mockResolvedValue(
        new Map([
          [
            'cust_with_plan',
            {
              date: '2026-12-07',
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
            },
          ],
          [
            'cust_no_plan',
            {
              date: '2026-12-07',
              isDeliverable: false,
              onLeave: false,
              leaveRangeId: null,
              leaveReason: null,
              source: 'DEFAULT_PLAN' as const,
              items: [],
              totalPouches: 0,
              totalLitresMl: 0,
              estimatedAmountMinor: 0,
            },
          ],
        ]),
      ),
    } as unknown as EffectiveMilkResolver;

    const service = new DeliveriesService(prisma, resolver);
    const user: AuthenticatedUser = {
      userId: 'usr_macos',
      role: 'DELIVERY_BOY',
      sessionId: 'sess_macos',
      deliveryBoyProfileId: 'db_macos',
      customerProfileId: null,
    };

    const route = await service.getRouteForDate(user, '2026-12-07');
    expect(route.assignedZones).toHaveLength(1);
    expect(route.assignedZones[0]!.name).toBe('Ambawadi Route');
    expect(route.assignedZones[0]!.pincodes[0]!.pincode).toBe('380006');
    expect(route.assignedCustomersCount).toBe(2);
    expect(route.deliveries).toHaveLength(1);
    expect(route.deliveries[0]!.customerId).toBe('cust_with_plan');
    expect(route.unscheduledCustomers).toHaveLength(1);
    expect(route.unscheduledCustomers[0]!.customerId).toBe('cust_no_plan');
    expect(route.unscheduledCustomers[0]!.reason).toBe('NO_MILK_PLAN');
  });
});
