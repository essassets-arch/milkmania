jest.mock('argon2', () => ({
  hash: jest.fn().mockResolvedValue('hashed-password'),
  verify: jest.fn().mockResolvedValue(true),
  argon2id: 2,
}));

import {
  CustomerApprovalStatus,
  UserRole,
  VendorProductCategory,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';
import type { AuditService } from '../audit/audit.service';
import type {
  EffectiveCustomerDay,
  EffectiveMilkResolver,
} from '../calendar/effective-milk.resolver';
import { VendorService } from './vendor.service';

function makeResolvedDay(
  overrides: Partial<EffectiveCustomerDay> = {},
): EffectiveCustomerDay {
  return {
    date: '2026-12-09',
    isDeliverable: true,
    onLeave: false,
    leaveRangeId: null,
    leaveReason: null,
    source: 'DEFAULT_PLAN',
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
    baselinePouches: 1,
    baselineLitresMl: 1000,
    deltaPouches: 0,
    deltaLitresMl: 0,
    ...overrides,
  };
}

describe('VendorService.getDemandForDate', () => {
  it('surfaces tomorrow bulk milk overrides, routes zone-linked customers, and preserves unassigned demand', async () => {
    const mockPrisma = {
      deliveryBoyProfile: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'boy_1',
            employeeCode: 'DB-01',
            user: { fullName: 'Ramesh Patel', phone: '+919999000001' },
          },
          {
            id: 'boy_2',
            employeeCode: 'DB-02',
            user: { fullName: 'Suresh Shah', phone: '+919999000002' },
          },
        ]),
      },
      deliveryBoyLeaveSubstitution: {
        findMany: jest.fn().mockResolvedValue([
          {
            absentDeliveryBoyId: 'boy_1',
            substituteDeliveryBoyId: 'boy_2',
            zoneId: 'zone_cover',
          },
        ]),
      },
      customerProfile: {
        findMany: jest.fn().mockResolvedValue([
          // Customer A: zone-only linked to boy_1 (direct assignedDeliveryBoyId is null), 1L -> 6L bulk override!
          {
            id: 'cust_bulk_zone',
            zoneId: 'zone_main',
            assignedDeliveryBoyId: null,
            addressLine: '202 Siti Ratna Building',
            pincode: '380006',
            approvalStatus: CustomerApprovalStatus.APPROVED,
            deletedAt: null,
            user: { fullName: 'Organic HILLS Customer', phone: '+919104082239' },
            zone: {
              id: 'zone_main',
              name: 'Ambawadi Zone',
              assignedDeliveryBoyId: 'boy_1',
              isActive: true,
              deletedAt: null,
            },
          },
          // Customer B: completely unassigned customer with 4L bulk override — must NOT be dropped!
          {
            id: 'cust_unassigned',
            zoneId: null,
            assignedDeliveryBoyId: null,
            addressLine: 'Navrangpura Main Rd',
            pincode: '380009',
            approvalStatus: CustomerApprovalStatus.APPROVED,
            deletedAt: null,
            user: { fullName: 'New Bulk Buyer', phone: '+919876543210' },
            zone: null,
          },
          // Customer C: covered by leave substitution (boy_1 absent on zone_cover -> routed to boy_2)
          {
            id: 'cust_sub',
            zoneId: 'zone_cover',
            assignedDeliveryBoyId: 'boy_1',
            addressLine: 'Green Valley',
            pincode: '380015',
            approvalStatus: CustomerApprovalStatus.APPROVED,
            deletedAt: null,
            user: { fullName: 'Anita Sharma', phone: '+919000000004' },
            zone: {
              id: 'zone_cover',
              name: 'Green Valley Zone',
              assignedDeliveryBoyId: 'boy_1',
              isActive: true,
              deletedAt: null,
            },
          },
        ]),
      },
      operationalRule: {
        findUnique: jest.fn().mockResolvedValue({
          cutoffHourIst: 19,
          cutoffMinuteIst: 0,
          cutoffEnabled: true,
        }),
      },
    } as unknown as PrismaService;

    const resolvedMap = new Map<string, EffectiveCustomerDay>([
      [
        'cust_bulk_zone',
        makeResolvedDay({
          source: 'OVERRIDE',
          items: [
            {
              milkPouchId: 'pouch_1l',
              pouchName: '1 Litre Pouch',
              volumeMl: 1000,
              priceMinor: 7500,
              quantity: 6,
              totalVolumeMl: 6000,
              lineAmountMinor: 45000,
            },
          ],
          totalPouches: 6,
          totalLitresMl: 6000,
          estimatedAmountMinor: 45000,
          baselinePouches: 1,
          baselineLitresMl: 1000,
          deltaPouches: 5,
          deltaLitresMl: 5000,
        }),
      ],
      [
        'cust_unassigned',
        makeResolvedDay({
          source: 'OVERRIDE',
          items: [
            {
              milkPouchId: 'pouch_2l',
              pouchName: '2 Litre Pouch',
              volumeMl: 2000,
              priceMinor: 14500,
              quantity: 2,
              totalVolumeMl: 4000,
              lineAmountMinor: 29000,
            },
          ],
          totalPouches: 2,
          totalLitresMl: 4000,
          estimatedAmountMinor: 29000,
          baselinePouches: 0,
          baselineLitresMl: 0,
          deltaPouches: 2,
          deltaLitresMl: 4000,
        }),
      ],
      ['cust_sub', makeResolvedDay()],
    ]);

    const mockResolver = {
      resolveForCustomersOnDate: jest.fn().mockResolvedValue(resolvedMap),
    } as unknown as EffectiveMilkResolver;

    const service = new VendorService(
      mockPrisma,
      {} as AuditService,
      mockResolver,
      {} as ReceiptStorageService,
    );

    const demand = await service.getDemandForDate('2026-12-09');

    // Dairy-wide grand totals include ALL 3 customers (6L + 4L + 1L = 11L, 9 pouches)
    expect(demand.date).toBe('2026-12-09');
    expect(demand.totalVolumeMl).toBe(11000);
    expect(demand.totalLitres).toBe(11);
    expect(demand.totalPouches).toBe(9);
    expect(demand.baselineVolumeMl).toBe(2000);
    expect(demand.deltaVolumeMl).toBe(9000);
    expect(demand.extraRequestCount).toBe(2);
    expect(demand.extraVolumeMl).toBe(9000);
    expect(demand.cutoff.cutoffLabel).toBe('19:00 IST');

    // Top-level pouch packing summary combines assigned + unassigned
    expect(demand.pouchBreakdown).toEqual([
      {
        milkPouchId: 'pouch_1l',
        pouchName: '1 Litre Pouch',
        volumeMl: 1000,
        quantity: 7,
        totalVolumeMl: 7000,
      },
      {
        milkPouchId: 'pouch_2l',
        pouchName: '2 Litre Pouch',
        volumeMl: 2000,
        quantity: 2,
        totalVolumeMl: 4000,
      },
    ]);

    // Zone-linked bulk customer routed to boy_1
    const boy1 = demand.deliveryBoys.find((b) => b.deliveryBoyId === 'boy_1')!;
    expect(boy1.activeCustomerCount).toBe(1);
    expect(boy1.requiredVolumeMl).toBe(6000);
    expect(boy1.requiredPouches).toBe(6);
    expect(boy1.extraRequestCount).toBe(1);
    expect(boy1.extraVolumeMl).toBe(5000);

    // Leave substitution routed cust_sub to boy_2
    const boy2 = demand.deliveryBoys.find((b) => b.deliveryBoyId === 'boy_2')!;
    expect(boy2.coveringForAbsentBoy).toBe(true);
    expect(boy2.activeCustomerCount).toBe(1);
    expect(boy2.requiredVolumeMl).toBe(1000);

    // Unassigned bulk buyer retained and surfaced explicitly
    expect(demand.unassignedDemand.customerCount).toBe(1);
    expect(demand.unassignedDemand.requiredVolumeMl).toBe(4000);
    expect(demand.unassignedDemand.customers[0]?.customerId).toBe('cust_unassigned');

    // Custom demand changes sorted largest extra spike first (+5L, then +4L)
    expect(demand.customDemandChanges).toHaveLength(2);
    expect(demand.customDemandChanges[0]).toMatchObject({
      customerId: 'cust_bulk_zone',
      changeType: 'EXTRA',
      baselineVolumeMl: 1000,
      requestedVolumeMl: 6000,
      deltaVolumeMl: 5000,
      deliveryBoyName: 'Ramesh Patel',
      estimatedAmountFormatted: '₹450.00',
    });
    expect(demand.customDemandChanges[1]).toMatchObject({
      customerId: 'cust_unassigned',
      changeType: 'EXTRA',
      deltaVolumeMl: 4000,
      deliveryBoyName: null,
    });
  });
});

describe('VendorService multi-product vendor create & update', () => {
  const actor: AuthenticatedUser = {
    userId: 'admin_1',
    role: UserRole.SUPER_ADMIN,
    sessionId: 'sess_1',
    fullName: 'Super Admin',
    phone: '+919000000001',
    email: 'admin@organichills.in',
    customerProfileId: null,
    deliveryBoyProfileId: null,
    vendorProfileId: null,
    staffRoleId: null,
    permissions: [],
  };

  const req = {
    requestId: 'req_vendor_1',
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' },
    header: jest.fn().mockReturnValue('jest-agent'),
  } as unknown as RequestWithContext;

  it('creates a vendor with Vendor Name only (syncs companyName), saves multi-category supplied products in integer paise, and derives 1L milk rate', async () => {
    const createdProducts: Array<Record<string, unknown>> = [];
    const tx = {
      user: {
        create: jest.fn().mockImplementation(async ({ data }) => ({
          id: 'user_v1',
          ...data,
        })),
      },
      vendorProfile: {
        create: jest.fn().mockImplementation(async ({ data }) => ({
          id: 'vendor_1',
          ...data,
        })),
      },
      vendorSuppliedProduct: {
        create: jest.fn().mockImplementation(async ({ data }) => {
          const row = { id: `vp_${createdProducts.length + 1}`, ...data };
          createdProducts.push(row);
          return row;
        }),
      },
    };

    const mockPrisma = {
      user: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      runInTransaction: jest.fn().mockImplementation(async (cb) => cb(tx)),
    } as unknown as PrismaService;

    const mockAudit = {
      log: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;

    const service = new VendorService(
      mockPrisma,
      mockAudit,
      {} as EffectiveMilkResolver,
      {} as ReceiptStorageService,
    );

    const result = await service.createVendor(
      {
        fullName: 'Ramesh Patel Farm',
        phone: '+919876543210',
        password: 'StrongPassword1!',
        suppliedProducts: [
          {
            category: VendorProductCategory.MILK,
            productName: 'A2 Gir Cow Milk',
            weightLabel: '500 ml',
            priceMinor: 3000,
          },
          {
            category: VendorProductCategory.MILK,
            productName: 'A2 Gir Cow Milk',
            weightLabel: '1 Litre',
            priceMinor: 5800,
          },
          {
            category: VendorProductCategory.GHEE,
            productName: 'Bilona Desi Ghee',
            weightLabel: '1 kg',
            priceMinor: 165000,
          },
          {
            category: VendorProductCategory.SEASONAL_FRUITS,
            productName: 'Kesar Mango',
            weightLabel: '5 kg Box',
            priceMinor: 85000,
          },
        ],
      },
      actor,
      req,
    );

    expect(result.fullName).toBe('Ramesh Patel Farm');
    expect(result.companyName).toBe('Ramesh Patel Farm');
    expect(result.ratePerLitreMinor).toBe(5800);
    expect(result.suppliedProducts).toHaveLength(4);
    expect(result.suppliedProducts[1]).toMatchObject({
      category: VendorProductCategory.MILK,
      categoryLabel: 'Milk',
      productName: 'A2 Gir Cow Milk',
      weightLabel: '1 Litre',
      priceMinor: 5800,
      priceFormatted: '₹58.00',
    });
    expect(result.suppliedProducts[3]).toMatchObject({
      category: VendorProductCategory.SEASONAL_FRUITS,
      categoryLabel: 'Seasonal Fruits',
      productName: 'Kesar Mango',
      weightLabel: '5 kg Box',
      priceMinor: 85000,
      priceFormatted: '₹850.00',
    });
    expect(tx.vendorSuppliedProduct.create).toHaveBeenCalledTimes(4);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'VENDOR_CREATED',
        entityType: 'VendorProfile',
        entityId: 'vendor_1',
        after: expect.objectContaining({
          vendorName: 'Ramesh Patel Farm',
          suppliedProductsCount: 4,
          suppliedCategories: [
            VendorProductCategory.MILK,
            VendorProductCategory.GHEE,
            VendorProductCategory.SEASONAL_FRUITS,
          ],
        }),
      }),
      tx,
    );
  });

  it('replaces supplied products atomically on updateVendor and resets milk rate to 0 when vendor stops supplying milk', async () => {
    const tx = {
      user: {
        update: jest.fn().mockResolvedValue({
          id: 'user_v1',
          fullName: 'Ramesh Orchard',
          phone: '+919876543210',
          email: null,
          isActive: true,
        }),
      },
      vendorProfile: {
        update: jest.fn().mockImplementation(async ({ data }) => ({
          id: 'vendor_1',
          userId: 'user_v1',
          companyName: data.companyName ?? 'Ramesh Orchard',
          contactPhone: '+919876543210',
          ratePerLitreMinor: data.ratePerLitreMinor ?? 0,
          locationAddress: null,
          latitude: null,
          longitude: null,
          notes: null,
          isActive: true,
        })),
      },
      vendorSuppliedProduct: {
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
        create: jest.fn().mockImplementation(async ({ data }) => ({
          id: 'vp_new_1',
          ...data,
        })),
      },
    };

    const mockPrisma = {
      vendorProfile: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'vendor_1',
          userId: 'user_v1',
          companyName: 'Ramesh Patel Farm',
          contactPhone: '+919876543210',
          ratePerLitreMinor: 5800,
          locationAddress: null,
          latitude: null,
          longitude: null,
          notes: null,
          isActive: true,
          user: {
            id: 'user_v1',
            fullName: 'Ramesh Patel Farm',
            email: null,
            phone: '+919876543210',
            isActive: true,
          },
          suppliedProducts: [
            {
              id: 'vp_old_1',
              category: VendorProductCategory.MILK,
              productName: 'Fresh Milk',
              weightLabel: '1 Litre',
              priceMinor: 5800,
              sortOrder: 0,
            },
          ],
        }),
      },
      runInTransaction: jest.fn().mockImplementation(async (cb) => cb(tx)),
    } as unknown as PrismaService;

    const mockAudit = {
      log: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;

    const service = new VendorService(
      mockPrisma,
      mockAudit,
      {} as EffectiveMilkResolver,
      {} as ReceiptStorageService,
    );

    const updated = await service.updateVendor(
      'vendor_1',
      {
        fullName: 'Ramesh Orchard',
        suppliedProducts: [
          {
            category: VendorProductCategory.VEGETABLES,
            productName: 'Organic Tomato',
            weightLabel: '1 kg',
            priceMinor: 4200,
          },
        ],
      },
      actor,
      req,
    );

    expect(tx.vendorSuppliedProduct.deleteMany).toHaveBeenCalledWith({
      where: { vendorId: 'vendor_1' },
    });
    expect(tx.vendorSuppliedProduct.create).toHaveBeenCalledTimes(1);
    expect(updated.fullName).toBe('Ramesh Orchard');
    expect(updated.companyName).toBe('Ramesh Orchard');
    expect(updated.ratePerLitreMinor).toBe(0);
    expect(updated.suppliedProducts).toEqual([
      {
        id: 'vp_new_1',
        category: VendorProductCategory.VEGETABLES,
        categoryLabel: 'Vegetables',
        productName: 'Organic Tomato',
        weightLabel: '1 kg',
        priceMinor: 4200,
        priceFormatted: '₹42.00',
        sortOrder: 0,
      },
    ]);
  });
});
