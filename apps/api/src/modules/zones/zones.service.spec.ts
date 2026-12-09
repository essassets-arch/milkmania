import { BadRequestException } from '@nestjs/common';
import type { GeoJsonPolygon } from '@milkmania/shared';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import { ZonesService } from './zones.service';

const SAMPLE_POLYGON: GeoJsonPolygon = {
  type: 'Polygon',
  coordinates: [
    [
      [72.5, 23.0],
      [72.6, 23.0],
      [72.6, 23.1],
      [72.5, 23.1],
      [72.5, 23.0],
    ],
  ],
};

const mockReq = {
  user: { userId: 'admin_1', role: 'SUPER_ADMIN' },
  requestId: 'req_zone_1',
  ip: '127.0.0.1',
  socket: { remoteAddress: '127.0.0.1' },
  header: jest.fn().mockReturnValue('jest-agent'),
} as unknown as RequestWithContext;

describe('ZonesService city & vendor/warehouse support', () => {
  it('creates a delivery zone with city, assignedVendorId, and assignedDeliveryBoyId and returns projected DTO', async () => {
    const now = new Date('2026-12-09T06:00:00Z');
    const createdRow = {
      id: 'zone_1',
      city: 'Ahmedabad',
      name: 'Bopal South',
      color: '#0E7A3E',
      geoJsonPolygon: SAMPLE_POLYGON,
      minLat: 23.0,
      maxLat: 23.1,
      minLng: 72.5,
      maxLng: 72.6,
      assignedVendorId: 'vendor_1',
      assignedDeliveryBoyId: 'boy_1',
      isActive: true,
      priority: 1,
      createdAt: now,
      updatedAt: now,
      assignedVendor: {
        id: 'vendor_1',
        companyName: 'Ramesh Dairy Hub',
        contactPhone: '+919876543210',
        locationAddress: 'SG Highway, Ahmedabad',
        isActive: true,
        deletedAt: null,
        user: {
          id: 'usr_v1',
          fullName: 'Ramesh Patel',
          phone: '+919876543210',
          isActive: true,
          deletedAt: null,
        },
      },
      assignedDeliveryBoy: {
        id: 'boy_1',
        employeeCode: 'DB-01',
        isActive: true,
        deletedAt: null,
        user: {
          id: 'usr_b1',
          fullName: 'Suresh Shah',
          phone: '+919999000001',
          isActive: true,
          deletedAt: null,
        },
      },
      pincodes: [],
      _count: { customers: 0 },
    };

    const tx = {
      deliveryZone: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(createdRow),
        findUniqueOrThrow: jest.fn().mockResolvedValue(createdRow),
      },
      vendorProfile: {
        findFirst: jest.fn().mockResolvedValue({ id: 'vendor_1' }),
      },
      deliveryBoyProfile: {
        findFirst: jest.fn().mockResolvedValue({ id: 'boy_1' }),
      },
    };

    const mockPrisma = {
      runInTransaction: jest.fn().mockImplementation(async (cb) => cb(tx)),
    } as unknown as PrismaService;
    const mockAudit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;

    const service = new ZonesService(mockPrisma, mockAudit);
    const result = await service.create(
      {
        city: '  Ahmedabad  ',
        name: 'Bopal South',
        assignedVendorId: 'vendor_1',
        assignedDeliveryBoyId: 'boy_1',
        geoJsonPolygon: SAMPLE_POLYGON,
        priority: 1,
      },
      mockReq,
    );

    expect(tx.vendorProfile.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'vendor_1', isActive: true, deletedAt: null }),
      }),
    );
    expect(tx.deliveryZone.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          city: 'Ahmedabad',
          name: 'Bopal South',
          assignedVendorId: 'vendor_1',
          assignedDeliveryBoyId: 'boy_1',
        }),
      }),
    );
    expect(result).toMatchObject({
      id: 'zone_1',
      city: 'Ahmedabad',
      name: 'Bopal South',
      assignedVendorId: 'vendor_1',
      assignedVendor: {
        id: 'vendor_1',
        fullName: 'Ramesh Patel',
        locationAddress: 'SG Highway, Ahmedabad',
        isActive: true,
      },
      assignedDeliveryBoyId: 'boy_1',
    });
  });

  it('rejects inactive or missing assignedVendorId with BadRequestException', async () => {
    const tx = {
      deliveryZone: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      vendorProfile: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };

    const mockPrisma = {
      runInTransaction: jest.fn().mockImplementation(async (cb) => cb(tx)),
    } as unknown as PrismaService;

    const service = new ZonesService(mockPrisma, { log: jest.fn() } as unknown as AuditService);

    await expect(
      service.create(
        {
          city: 'Ahmedabad',
          name: 'Navrangpura',
          assignedVendorId: 'vendor_missing',
          geoJsonPolygon: SAMPLE_POLYGON,
        },
        mockReq,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
