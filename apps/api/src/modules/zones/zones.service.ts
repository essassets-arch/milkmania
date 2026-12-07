import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import {
  computePolygonBoundingBox,
  findZoneForCoordinates as matchPolygonZone,
  getPlainErrorMessage,
  type GeoJsonPolygon,
} from '@milkmania/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { AuditService } from '../audit/audit.service';
import type { CreateZoneDto } from './dto/create-zone.dto';
import type { ZonePincodeInputDto } from './dto/detect-pincodes.dto';
import type { ListZonesDto } from './dto/list-zones.dto';
import type { TestPointDto } from './dto/test-point.dto';
import type { UpdateZoneDto } from './dto/update-zone.dto';

export interface DetectedPincodeItem {
  pincode: string;
  city: string | null;
  areaName: string | null;
}

export interface ReverseGeocodedLocation {
  pincode: string | null;
  city: string | null;
  areaName: string | null;
  formattedAddress: string | null;
}

export interface PlaceSearchResultItem {
  label: string;
  lat: number;
  lng: number;
  boundingBox?: [number, number, number, number];
}

export interface MatchedZoneResult {
  zoneId: string;
  zoneName: string;
  color: string;
  priority: number;
  assignedDeliveryBoyId: string | null;
  assignedDeliveryBoy: {
    id: string;
    employeeCode: string | null;
    fullName: string;
    phone: string;
  } | null;
}

@Injectable()
export class ZonesService {
  private readonly reverseGeocodeCache = new Map<
    string,
    DetectedPincodeItem | null
  >();
  private readonly reverseLocationCache = new Map<
    string,
    ReverseGeocodedLocation | null
  >();
  private readonly placeSearchCache = new Map<string, PlaceSearchResultItem[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private sanitizePolygon(polygon: GeoJsonPolygon): GeoJsonPolygon {
    return {
      type: 'Polygon',
      coordinates: polygon.coordinates.map((ring) =>
        ring.map(([lng, lat]) => [lng, lat] as [number, number]),
      ),
    };
  }

  private toDto(zone: {
    id: string;
    name: string;
    color: string;
    geoJsonPolygon: Prisma.JsonValue;
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
    assignedDeliveryBoyId: string | null;
    isActive: boolean;
    priority: number;
    createdAt: Date;
    updatedAt: Date;
    assignedDeliveryBoy?: {
      id: string;
      employeeCode: string | null;
      isActive: boolean;
      deletedAt: Date | null;
      user: {
        id: string;
        fullName: string;
        phone: string;
        isActive: boolean;
        deletedAt: Date | null;
      };
    } | null;
    _count?: {
      customers: number;
    };
    pincodes?: Array<{
      id: string;
      pincode: string;
      city: string | null;
      areaName: string | null;
      isActive: boolean;
    }>;
  }) {
    const db = zone.assignedDeliveryBoy;
    const isDbActive =
      db &&
      db.isActive &&
      db.deletedAt === null &&
      db.user.isActive &&
      db.user.deletedAt === null;

    return {
      id: zone.id,
      name: zone.name,
      color: zone.color,
      geoJsonPolygon: zone.geoJsonPolygon as unknown as GeoJsonPolygon,
      minLat: zone.minLat,
      maxLat: zone.maxLat,
      minLng: zone.minLng,
      maxLng: zone.maxLng,
      assignedDeliveryBoyId: zone.assignedDeliveryBoyId,
      isActive: zone.isActive,
      priority: zone.priority,
      createdAt: zone.createdAt,
      updatedAt: zone.updatedAt,
      assignedDeliveryBoy: db
        ? {
            id: db.id,
            employeeCode: db.employeeCode,
            fullName: db.user.fullName,
            phone: db.user.phone,
            isActive: Boolean(isDbActive),
          }
        : null,
      pincodes: (zone.pincodes ?? []).map((p) => ({
        id: p.id,
        pincode: p.pincode,
        city: p.city,
        areaName: p.areaName,
        isActive: p.isActive,
      })),
      _count: zone._count ?? { customers: 0 },
    };
  }

  private async reverseGeocodePoint(
    lat: number,
    lng: number,
  ): Promise<DetectedPincodeItem | null> {
    const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (this.reverseGeocodeCache.has(cacheKey)) {
      return this.reverseGeocodeCache.get(cacheKey) ?? null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        String(lat),
      )}&lon=${encodeURIComponent(String(lng))}&zoom=16&addressdetails=1`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'OrganicHILLS-MilkMania/1.0 (ops@organichills.in)',
          'Accept-Language': 'en',
        },
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as {
        address?: Record<string, string | undefined>;
      };
      const addr = data?.address;
      const rawPostcode = (addr?.postcode ?? '').replace(/\s+/g, '');
      const match = rawPostcode.match(/\d{6}/);
      if (!match) {
        this.cacheReverseGeocode(cacheKey, null);
        return null;
      }
      const item: DetectedPincodeItem = {
        pincode: match[0],
        city:
          addr?.city ??
          addr?.town ??
          addr?.state_district ??
          addr?.county ??
          null,
        areaName:
          addr?.suburb ??
          addr?.neighbourhood ??
          addr?.village ??
          addr?.road ??
          null,
      };
      this.cacheReverseGeocode(cacheKey, item);
      return item;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async reverseGeocodeLocation(
    lat: number,
    lng: number,
  ): Promise<ReverseGeocodedLocation | null> {
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null;
    }

    const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (this.reverseLocationCache.has(cacheKey)) {
      return this.reverseLocationCache.get(cacheKey) ?? null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        String(lat),
      )}&lon=${encodeURIComponent(String(lng))}&zoom=18&addressdetails=1`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'OrganicHILLS-MilkMania/1.0 (ops@organichills.in)',
          'Accept-Language': 'en',
        },
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as {
        display_name?: string;
        address?: Record<string, string | undefined>;
      };
      const addr = data?.address;
      const rawPostcode = (addr?.postcode ?? '').replace(/\s+/g, '');
      const pinMatch = rawPostcode.match(/\d{6}/);
      const pincode = pinMatch ? pinMatch[0] : null;
      const city =
        addr?.city ??
        addr?.town ??
        addr?.state_district ??
        addr?.county ??
        null;
      const areaName =
        addr?.suburb ??
        addr?.neighbourhood ??
        addr?.residential ??
        addr?.city_district ??
        addr?.village ??
        addr?.road ??
        null;

      const streetParts = [
        addr?.house_number,
        addr?.building,
        addr?.road,
        addr?.neighbourhood ?? addr?.suburb ?? addr?.residential,
        city,
      ].filter((part): part is string => Boolean(part && part.trim()));
      const dedupedParts: string[] = [];
      for (const p of streetParts) {
        if (!dedupedParts.some((d) => d.toLowerCase() === p.toLowerCase())) {
          dedupedParts.push(p.trim());
        }
      }
      const formattedAddress =
        dedupedParts.length > 0
          ? dedupedParts.join(', ')
          : data?.display_name?.split(',').slice(0, 4).join(', ').trim() || null;

      const result: ReverseGeocodedLocation = {
        pincode,
        city,
        areaName,
        formattedAddress,
      };
      if (this.reverseLocationCache.size >= 500) {
        const firstKey = this.reverseLocationCache.keys().next().value;
        if (firstKey !== undefined) this.reverseLocationCache.delete(firstKey);
      }
      this.reverseLocationCache.set(cacheKey, result);
      return result;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private cacheReverseGeocode(
    key: string,
    value: DetectedPincodeItem | null,
  ): void {
    if (this.reverseGeocodeCache.size >= 500) {
      const firstKey = this.reverseGeocodeCache.keys().next().value;
      if (firstKey !== undefined) {
        this.reverseGeocodeCache.delete(firstKey);
      }
    }
    this.reverseGeocodeCache.set(key, value);
  }

  async searchPlaces(rawQuery: string): Promise<{ items: PlaceSearchResultItem[] }> {
    const query = (rawQuery ?? '').trim();
    if (query.length < 2) {
      return { items: [] };
    }
    const cacheKey = query.toLowerCase();
    const cached = this.placeSearchCache.get(cacheKey);
    if (cached) {
      return { items: cached };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=6&q=${encodeURIComponent(
        query,
      )}`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'OrganicHILLS-MilkMania/1.0 (ops@organichills.in)',
          'Accept-Language': 'en',
        },
      });
      if (!res.ok) {
        return { items: [] };
      }
      const rows = (await res.json()) as Array<{
        display_name?: string;
        lat?: string;
        lon?: string;
        boundingbox?: [string, string, string, string];
      }>;
      const items: PlaceSearchResultItem[] = [];
      for (const row of rows ?? []) {
        const lat = Number(row.lat);
        const lng = Number(row.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || !row.display_name) {
          continue;
        }
        let boundingBox: [number, number, number, number] | undefined;
        if (Array.isArray(row.boundingbox) && row.boundingbox.length === 4) {
          const parsed = row.boundingbox.map(Number);
          if (parsed.every((n) => Number.isFinite(n))) {
            boundingBox = [parsed[0]!, parsed[1]!, parsed[2]!, parsed[3]!];
          }
        }
        items.push({
          label: row.display_name,
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          boundingBox,
        });
      }
      if (this.placeSearchCache.size >= 200) {
        const firstKey = this.placeSearchCache.keys().next().value;
        if (firstKey !== undefined) this.placeSearchCache.delete(firstKey);
      }
      this.placeSearchCache.set(cacheKey, items);
      return { items };
    } catch {
      return { items: [] };
    } finally {
      clearTimeout(timer);
    }
  }

  async detectPincodesForPolygon(
    polygon: GeoJsonPolygon,
  ): Promise<{ detected: DetectedPincodeItem[] }> {
    const outerRing = polygon.coordinates?.[0] ?? [];
    if (outerRing.length < 4) {
      return { detected: [] };
    }

    // Remove closing duplicate vertex for sampling
    const vertices = outerRing.slice(0, -1);
    let sumLat = 0;
    let sumLng = 0;
    for (const [lng, lat] of vertices) {
      sumLat += lat;
      sumLng += lng;
    }
    const centroidLat = sumLat / vertices.length;
    const centroidLng = sumLng / vertices.length;

    // Sample centroid + up to 4 evenly spaced interior midpoints (halfway from centroid to vertex)
    const samplePoints: Array<[number, number]> = [[centroidLat, centroidLng]];
    const maxExtra = Math.min(4, vertices.length);
    for (let i = 0; i < maxExtra; i++) {
      const idx = Math.floor((i * vertices.length) / maxExtra);
      const vertex = vertices[idx];
      if (!vertex) continue;
      const [vLng, vLat] = vertex;
      samplePoints.push([
        (centroidLat + vLat) / 2,
        (centroidLng + vLng) / 2,
      ]);
    }

    const seen = new Map<string, DetectedPincodeItem>();
    for (const [lat, lng] of samplePoints) {
      const item = await this.reverseGeocodePoint(lat, lng);
      if (item && !seen.has(item.pincode)) {
        seen.set(item.pincode, item);
      }
    }

    return {
      detected: Array.from(seen.values()).sort((a, b) =>
        a.pincode.localeCompare(b.pincode),
      ),
    };
  }

  private async syncZonePincodes(
    tx: Prisma.TransactionClient,
    zoneId: string,
    isActive: boolean,
    pincodes: ZonePincodeInputDto[],
  ): Promise<void> {
    const deduped = new Map<string, ZonePincodeInputDto>();
    for (const item of pincodes) {
      const code = item.pincode.trim();
      if (/^\d{6}$/.test(code) && !deduped.has(code)) {
        deduped.set(code, {
          pincode: code,
          city: item.city?.trim() || null,
          areaName: item.areaName?.trim() || null,
        });
      }
    }

    const keepCodes = Array.from(deduped.keys());

    // Unlink any pincodes previously attached to this zone that were removed
    await tx.serviceablePincode.updateMany({
      where: {
        zoneId,
        ...(keepCodes.length > 0 ? { pincode: { notIn: keepCodes } } : {}),
      },
      data: { zoneId: null },
    });

    for (const entry of deduped.values()) {
      await tx.serviceablePincode.upsert({
        where: { pincode: entry.pincode },
        create: {
          pincode: entry.pincode,
          city: entry.city || 'Service Area',
          areaName: entry.areaName ?? null,
          isActive,
          zoneId,
        },
        update: {
          zoneId,
          isActive,
          ...(entry.city ? { city: entry.city } : {}),
          ...(entry.areaName ? { areaName: entry.areaName } : {}),
        },
      });
    }

    // Auto-link any unassigned customers whose pincode matches this active delivery area
    if (isActive && keepCodes.length > 0) {
      const zoneRow = await tx.deliveryZone.findUnique({
        where: { id: zoneId },
        select: {
          assignedDeliveryBoyId: true,
          assignedDeliveryBoy: {
            select: {
              id: true,
              isActive: true,
              deletedAt: true,
              user: { select: { isActive: true, deletedAt: true } },
            },
          },
        },
      });
      const activeBoyId =
        zoneRow?.assignedDeliveryBoy &&
        zoneRow.assignedDeliveryBoy.isActive &&
        zoneRow.assignedDeliveryBoy.deletedAt === null &&
        zoneRow.assignedDeliveryBoy.user.isActive &&
        zoneRow.assignedDeliveryBoy.user.deletedAt === null
          ? zoneRow.assignedDeliveryBoy.id
          : null;

      await tx.customerProfile.updateMany({
        where: {
          deletedAt: null,
          pincode: { in: keepCodes },
          zoneId: null,
        },
        data: { zoneId },
      });

      if (activeBoyId) {
        await tx.customerProfile.updateMany({
          where: {
            deletedAt: null,
            pincode: { in: keepCodes },
            zoneId,
            assignedDeliveryBoyId: null,
          },
          data: { assignedDeliveryBoyId: activeBoyId },
        });
      }
    }
  }

  async findZoneForPincode(
    pincode: string,
    tx?: Prisma.TransactionClient,
  ): Promise<MatchedZoneResult | null> {
    const clean = pincode.trim();
    if (!/^\d{6}$/.test(clean)) {
      return null;
    }

    const client = tx ?? this.prisma;
    const record = await client.serviceablePincode.findUnique({
      where: { pincode: clean },
      include: {
        zone: {
          include: {
            assignedDeliveryBoy: {
              select: {
                id: true,
                employeeCode: true,
                isActive: true,
                deletedAt: true,
                user: {
                  select: {
                    fullName: true,
                    phone: true,
                    isActive: true,
                    deletedAt: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (
      !record ||
      !record.isActive ||
      !record.zone ||
      !record.zone.isActive ||
      record.zone.deletedAt !== null
    ) {
      return null;
    }

    const db = record.zone.assignedDeliveryBoy;
    const activeDb =
      db &&
      db.isActive &&
      db.deletedAt === null &&
      db.user.isActive &&
      db.user.deletedAt === null
        ? {
            id: db.id,
            employeeCode: db.employeeCode,
            fullName: db.user.fullName,
            phone: db.user.phone,
          }
        : null;

    return {
      zoneId: record.zone.id,
      zoneName: record.zone.name,
      color: record.zone.color,
      priority: record.zone.priority,
      assignedDeliveryBoyId: activeDb ? activeDb.id : null,
      assignedDeliveryBoy: activeDb,
    };
  }

  private async verifyActiveDeliveryBoy(
    client: Prisma.TransactionClient | PrismaService,
    deliveryBoyId: string,
  ): Promise<void> {
    const db = await client.deliveryBoyProfile.findFirst({
      where: {
        id: deliveryBoyId,
        isActive: true,
        deletedAt: null,
        user: {
          isActive: true,
          deletedAt: null,
        },
      },
      select: { id: true },
    });

    if (!db) {
      throw new BadRequestException({
        code: 'INVALID_REFERENCE',
        message: 'Please select an active delivery partner.',
        userMessage: 'Please select an active delivery partner.',
      });
    }
  }

  private async ensureUniqueZoneName(
    client: Prisma.TransactionClient | PrismaService,
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const clash = await client.deliveryZone.findFirst({
      where: {
        deletedAt: null,
        name: { equals: name, mode: 'insensitive' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });

    if (clash) {
      throw new ConflictException({
        code: 'RESOURCE_CONFLICT',
        message: 'That delivery area name is already in use.',
        userMessage: 'That delivery area name is already in use.',
      });
    }
  }

  async findZoneForCoordinates(
    lat: number,
    lng: number,
    tx?: Prisma.TransactionClient,
  ): Promise<MatchedZoneResult | null> {
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null;
    }

    const client = tx ?? this.prisma;
    const eps = 1e-6;
    const candidates = await client.deliveryZone.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        minLat: { lte: lat + eps },
        maxLat: { gte: lat - eps },
        minLng: { lte: lng + eps },
        maxLng: { gte: lng - eps },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
      include: {
        assignedDeliveryBoy: {
          select: {
            id: true,
            employeeCode: true,
            isActive: true,
            deletedAt: true,
            user: {
              select: {
                fullName: true,
                phone: true,
                isActive: true,
                deletedAt: true,
              },
            },
          },
        },
      },
    });

    const matched = matchPolygonZone(
      lat,
      lng,
      candidates.map((z) => ({
        ...z,
        geoJsonPolygon: z.geoJsonPolygon as unknown as GeoJsonPolygon,
      })),
    );

    if (!matched) {
      return null;
    }

    const db = matched.assignedDeliveryBoy;
    const activeDb =
      db &&
      db.isActive &&
      db.deletedAt === null &&
      db.user.isActive &&
      db.user.deletedAt === null
        ? {
            id: db.id,
            employeeCode: db.employeeCode,
            fullName: db.user.fullName,
            phone: db.user.phone,
          }
        : null;

    return {
      zoneId: matched.id,
      zoneName: matched.name,
      color: matched.color,
      priority: matched.priority,
      assignedDeliveryBoyId: activeDb ? activeDb.id : null,
      assignedDeliveryBoy: activeDb,
    };
  }

  async testPoint(dto: TestPointDto) {
    const match = await this.findZoneForCoordinates(dto.latitude, dto.longitude);
    return {
      matched: Boolean(match),
      zone: match,
    };
  }

  async list(query: ListZonesDto) {
    const where: Prisma.DeliveryZoneWhereInput = {
      deletedAt: null,
    };

    if (query.isActive !== undefined) {
      where.isActive = query.isActive === 'true';
    }

    if (query.assignedDeliveryBoyId) {
      where.assignedDeliveryBoyId = query.assignedDeliveryBoyId;
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        {
          assignedDeliveryBoy: {
            user: { fullName: { contains: q, mode: 'insensitive' } },
          },
        },
      ];
    }

    let orderBy: Prisma.DeliveryZoneOrderByWithRelationInput[];
    if (query.sortBy === 'name') {
      orderBy = [{ name: query.sortOrder }, { id: 'desc' }];
    } else if (query.sortBy === 'priority') {
      orderBy = [{ priority: query.sortOrder }, { id: 'desc' }];
    } else if (query.sortBy === 'isActive') {
      orderBy = [{ isActive: query.sortOrder }, { id: 'desc' }];
    } else {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    }

    const skip = (query.page - 1) * query.limit;

    const [rows, total] = await Promise.all([
      this.prisma.deliveryZone.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: {
          assignedDeliveryBoy: {
            select: {
              id: true,
              employeeCode: true,
              isActive: true,
              deletedAt: true,
              user: {
                select: {
                  id: true,
                  fullName: true,
                  phone: true,
                  isActive: true,
                  deletedAt: true,
                },
              },
            },
          },
          pincodes: {
            select: {
              id: true,
              pincode: true,
              city: true,
              areaName: true,
              isActive: true,
            },
            orderBy: { pincode: 'asc' },
          },
          _count: {
            select: {
              customers: { where: { deletedAt: null } },
            },
          },
        },
      }),
      this.prisma.deliveryZone.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async getById(id: string) {
    const zone = await this.prisma.deliveryZone.findFirst({
      where: { id, deletedAt: null },
      include: {
        assignedDeliveryBoy: {
          select: {
            id: true,
            employeeCode: true,
            isActive: true,
            deletedAt: true,
            user: {
              select: {
                id: true,
                fullName: true,
                phone: true,
                isActive: true,
                deletedAt: true,
              },
            },
          },
        },
        _count: {
          select: {
            customers: { where: { deletedAt: null } },
          },
        },
      },
    });

    if (!zone) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    return this.toDto(zone);
  }

  async create(dto: CreateZoneDto, req: RequestWithContext) {
    const name = dto.name.trim();
    if (name.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a delivery area name with at least 2 characters.',
        userMessage: 'Please enter a delivery area name with at least 2 characters.',
      });
    }

    const polygon = this.sanitizePolygon(dto.geoJsonPolygon);
    const bbox = computePolygonBoundingBox(polygon);
    const color = dto.color ?? '#0E7A3E';
    const isActive = dto.isActive ?? true;
    const priority = dto.priority ?? 0;
    const assignedDeliveryBoyId =
      dto.assignedDeliveryBoyId === undefined ? null : dto.assignedDeliveryBoyId;

    const created = await this.prisma.runInTransaction(async (tx) => {
      await this.ensureUniqueZoneName(tx, name);
      if (assignedDeliveryBoyId) {
        await this.verifyActiveDeliveryBoy(tx, assignedDeliveryBoyId);
      }

      const zone = await tx.deliveryZone.create({
        data: {
          name,
          color,
          geoJsonPolygon: polygon as unknown as Prisma.InputJsonValue,
          minLat: bbox.minLat,
          maxLat: bbox.maxLat,
          minLng: bbox.minLng,
          maxLng: bbox.maxLng,
          assignedDeliveryBoyId,
          isActive,
          priority,
        },
        include: {
          assignedDeliveryBoy: {
            select: {
              id: true,
              employeeCode: true,
              isActive: true,
              deletedAt: true,
              user: {
                select: {
                  id: true,
                  fullName: true,
                  phone: true,
                  isActive: true,
                  deletedAt: true,
                },
              },
            },
          },
          pincodes: {
            select: {
              id: true,
              pincode: true,
              city: true,
              areaName: true,
              isActive: true,
            },
            orderBy: { pincode: 'asc' },
          },
          _count: {
            select: {
              customers: { where: { deletedAt: null } },
            },
          },
        },
      });

      if (dto.pincodes && dto.pincodes.length > 0) {
        await this.syncZonePincodes(tx, zone.id, zone.isActive, dto.pincodes);
      }

      const zoneWithPincodes = await tx.deliveryZone.findUniqueOrThrow({
        where: { id: zone.id },
        include: {
          assignedDeliveryBoy: {
            select: {
              id: true,
              employeeCode: true,
              isActive: true,
              deletedAt: true,
              user: {
                select: {
                  id: true,
                  fullName: true,
                  phone: true,
                  isActive: true,
                  deletedAt: true,
                },
              },
            },
          },
          pincodes: {
            select: {
              id: true,
              pincode: true,
              city: true,
              areaName: true,
              isActive: true,
            },
            orderBy: { pincode: 'asc' },
          },
          _count: {
            select: {
              customers: { where: { deletedAt: null } },
            },
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role as UserRole | undefined,
          action: 'ZONE_CREATED',
          entityType: 'DeliveryZone',
          entityId: zone.id,
          after: {
            id: zone.id,
            name: zone.name,
            color: zone.color,
            assignedDeliveryBoyId: zone.assignedDeliveryBoyId,
            isActive: zone.isActive,
            priority: zone.priority,
            pincodes: zoneWithPincodes.pincodes.map((p) => p.pincode),
            minLat: zone.minLat,
            maxLat: zone.maxLat,
            minLng: zone.minLng,
            maxLng: zone.maxLng,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return zoneWithPincodes;
    });

    return this.toDto(created);
  }

  async update(id: string, dto: UpdateZoneDto, req: RequestWithContext) {
    const existing = await this.prisma.deliveryZone.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const nextName = dto.name !== undefined ? dto.name.trim() : undefined;
    if (nextName !== undefined && nextName.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a delivery area name with at least 2 characters.',
        userMessage: 'Please enter a delivery area name with at least 2 characters.',
      });
    }

    const sanitizedPolygon =
      dto.geoJsonPolygon !== undefined
        ? this.sanitizePolygon(dto.geoJsonPolygon)
        : undefined;
    const bbox = sanitizedPolygon
      ? computePolygonBoundingBox(sanitizedPolygon)
      : undefined;

    const updated = await this.prisma.runInTransaction(async (tx) => {
      if (nextName !== undefined) {
        await this.ensureUniqueZoneName(tx, nextName, existing.id);
      }

      if (
        dto.assignedDeliveryBoyId !== undefined &&
        dto.assignedDeliveryBoyId !== null
      ) {
        await this.verifyActiveDeliveryBoy(tx, dto.assignedDeliveryBoyId);
      }

      const zone = await tx.deliveryZone.update({
        where: { id: existing.id },
        data: {
          ...(nextName !== undefined ? { name: nextName } : {}),
          ...(dto.color !== undefined ? { color: dto.color } : {}),
          ...(sanitizedPolygon !== undefined && bbox !== undefined
            ? {
                geoJsonPolygon:
                  sanitizedPolygon as unknown as Prisma.InputJsonValue,
                minLat: bbox.minLat,
                maxLat: bbox.maxLat,
                minLng: bbox.minLng,
                maxLng: bbox.maxLng,
              }
            : {}),
          ...(dto.assignedDeliveryBoyId !== undefined
            ? { assignedDeliveryBoyId: dto.assignedDeliveryBoyId }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        },
        include: {
          assignedDeliveryBoy: {
            select: {
              id: true,
              employeeCode: true,
              isActive: true,
              deletedAt: true,
              user: {
                select: {
                  id: true,
                  fullName: true,
                  phone: true,
                  isActive: true,
                  deletedAt: true,
                },
              },
            },
          },
          pincodes: {
            select: {
              id: true,
              pincode: true,
              city: true,
              areaName: true,
              isActive: true,
            },
            orderBy: { pincode: 'asc' },
          },
          _count: {
            select: {
              customers: { where: { deletedAt: null } },
            },
          },
        },
      });

      if (dto.pincodes !== undefined) {
        await this.syncZonePincodes(tx, zone.id, zone.isActive, dto.pincodes);
      } else if (dto.isActive !== undefined) {
        await tx.serviceablePincode.updateMany({
          where: { zoneId: zone.id },
          data: { isActive: zone.isActive },
        });
      }

      // Sync zone's new delivery partner to customers in this zone who are unassigned or owned by the previous zone partner
      if (
        zone.isActive &&
        dto.assignedDeliveryBoyId !== undefined &&
        dto.assignedDeliveryBoyId !== null &&
        dto.assignedDeliveryBoyId !== existing.assignedDeliveryBoyId
      ) {
        const reassignOr: Prisma.CustomerProfileWhereInput[] = [
          { assignedDeliveryBoyId: null },
        ];
        if (existing.assignedDeliveryBoyId) {
          reassignOr.push({ assignedDeliveryBoyId: existing.assignedDeliveryBoyId });
        }
        await tx.customerProfile.updateMany({
          where: {
            deletedAt: null,
            zoneId: zone.id,
            OR: reassignOr,
          },
          data: { assignedDeliveryBoyId: dto.assignedDeliveryBoyId },
        });
      }

      const zoneWithPincodes = await tx.deliveryZone.findUniqueOrThrow({
        where: { id: zone.id },
        include: {
          assignedDeliveryBoy: {
            select: {
              id: true,
              employeeCode: true,
              isActive: true,
              deletedAt: true,
              user: {
                select: {
                  id: true,
                  fullName: true,
                  phone: true,
                  isActive: true,
                  deletedAt: true,
                },
              },
            },
          },
          pincodes: {
            select: {
              id: true,
              pincode: true,
              city: true,
              areaName: true,
              isActive: true,
            },
            orderBy: { pincode: 'asc' },
          },
          _count: {
            select: {
              customers: { where: { deletedAt: null } },
            },
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role as UserRole | undefined,
          action: 'ZONE_UPDATED',
          entityType: 'DeliveryZone',
          entityId: zone.id,
          before: {
            name: existing.name,
            color: existing.color,
            assignedDeliveryBoyId: existing.assignedDeliveryBoyId,
            isActive: existing.isActive,
            priority: existing.priority,
          },
          after: {
            name: zone.name,
            color: zone.color,
            assignedDeliveryBoyId: zone.assignedDeliveryBoyId,
            isActive: zone.isActive,
            priority: zone.priority,
            pincodes: zoneWithPincodes.pincodes.map((p) => p.pincode),
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return zoneWithPincodes;
    });

    return this.toDto(updated);
  }

  async softDelete(id: string, req: RequestWithContext) {
    const existing = await this.prisma.deliveryZone.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    await this.prisma.runInTransaction(async (tx) => {
      await tx.deliveryZone.update({
        where: { id: existing.id },
        data: {
          isActive: false,
          deletedAt: new Date(),
        },
      });

      await tx.serviceablePincode.updateMany({
        where: { zoneId: existing.id },
        data: { zoneId: null },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role as UserRole | undefined,
          action: 'ZONE_DELETED',
          entityType: 'DeliveryZone',
          entityId: existing.id,
          before: {
            name: existing.name,
            isActive: existing.isActive,
            assignedDeliveryBoyId: existing.assignedDeliveryBoyId,
          },
          after: {
            isActive: false,
            deleted: true,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });

    return {
      id: existing.id,
      isActive: false,
      message: 'Delivery area removed.',
    };
  }
}
