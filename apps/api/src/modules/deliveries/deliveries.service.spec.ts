import { BadRequestException } from '@nestjs/common';
import { LeakageClaimStatus } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';
import type { AuditService } from '../audit/audit.service';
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
    expect('phone' in route.deliveries[0]!).toBe(false);
    expect(route.unscheduledCustomers).toHaveLength(1);
    expect(route.unscheduledCustomers[0]!.customerId).toBe('cust_no_plan');
    expect(route.unscheduledCustomers[0]!.reason).toBe('NO_MILK_PLAN');
    expect('phone' in route.unscheduledCustomers[0]!).toBe(false);
  });

  it('allows submitting leakage photo proof even before a vendor dispatch allocation exists', async () => {
    const createClaim = jest.fn().mockResolvedValue({
      id: 'claim_standalone_1',
      allocationId: null,
      deliveryBoyId: 'db_macos',
      supplyDate: new Date('2026-12-08T00:00:00Z'),
      wastedPouches: 2,
      status: LeakageClaimStatus.PENDING_REVIEW,
      capturedAt: new Date('2026-12-08T05:45:00Z'),
    });
    const prisma = {
      deliveryBoyProfile: {
        findFirst: jest.fn().mockResolvedValue({ id: 'db_macos' }),
      },
      vendorBoyAllocation: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      leakageClaim: {
        findMany: jest.fn().mockResolvedValue([]),
        create: createClaim,
      },
      runInTransaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({ leakageClaim: { create: createClaim } }),
      ),
    } as unknown as PrismaService;
    const resolver = {} as unknown as EffectiveMilkResolver;
    const audit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const storage = {
      saveValidatedReceipt: jest.fn().mockResolvedValue({
        fileKey: 'rcpt_leak_1.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 1024,
      }),
    } as unknown as ReceiptStorageService;

    const service = new DeliveriesService(prisma, resolver, audit, storage);
    const user: AuthenticatedUser = {
      userId: 'usr_macos',
      role: 'DELIVERY_BOY',
      sessionId: 'sess_macos',
      deliveryBoyProfileId: 'db_macos',
      customerProfileId: null,
    };
    const req = {
      header: () => null,
      ip: '127.0.0.1',
      requestId: 'req_leak_test',
    } as unknown as RequestWithContext;
    const fakeFile = {
      buffer: Buffer.from([0xff, 0xd8, 0xff]),
      size: 1024,
      originalname: 'leak.jpg',
      mimetype: 'image/jpeg',
    } as unknown as Express.Multer.File;

    const result = await service.submitLeakageClaim(
      fakeFile,
      { date: '2026-12-08', wastedPouches: 2, notes: 'Burst in crate' },
      user,
      req,
    );

    expect(createClaim).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          allocationId: null,
          deliveryBoyId: 'db_macos',
          wastedPouches: 2,
        }),
      }),
    );
    expect(result.id).toBe('claim_standalone_1');
    expect(result.allocationId).toBeNull();
    expect(result.status).toBe(LeakageClaimStatus.PENDING_REVIEW);
  });

  it('rejects leakage claim exceeding allocated pouches when a vendor allocation exists', async () => {
    const prisma = {
      deliveryBoyProfile: {
        findFirst: jest.fn().mockResolvedValue({ id: 'db_macos' }),
      },
      vendorBoyAllocation: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'alloc_1',
          allocatedPouches: 5,
          leakageClaims: [{ wastedPouches: 3 }],
        }),
      },
    } as unknown as PrismaService;
    const service = new DeliveriesService(
      prisma,
      {} as unknown as EffectiveMilkResolver,
      undefined,
      { saveValidatedReceipt: jest.fn() } as unknown as ReceiptStorageService,
    );
    const user: AuthenticatedUser = {
      userId: 'usr_macos',
      role: 'DELIVERY_BOY',
      sessionId: 'sess_macos',
      deliveryBoyProfileId: 'db_macos',
      customerProfileId: null,
    };
    const req = { header: () => null, ip: '127.0.0.1', requestId: 'req_2' } as unknown as RequestWithContext;
    const fakeFile = { buffer: Buffer.from([1, 2, 3]), size: 3 } as unknown as Express.Multer.File;

    await expect(
      service.submitLeakageClaim(
        fakeFile,
        { date: '2026-12-08', wastedPouches: 3 },
        user,
        req,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('lists route other-product orders with summary counts and never exposes customer phone numbers', async () => {
    const prisma = {
      deliveryBoyProfile: {
        findFirst: jest.fn().mockResolvedValue({ id: 'db_macos' }),
      },
      customerProfile: {
        findMany: jest.fn().mockResolvedValue([{ id: 'cust_1' }]),
      },
      addonOrder: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([
            { status: 'CONFIRMED', codPayableMinor: 0 },
            { status: 'DELIVERED', codPayableMinor: 0 },
          ])
          .mockResolvedValueOnce([
            {
              id: 'ord_1',
              orderNumber: 'OH-20261208-001',
              customerId: 'cust_1',
              status: 'CONFIRMED',
              paymentMethod: 'CASHFREE_ONLINE',
              totalAmountMinor: 89250,
              codPayableMinor: 0,
              deliveryAddress: '202 Siti Ratna',
              deliveryNote: null,
              createdAt: new Date('2026-12-08T05:30:00Z'),
              updatedAt: new Date('2026-12-08T06:00:00Z'),
              customer: {
                pincode: '380006',
                latitude: 23.02,
                longitude: 72.55,
                user: { fullName: 'Suresh Bhai' },
                zone: { name: 'Ambawadi Route', deletedAt: null },
              },
              items: [
                {
                  productNameSnapshot: 'Pure A2 Gir Cow Ghee',
                  unitLabelSnapshot: '500 ml',
                  quantity: 1,
                  lineTotalMinor: 89250,
                },
              ],
            },
          ]),
        count: jest.fn().mockResolvedValue(1),
      },
    } as unknown as PrismaService;

    const service = new DeliveriesService(prisma, {} as unknown as EffectiveMilkResolver);
    const user: AuthenticatedUser = {
      userId: 'usr_macos',
      role: 'DELIVERY_BOY',
      sessionId: 'sess_macos',
      deliveryBoyProfileId: 'db_macos',
      customerProfileId: null,
    };

    const res = await service.listOtherOrdersForPartner(user, { status: 'ACTIVE' });
    expect(res.summary.total).toBe(2);
    expect(res.summary.activeCount).toBe(1);
    expect(res.summary.confirmedCount).toBe(1);
    expect(res.summary.deliveredCount).toBe(1);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]!.orderNumber).toBe('OH-20261208-001');
    expect('phone' in res.items[0]!).toBe(false);
    expect('customerPhone' in res.items[0]!).toBe(false);
  });
});
