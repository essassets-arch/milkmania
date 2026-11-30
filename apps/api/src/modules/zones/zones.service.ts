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
import type { ListZonesDto } from './dto/list-zones.dto';
import type { TestPointDto } from './dto/test-point.dto';
import type { UpdateZoneDto } from './dto/update-zone.dto';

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
      _count: zone._count ?? { customers: 0 },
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

      return zone;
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
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return zone;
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
