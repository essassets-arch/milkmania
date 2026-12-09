import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CustomerApprovalStatus,
  CustomerSubmissionSource,
  Prisma,
  UserRole,
} from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { APPROVAL_STATUS_LABELS, getPlainErrorMessage } from '@milkmania/shared';
import { ARGON2_OPTIONS } from '../../common/constants/auth.constants';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { normalizePhone } from '../../common/utils/phone.util';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { AuditService } from '../audit/audit.service';
import { ZonesService } from '../zones/zones.service';
import type { ApproveCustomerDto } from './dto/approve-customer.dto';
import type { CreateCustomerDto } from './dto/create-customer.dto';
import type {
  ListCustomersDto,
  ListMySubmissionsDto,
} from './dto/list-customers.dto';
import type { RejectCustomerDto } from './dto/reject-customer.dto';
import type { SubmitCustomerDto } from './dto/submit-customer.dto';
import type { UpdateCustomerDto } from './dto/update-customer.dto';

const CUSTOMER_INCLUDE = {
  user: {
    select: {
      id: true,
      role: true,
      fullName: true,
      phone: true,
      email: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
    },
  },
  zone: {
    select: {
      id: true,
      name: true,
      color: true,
      isActive: true,
      deletedAt: true,
    },
  },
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
  submittedByUser: {
    select: {
      id: true,
      fullName: true,
      role: true,
    },
  },
  approvedByUser: {
    select: {
      id: true,
      fullName: true,
      role: true,
    },
  },
} satisfies Prisma.CustomerProfileInclude;

type CustomerRow = Prisma.CustomerProfileGetPayload<{
  include: typeof CUSTOMER_INCLUDE;
}>;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly zonesService: ZonesService,
  ) {}

  private toDto(profile: CustomerRow) {
    const db = profile.assignedDeliveryBoy;
    const isDbActive =
      db &&
      db.isActive &&
      db.deletedAt === null &&
      db.user.isActive &&
      db.user.deletedAt === null;

    const zone =
      profile.zone && profile.zone.deletedAt === null ? profile.zone : null;

    return {
      id: profile.id,
      userId: profile.userId,
      fullName: profile.user.fullName,
      phone: profile.user.phone,
      email: profile.user.email,
      addressLine: profile.addressLine,
      landmark: profile.landmark,
      pincode: profile.pincode,
      latitude: profile.latitude,
      longitude: profile.longitude,
      approvalStatus: profile.approvalStatus,
      approvalStatusLabel: APPROVAL_STATUS_LABELS[profile.approvalStatus],
      submissionSource: profile.submissionSource,
      submittedByUserId: profile.submittedByUserId,
      approvedByUserId: profile.approvedByUserId,
      approvedAt: profile.approvedAt,
      rejectionReason: profile.rejectionReason,
      zoneId: profile.zoneId,
      assignedDeliveryBoyId: profile.assignedDeliveryBoyId,
      balanceMinor: profile.balanceMinor,
      notes: profile.notes,
      isActive: profile.user.isActive,
      zone: zone
        ? {
            id: zone.id,
            name: zone.name,
            color: zone.color,
            isActive: zone.isActive,
          }
        : null,
      assignedDeliveryBoy: db
        ? {
            id: db.id,
            employeeCode: db.employeeCode,
            fullName: db.user.fullName,
            phone: db.user.phone,
            isActive: Boolean(isDbActive),
          }
        : null,
      submittedByUser: profile.submittedByUser,
      approvedByUser: profile.approvedByUser,
      user: {
        ...profile.user,
        role: profile.user.role,
      },
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }

  /**
   * Privacy-safe projection for delivery partner endpoints:
   * never exposes customer phone numbers or email addresses.
   */
  private toDeliveryBoySubmissionDto(profile: CustomerRow) {
    const zone =
      profile.zone && profile.zone.deletedAt === null ? profile.zone : null;
    return {
      id: profile.id,
      userId: profile.userId,
      fullName: profile.user.fullName,
      addressLine: profile.addressLine,
      landmark: profile.landmark,
      pincode: profile.pincode,
      latitude: profile.latitude,
      longitude: profile.longitude,
      approvalStatus: profile.approvalStatus,
      approvalStatusLabel: APPROVAL_STATUS_LABELS[profile.approvalStatus],
      submissionSource: profile.submissionSource,
      rejectionReason: profile.rejectionReason,
      zoneId: profile.zoneId,
      notes: profile.notes,
      isActive: profile.user.isActive,
      zone: zone
        ? {
            id: zone.id,
            name: zone.name,
            color: zone.color,
            isActive: zone.isActive,
          }
        : null,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    };
  }

  private resolveNameAndAddress(
    dto: {
      fullName?: string;
      name?: string;
      addressLine?: string;
      address?: string;
    },
    required: boolean,
  ): { fullName?: string; addressLine?: string } {
    const rawName = dto.fullName ?? dto.name;
    const rawAddress = dto.addressLine ?? dto.address;

    const fullName = rawName !== undefined ? rawName.trim() : undefined;
    const addressLine = rawAddress !== undefined ? rawAddress.trim() : undefined;

    if (required && (!fullName || fullName.length < 2)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter the customer name.',
        userMessage: 'Please enter the customer name.',
        details: [
          { field: 'fullName', message: 'Please enter at least 2 characters.' },
        ],
      });
    }
    if (!required && fullName !== undefined && fullName.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a customer name with at least 2 characters.',
        userMessage: 'Please enter a customer name with at least 2 characters.',
        details: [
          { field: 'fullName', message: 'Please enter at least 2 characters.' },
        ],
      });
    }

    if (required && (!addressLine || addressLine.length < 5)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter the delivery address.',
        userMessage: 'Please enter the delivery address.',
        details: [
          {
            field: 'addressLine',
            message: 'Please enter at least 5 characters.',
          },
        ],
      });
    }
    if (!required && addressLine !== undefined && addressLine.length < 5) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a delivery address with at least 5 characters.',
        userMessage:
          'Please enter a delivery address with at least 5 characters.',
        details: [
          {
            field: 'addressLine',
            message: 'Please enter at least 5 characters.',
          },
        ],
      });
    }

    return { fullName, addressLine };
  }

  private validateCoordinateInputs(
    latitude: number | null | undefined,
    longitude: number | null | undefined,
  ): { hasCoords: boolean; lat: number | null; lng: number | null } | undefined {
    if (latitude === undefined && longitude === undefined) {
      return undefined;
    }
    if (latitude === null && longitude === null) {
      return { hasCoords: false, lat: null, lng: null };
    }
    const hasLat = typeof latitude === 'number' && Number.isFinite(latitude);
    const hasLng = typeof longitude === 'number' && Number.isFinite(longitude);
    if (!hasLat || !hasLng) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please pin the location on the map with both coordinates.',
        userMessage: 'Please pin the location on the map.',
      });
    }
    return { hasCoords: true, lat: latitude, lng: longitude };
  }

  private async verifyActiveZone(
    client: Prisma.TransactionClient | PrismaService,
    zoneId: string,
  ): Promise<{ id: string; assignedDeliveryBoyId: string | null }> {
    const zone = await client.deliveryZone.findFirst({
      where: {
        id: zoneId,
        isActive: true,
        deletedAt: null,
      },
      select: {
        id: true,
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
    if (!zone) {
      throw new BadRequestException({
        code: 'INVALID_REFERENCE',
        message: 'Please select an active delivery area.',
        userMessage: 'Please select an active delivery area.',
      });
    }
    const db = zone.assignedDeliveryBoy;
    const activeDbId =
      db &&
      db.isActive &&
      db.deletedAt === null &&
      db.user.isActive &&
      db.user.deletedAt === null
        ? db.id
        : null;
    return { id: zone.id, assignedDeliveryBoyId: activeDbId };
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

  private async ensureUniquePhoneEmail(
    client: Prisma.TransactionClient | PrismaService,
    phone?: string,
    email?: string | null,
    excludeUserId?: string,
  ): Promise<void> {
    if (!phone && !email) {
      return;
    }
    const clash = await client.user.findFirst({
      where: {
        deletedAt: null,
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
        OR: [
          ...(phone ? [{ phone }] : []),
          ...(email
            ? [{ email: { equals: email, mode: 'insensitive' as const } }]
            : []),
        ],
      },
      select: { id: true },
    });
    if (clash) {
      throw new ConflictException({
        code: 'RESOURCE_CONFLICT',
        message: getPlainErrorMessage('RESOURCE_CONFLICT'),
        userMessage: getPlainErrorMessage('RESOURCE_CONFLICT'),
      });
    }
  }

  async list(query: ListCustomersDto) {
    const where: Prisma.CustomerProfileWhereInput = {
      deletedAt: null,
      user: {
        deletedAt: null,
        ...(query.isActive === 'true'
          ? { isActive: true }
          : query.isActive === 'false'
            ? { isActive: false }
            : {}),
      },
    };

    if (query.approvalStatus) {
      where.approvalStatus = query.approvalStatus;
    }
    if (query.submissionSource) {
      where.submissionSource = query.submissionSource;
    }
    if (query.zoneId) {
      where.zoneId = query.zoneId;
    }
    if (query.deliveryBoyId) {
      where.assignedDeliveryBoyId = query.deliveryBoyId;
    }
    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { addressLine: { contains: q, mode: 'insensitive' } },
        { landmark: { contains: q, mode: 'insensitive' } },
        { pincode: { contains: q, mode: 'insensitive' } },
        { user: { fullName: { contains: q, mode: 'insensitive' } } },
        { user: { phone: { contains: q, mode: 'insensitive' } } },
        { user: { email: { contains: q, mode: 'insensitive' } } },
      ];
    }

    let orderBy: Prisma.CustomerProfileOrderByWithRelationInput[];
    if (query.sortBy === 'fullName') {
      orderBy = [{ user: { fullName: query.sortOrder } }, { id: 'desc' }];
    } else if (query.sortBy === 'approvalStatus') {
      orderBy = [
        { approvalStatus: query.sortOrder },
        { user: { isActive: query.sortOrder } },
        { id: 'desc' },
      ];
    } else if (query.sortBy === 'balanceMinor') {
      orderBy = [{ balanceMinor: query.sortOrder }, { id: 'desc' }];
    } else {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    }

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.customerProfile.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: CUSTOMER_INCLUDE,
      }),
      this.prisma.customerProfile.count({ where }),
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
    const profile = await this.prisma.customerProfile.findFirst({
      where: { id, deletedAt: null, user: { deletedAt: null } },
      include: CUSTOMER_INCLUDE,
    });

    if (!profile) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    return this.toDto(profile);
  }

  async create(dto: CreateCustomerDto, req: RequestWithContext) {
    const { fullName, addressLine } = this.resolveNameAndAddress(dto, true);
    const coords = this.validateCoordinateInputs(dto.latitude, dto.longitude);

    const phone = normalizePhone(dto.phone);
    if (!/^\+[1-9]\d{9,14}$/.test(phone)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a valid phone number.',
        userMessage: 'Please enter a valid phone number.',
      });
    }
    const email = dto.email ? dto.email.trim().toLowerCase() : null;

    const rawPassword =
      dto.password !== undefined
        ? dto.password
        : randomBytes(32).toString('base64url');
    const passwordHash = await argon2.hash(rawPassword, ARGON2_OPTIONS);

    const created = await this.prisma.runInTransaction(async (tx) => {
      await this.ensureUniquePhoneEmail(tx, phone, email);

      let zoneId: string | null = null;
      let assignedDeliveryBoyId: string | null = null;

      const cleanPincode = dto.pincode?.trim() || null;

      if (dto.zoneId !== undefined) {
        if (dto.zoneId !== null) {
          const verifiedZone = await this.verifyActiveZone(tx, dto.zoneId);
          zoneId = verifiedZone.id;
          assignedDeliveryBoyId = verifiedZone.assignedDeliveryBoyId;
        }
      } else {
        if (coords?.hasCoords && coords.lat !== null && coords.lng !== null) {
          const matched = await this.zonesService.findZoneForCoordinates(
            coords.lat,
            coords.lng,
            tx,
          );
          if (matched) {
            zoneId = matched.zoneId;
            assignedDeliveryBoyId = matched.assignedDeliveryBoyId;
          }
        }
        if (!zoneId && cleanPincode) {
          const matchedByPin = await this.zonesService.findZoneForPincode(
            cleanPincode,
            tx,
          );
          if (matchedByPin) {
            zoneId = matchedByPin.zoneId;
            assignedDeliveryBoyId = matchedByPin.assignedDeliveryBoyId;
          }
        }
      }

      if (dto.assignedDeliveryBoyId !== undefined) {
        if (dto.assignedDeliveryBoyId !== null) {
          await this.verifyActiveDeliveryBoy(tx, dto.assignedDeliveryBoyId);
          assignedDeliveryBoyId = dto.assignedDeliveryBoyId;
        } else {
          assignedDeliveryBoyId = null;
        }
      }

      const user = await tx.user.create({
        data: {
          role: UserRole.CONSUMER,
          fullName: fullName!,
          phone,
          email,
          passwordHash,
          isActive: true,
        },
      });

      const profile = await tx.customerProfile.create({
        data: {
          userId: user.id,
          addressLine: addressLine!,
          landmark: dto.landmark?.trim() || null,
          pincode: cleanPincode,
          latitude: coords?.lat ?? null,
          longitude: coords?.lng ?? null,
          approvalStatus: CustomerApprovalStatus.APPROVED,
          submissionSource: CustomerSubmissionSource.SUPER_ADMIN,
          submittedByUserId: req.user?.userId ?? null,
          approvedByUserId: req.user?.userId ?? null,
          approvedAt: new Date(),
          zoneId,
          assignedDeliveryBoyId,
          notes: dto.notes?.trim() || null,
        },
        include: CUSTOMER_INCLUDE,
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'CUSTOMER_CREATED',
          entityType: 'CustomerProfile',
          entityId: profile.id,
          after: {
            id: profile.id,
            userId: user.id,
            fullName: user.fullName,
            phone: user.phone,
            email: user.email,
            approvalStatus: profile.approvalStatus,
            submissionSource: profile.submissionSource,
            zoneId: profile.zoneId,
            assignedDeliveryBoyId: profile.assignedDeliveryBoyId,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return profile;
    });

    return this.toDto(created);
  }

  async submitByDeliveryBoy(dto: SubmitCustomerDto, req: RequestWithContext) {
    const { fullName, addressLine } = this.resolveNameAndAddress(dto, true);
    const coords = this.validateCoordinateInputs(dto.latitude, dto.longitude);

    const phone = normalizePhone(dto.phone);
    if (!/^\+[1-9]\d{9,14}$/.test(phone)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a valid phone number.',
        userMessage: 'Please enter a valid phone number.',
      });
    }
    const email = dto.email ? dto.email.trim().toLowerCase() : null;

    const passwordHash = await argon2.hash(
      randomBytes(32).toString('base64url'),
      ARGON2_OPTIONS,
    );

    const created = await this.prisma.runInTransaction(async (tx) => {
      await this.ensureUniquePhoneEmail(tx, phone, email);

      const user = await tx.user.create({
        data: {
          role: UserRole.CONSUMER,
          fullName: fullName!,
          phone,
          email,
          passwordHash,
          isActive: false,
        },
      });

      const profile = await tx.customerProfile.create({
        data: {
          userId: user.id,
          addressLine: addressLine!,
          landmark: dto.landmark?.trim() || null,
          latitude: coords?.lat ?? null,
          longitude: coords?.lng ?? null,
          approvalStatus: CustomerApprovalStatus.PENDING_APPROVAL,
          submissionSource: CustomerSubmissionSource.DELIVERY_BOY,
          submittedByUserId: req.user!.userId,
          approvedByUserId: null,
          approvedAt: null,
          zoneId: null,
          assignedDeliveryBoyId: null,
          notes: dto.notes?.trim() || null,
        },
        include: CUSTOMER_INCLUDE,
      });

      await this.audit.log(
        {
          actorUserId: req.user!.userId,
          actorRole: req.user!.role,
          action: 'CUSTOMER_SUBMITTED',
          entityType: 'CustomerProfile',
          entityId: profile.id,
          after: {
            id: profile.id,
            userId: user.id,
            fullName: user.fullName,
            phone: user.phone,
            approvalStatus: profile.approvalStatus,
            submissionSource: profile.submissionSource,
            submittedByUserId: profile.submittedByUserId,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return profile;
    });

    return this.toDeliveryBoySubmissionDto(created);
  }

  async listMySubmissions(
    query: ListMySubmissionsDto,
    req: RequestWithContext,
  ) {
    const where: Prisma.CustomerProfileWhereInput = {
      submittedByUserId: req.user!.userId,
      deletedAt: null,
      user: { deletedAt: null },
    };

    if (query.approvalStatus) {
      where.approvalStatus = query.approvalStatus;
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { addressLine: { contains: q, mode: 'insensitive' } },
        { user: { fullName: { contains: q, mode: 'insensitive' } } },
      ];
    }

    let orderBy: Prisma.CustomerProfileOrderByWithRelationInput[];
    if (query.sortBy === 'fullName') {
      orderBy = [{ user: { fullName: query.sortOrder } }, { id: 'desc' }];
    } else if (query.sortBy === 'approvalStatus') {
      orderBy = [{ approvalStatus: query.sortOrder }, { id: 'desc' }];
    } else {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    }

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.customerProfile.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: CUSTOMER_INCLUDE,
      }),
      this.prisma.customerProfile.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toDeliveryBoySubmissionDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async approve(
    id: string,
    dto: ApproveCustomerDto,
    req: RequestWithContext,
  ) {
    const updated = await this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.customerProfile.findFirst({
        where: { id, deletedAt: null, user: { deletedAt: null } },
        include: CUSTOMER_INCLUDE,
      });

      if (!existing) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      if (existing.approvalStatus !== CustomerApprovalStatus.PENDING_APPROVAL) {
        throw new ConflictException({
          code: 'INVALID_STATE_TRANSITION',
          message: getPlainErrorMessage('INVALID_STATE_TRANSITION'),
          userMessage: getPlainErrorMessage('INVALID_STATE_TRANSITION'),
        });
      }

      let resolvedZoneId: string | null = existing.zoneId;
      let zoneDefaultDbId: string | null = null;

      if (dto.zoneId !== undefined) {
        if (dto.zoneId !== null) {
          const verifiedZone = await this.verifyActiveZone(tx, dto.zoneId);
          resolvedZoneId = verifiedZone.id;
          zoneDefaultDbId = verifiedZone.assignedDeliveryBoyId;
        } else {
          resolvedZoneId = null;
        }
      } else if (
        resolvedZoneId === null &&
        existing.latitude !== null &&
        existing.longitude !== null
      ) {
        const matched = await this.zonesService.findZoneForCoordinates(
          existing.latitude,
          existing.longitude,
          tx,
        );
        if (matched) {
          resolvedZoneId = matched.zoneId;
          zoneDefaultDbId = matched.assignedDeliveryBoyId;
        }
      }

      if (resolvedZoneId === null && dto.zoneId === undefined && existing.pincode) {
        const matchedByPin = await this.zonesService.findZoneForPincode(
          existing.pincode,
          tx,
        );
        if (matchedByPin) {
          resolvedZoneId = matchedByPin.zoneId;
          zoneDefaultDbId = matchedByPin.assignedDeliveryBoyId;
        }
      }

      let resolvedDeliveryBoyId: string | null = existing.assignedDeliveryBoyId;
      if (dto.assignedDeliveryBoyId !== undefined) {
        if (dto.assignedDeliveryBoyId !== null) {
          await this.verifyActiveDeliveryBoy(tx, dto.assignedDeliveryBoyId);
          resolvedDeliveryBoyId = dto.assignedDeliveryBoyId;
        } else {
          resolvedDeliveryBoyId = null;
        }
      } else if (resolvedDeliveryBoyId === null && zoneDefaultDbId !== null) {
        resolvedDeliveryBoyId = zoneDefaultDbId;
      }

      const now = new Date();
      const transition = await tx.customerProfile.updateMany({
        where: {
          id: existing.id,
          approvalStatus: CustomerApprovalStatus.PENDING_APPROVAL,
          deletedAt: null,
        },
        data: {
          approvalStatus: CustomerApprovalStatus.APPROVED,
          approvedByUserId: req.user?.userId ?? null,
          approvedAt: now,
          rejectionReason: null,
          zoneId: resolvedZoneId,
          assignedDeliveryBoyId: resolvedDeliveryBoyId,
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
        },
      });

      if (transition.count === 0) {
        throw new ConflictException({
          code: 'INVALID_STATE_TRANSITION',
          message: getPlainErrorMessage('INVALID_STATE_TRANSITION'),
          userMessage: getPlainErrorMessage('INVALID_STATE_TRANSITION'),
        });
      }

      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive: true },
      });

      const refreshed = await tx.customerProfile.findUniqueOrThrow({
        where: { id: existing.id },
        include: CUSTOMER_INCLUDE,
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'CUSTOMER_APPROVED',
          entityType: 'CustomerProfile',
          entityId: existing.id,
          before: {
            approvalStatus: existing.approvalStatus,
            zoneId: existing.zoneId,
            assignedDeliveryBoyId: existing.assignedDeliveryBoyId,
            isActive: existing.user.isActive,
          },
          after: {
            approvalStatus: refreshed.approvalStatus,
            zoneId: refreshed.zoneId,
            assignedDeliveryBoyId: refreshed.assignedDeliveryBoyId,
            isActive: refreshed.user.isActive,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return refreshed;
    });

    return this.toDto(updated);
  }

  async reject(id: string, dto: RejectCustomerDto, req: RequestWithContext) {
    const reason = dto.reason.trim();
    if (reason.length < 3) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a short reason for rejecting this request.',
        userMessage: 'Please enter a short reason for rejecting this request.',
      });
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.customerProfile.findFirst({
        where: { id, deletedAt: null, user: { deletedAt: null } },
        include: CUSTOMER_INCLUDE,
      });

      if (!existing) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      if (existing.approvalStatus !== CustomerApprovalStatus.PENDING_APPROVAL) {
        throw new ConflictException({
          code: 'INVALID_STATE_TRANSITION',
          message: getPlainErrorMessage('INVALID_STATE_TRANSITION'),
          userMessage: getPlainErrorMessage('INVALID_STATE_TRANSITION'),
        });
      }

      const transition = await tx.customerProfile.updateMany({
        where: {
          id: existing.id,
          approvalStatus: CustomerApprovalStatus.PENDING_APPROVAL,
          deletedAt: null,
        },
        data: {
          approvalStatus: CustomerApprovalStatus.REJECTED,
          rejectionReason: reason,
          approvedByUserId: null,
          approvedAt: null,
        },
      });

      if (transition.count === 0) {
        throw new ConflictException({
          code: 'INVALID_STATE_TRANSITION',
          message: getPlainErrorMessage('INVALID_STATE_TRANSITION'),
          userMessage: getPlainErrorMessage('INVALID_STATE_TRANSITION'),
        });
      }

      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive: false },
      });

      await tx.userSession.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'CUSTOMER_REJECTED' },
      });

      const refreshed = await tx.customerProfile.findUniqueOrThrow({
        where: { id: existing.id },
        include: CUSTOMER_INCLUDE,
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'CUSTOMER_REJECTED',
          entityType: 'CustomerProfile',
          entityId: existing.id,
          before: {
            approvalStatus: existing.approvalStatus,
            isActive: existing.user.isActive,
          },
          after: {
            approvalStatus: refreshed.approvalStatus,
            rejectionReason: reason,
            isActive: refreshed.user.isActive,
          },
          reason,
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return refreshed;
    });

    return this.toDto(updated);
  }

  async update(id: string, dto: UpdateCustomerDto, req: RequestWithContext) {
    const existing = await this.prisma.customerProfile.findFirst({
      where: { id, deletedAt: null, user: { deletedAt: null } },
      include: CUSTOMER_INCLUDE,
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const { fullName, addressLine } = this.resolveNameAndAddress(dto, false);

    if (
      dto.isActive === true &&
      existing.approvalStatus !== CustomerApprovalStatus.APPROVED
    ) {
      throw new ConflictException({
        code: 'INVALID_STATE_TRANSITION',
        message: getPlainErrorMessage('INVALID_STATE_TRANSITION'),
        userMessage: getPlainErrorMessage('INVALID_STATE_TRANSITION'),
      });
    }

    const nextLat =
      dto.latitude !== undefined ? dto.latitude : existing.latitude;
    const nextLng =
      dto.longitude !== undefined ? dto.longitude : existing.longitude;
    const hasLat = typeof nextLat === 'number' && Number.isFinite(nextLat);
    const hasLng = typeof nextLng === 'number' && Number.isFinite(nextLng);
    if (hasLat !== hasLng) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please pin the location on the map with both coordinates.',
        userMessage: 'Please pin the location on the map.',
      });
    }

    const nextPhone =
      dto.phone !== undefined ? normalizePhone(dto.phone) : undefined;
    if (nextPhone !== undefined && !/^\+[1-9]\d{9,14}$/.test(nextPhone)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a valid phone number.',
        userMessage: 'Please enter a valid phone number.',
      });
    }

    const nextEmail =
      dto.email === undefined
        ? undefined
        : dto.email === null
          ? null
          : dto.email.trim().toLowerCase();

    const passwordHash = dto.password
      ? await argon2.hash(dto.password, ARGON2_OPTIONS)
      : undefined;

    const updated = await this.prisma.runInTransaction(async (tx) => {
      await this.ensureUniquePhoneEmail(
        tx,
        nextPhone,
        nextEmail,
        existing.userId,
      );

      if (dto.zoneId !== undefined && dto.zoneId !== null) {
        await this.verifyActiveZone(tx, dto.zoneId);
      }

      if (
        dto.assignedDeliveryBoyId !== undefined &&
        dto.assignedDeliveryBoyId !== null
      ) {
        await this.verifyActiveDeliveryBoy(tx, dto.assignedDeliveryBoyId);
      }

      await tx.user.update({
        where: { id: existing.userId },
        data: {
          ...(fullName !== undefined ? { fullName } : {}),
          ...(nextPhone !== undefined ? { phone: nextPhone } : {}),
          ...(nextEmail !== undefined ? { email: nextEmail } : {}),
          ...(passwordHash !== undefined ? { passwordHash } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      const nextPincode =
        dto.pincode !== undefined ? dto.pincode?.trim() || null : undefined;
      let autoZoneId = dto.zoneId;
      let autoBoyId = dto.assignedDeliveryBoyId;
      if (
        nextPincode &&
        autoZoneId === undefined &&
        !existing.zoneId
      ) {
        const matchedByPin = await this.zonesService.findZoneForPincode(
          nextPincode,
          tx,
        );
        if (matchedByPin) {
          autoZoneId = matchedByPin.zoneId;
          if (autoBoyId === undefined && !existing.assignedDeliveryBoyId) {
            autoBoyId = matchedByPin.assignedDeliveryBoyId;
          }
        }
      }

      const profile = await tx.customerProfile.update({
        where: { id: existing.id },
        data: {
          ...(addressLine !== undefined ? { addressLine } : {}),
          ...(dto.landmark !== undefined
            ? { landmark: dto.landmark?.trim() || null }
            : {}),
          ...(nextPincode !== undefined ? { pincode: nextPincode } : {}),
          ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
          ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
          ...(autoZoneId !== undefined ? { zoneId: autoZoneId } : {}),
          ...(autoBoyId !== undefined
            ? { assignedDeliveryBoyId: autoBoyId }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
        },
        include: CUSTOMER_INCLUDE,
      });

      if (dto.isActive === false || passwordHash !== undefined) {
        await tx.userSession.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: {
            revokedAt: new Date(),
            revokeReason:
              dto.isActive === false
                ? 'CUSTOMER_DEACTIVATED'
                : 'PASSWORD_UPDATED',
          },
        });
      }

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'CUSTOMER_UPDATED',
          entityType: 'CustomerProfile',
          entityId: existing.id,
          before: {
            fullName: existing.user.fullName,
            phone: existing.user.phone,
            email: existing.user.email,
            addressLine: existing.addressLine,
            zoneId: existing.zoneId,
            assignedDeliveryBoyId: existing.assignedDeliveryBoyId,
            isActive: existing.user.isActive,
          },
          after: {
            fullName: profile.user.fullName,
            phone: profile.user.phone,
            email: profile.user.email,
            addressLine: profile.addressLine,
            zoneId: profile.zoneId,
            assignedDeliveryBoyId: profile.assignedDeliveryBoyId,
            isActive: profile.user.isActive,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return profile;
    });

    return this.toDto(updated);
  }

  async softDelete(id: string, req: RequestWithContext) {
    const existing = await this.prisma.customerProfile.findFirst({
      where: { id, deletedAt: null, user: { deletedAt: null } },
      include: {
        user: {
          select: { id: true, fullName: true, phone: true, isActive: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const now = new Date();
    await this.prisma.runInTransaction(async (tx) => {
      await tx.customerProfile.update({
        where: { id: existing.id },
        data: { deletedAt: now },
      });

      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive: false, deletedAt: now },
      });

      await tx.userSession.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: {
          revokedAt: now,
          revokeReason: 'CUSTOMER_DEACTIVATED',
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'CUSTOMER_DEACTIVATED',
          entityType: 'CustomerProfile',
          entityId: existing.id,
          before: {
            fullName: existing.user.fullName,
            phone: existing.user.phone,
            isActive: existing.user.isActive,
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
      message: 'Customer account removed.',
    };
  }
}
