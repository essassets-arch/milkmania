import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SalaryMode, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { getPlainErrorMessage, ROLE_LABELS } from '@milkmania/shared';
import { ARGON2_OPTIONS } from '../../common/constants/auth.constants';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { normalizePhone } from '../../common/utils/phone.util';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { AuditService } from '../audit/audit.service';
import type { CreateDeliveryBoyDto } from './dto/create-delivery-boy.dto';
import type { ListDeliveryBoysDto } from './dto/list-delivery-boys.dto';
import type { UpdateDeliveryBoyDto } from './dto/update-delivery-boy.dto';

export type DeliveryBoyDocType = 'aadhaar' | 'pan' | 'non-criminal';

@Injectable()
export class DeliveryBoysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: ReceiptStorageService,
  ) {}

  private toDto(profile: {
    id: string;
    userId: string;
    employeeCode: string | null;
    vehicleType: string | null;
    vehicleNumber: string | null;
    licenseNumber: string | null;
    bloodGroup?: string | null;
    emergencyContactName?: string | null;
    emergencyContactPhone?: string | null;
    address?: string | null;
    aadhaarNumber?: string | null;
    panNumber?: string | null;
    aadhaarImageKey?: string | null;
    aadhaarImageMime?: string | null;
    panImageKey?: string | null;
    panImageMime?: string | null;
    nonCriminalCertNumber?: string | null;
    nonCriminalCertImageKey?: string | null;
    nonCriminalCertImageMime?: string | null;
    salaryMode?: SalaryMode;
    ratePerLitreMinor?: number;
    commissionBps?: number;
    accountStatus?: string;
    cashLimitMinor?: number;
    payPlanType?: string;
    baseSalaryMinor?: number;
    notes: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    user: {
      id: string;
      role?: UserRole;
      fullName: string;
      phone: string;
      email: string | null;
      isActive: boolean;
      lastLoginAt: Date | null;
      createdAt: Date;
    };
    _count?: {
      assignedZones: number;
      assignedCustomers: number;
    };
  }) {
    return {
      id: profile.id,
      userId: profile.userId,
      fullName: profile.user.fullName,
      phone: profile.user.phone,
      email: profile.user.email,
      employeeCode: profile.employeeCode,
      vehicleType: profile.vehicleType,
      vehicleNumber: profile.vehicleNumber,
      licenseNumber: profile.licenseNumber,
      bloodGroup: profile.bloodGroup ?? null,
      emergencyContactName: profile.emergencyContactName ?? null,
      emergencyContactPhone: profile.emergencyContactPhone ?? null,
      address: profile.address ?? null,
      aadhaarNumber: profile.aadhaarNumber ?? null,
      panNumber: profile.panNumber ?? null,
      hasAadhaarImage: Boolean(profile.aadhaarImageKey),
      aadhaarImageMime: profile.aadhaarImageMime ?? null,
      hasPanImage: Boolean(profile.panImageKey),
      panImageMime: profile.panImageMime ?? null,
      nonCriminalCertNumber: profile.nonCriminalCertNumber ?? null,
      hasNonCriminalCertImage: Boolean(profile.nonCriminalCertImageKey),
      nonCriminalCertImageMime: profile.nonCriminalCertImageMime ?? null,
      salaryMode: profile.salaryMode ?? SalaryMode.PER_LITRE,
      ratePerLitreMinor: profile.ratePerLitreMinor ?? 1200,
      commissionBps: profile.commissionBps ?? 0,
      accountStatus: profile.accountStatus ?? 'ACTIVE',
      cashLimitMinor: profile.cashLimitMinor ?? 500000,
      payPlanType: profile.payPlanType ?? 'PER_DELIVERY',
      baseSalaryMinor: profile.baseSalaryMinor ?? 0,
      notes: profile.notes,
      isActive: profile.isActive && profile.user.isActive,
      lastLoginAt: profile.user.lastLoginAt,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
      user: {
        ...profile.user,
        role: profile.user.role ?? UserRole.DELIVERY_BOY,
      },
      _count: profile._count ?? { assignedZones: 0, assignedCustomers: 0 },
    };
  }

  async list(query: ListDeliveryBoysDto) {
    const where: Prisma.DeliveryBoyProfileWhereInput = {
      deletedAt: null,
      user: { deletedAt: null },
    };

    if (query.isActive !== undefined) {
      const active = query.isActive === 'true';
      where.isActive = active;
      where.user = { deletedAt: null, isActive: active };
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { employeeCode: { contains: q, mode: 'insensitive' } },
        { vehicleNumber: { contains: q, mode: 'insensitive' } },
        { user: { fullName: { contains: q, mode: 'insensitive' } } },
        { user: { phone: { contains: q, mode: 'insensitive' } } },
        { user: { email: { contains: q, mode: 'insensitive' } } },
      ];
    }

    let orderBy: Prisma.DeliveryBoyProfileOrderByWithRelationInput[];
    if (query.sortBy === 'fullName') {
      orderBy = [{ user: { fullName: query.sortOrder } }, { id: 'desc' }];
    } else if (query.sortBy === 'isActive') {
      orderBy = [{ isActive: query.sortOrder }, { id: 'desc' }];
    } else {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    }

    const skip = (query.page - 1) * query.limit;

    const [rows, total] = await Promise.all([
      this.prisma.deliveryBoyProfile.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: {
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
          _count: {
            select: {
              assignedZones: { where: { deletedAt: null } },
              assignedCustomers: { where: { deletedAt: null } },
            },
          },
        },
      }),
      this.prisma.deliveryBoyProfile.count({ where }),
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
    const profile = await this.prisma.deliveryBoyProfile.findFirst({
      where: { id, deletedAt: null, user: { deletedAt: null } },
      include: {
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
        _count: {
          select: {
            assignedZones: { where: { deletedAt: null } },
            assignedCustomers: { where: { deletedAt: null } },
          },
        },
      },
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

  async create(dto: CreateDeliveryBoyDto, req: RequestWithContext) {
    const fullName = dto.fullName.trim();
    if (fullName.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a full name with at least 2 characters.',
        userMessage: 'Please enter a full name with at least 2 characters.',
      });
    }

    const phone = normalizePhone(dto.phone);
    if (!/^\+[1-9]\d{9,14}$/.test(phone)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a valid phone number.',
        userMessage: 'Please enter a valid phone number.',
      });
    }
    const email = dto.email ? dto.email.trim().toLowerCase() : null;
    if (
      dto.employeeCode !== undefined &&
      dto.employeeCode !== null &&
      dto.employeeCode.trim().length < 2
    ) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a partner code with at least 2 characters.',
        userMessage: 'Please enter a partner code with at least 2 characters.',
      });
    }
    const employeeCode =
      dto.employeeCode?.trim() ||
      `DB-${randomBytes(3).toString('hex').toUpperCase()}`;

    const existingUsers = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        OR: [
          { phone },
          ...(email ? [{ email: { equals: email, mode: 'insensitive' as const } }] : []),
        ],
      },
      select: { id: true, fullName: true, role: true, phone: true, email: true },
    });

    if (existingUsers.length > 0) {
      const phoneClash = existingUsers.find((u) => u.phone === phone);
      const emailClash = email
        ? existingUsers.find((u) => u.email?.toLowerCase() === email)
        : undefined;
      const details: Array<{ field: string; message: string }> = [];

      if (phoneClash) {
        const roleLabel = ROLE_LABELS[phoneClash.role] ?? 'account';
        details.push({
          field: 'phone',
          message: `Mobile number ${phone} is already registered to ${roleLabel} (${phoneClash.fullName}). Please use a different mobile number.`,
        });
      }
      if (emailClash) {
        const roleLabel = ROLE_LABELS[emailClash.role] ?? 'account';
        details.push({
          field: 'email',
          message: `Email ${email} is already registered to ${roleLabel} (${emailClash.fullName}). Please use a different email or leave it blank.`,
        });
      }

      const msg =
        details.length > 0
          ? details.map((d) => d.message).join(' ')
          : getPlainErrorMessage('RESOURCE_CONFLICT');

      throw new ConflictException({
        code: 'RESOURCE_CONFLICT',
        message: msg,
        userMessage: msg,
        ...(details.length > 0 ? { details } : {}),
      });
    }

    const existingCode = await this.prisma.deliveryBoyProfile.findFirst({
      where: { employeeCode, deletedAt: null },
      select: { id: true, user: { select: { fullName: true } } },
    });
    if (existingCode) {
      const msg = `Partner code "${employeeCode}" is already used by ${existingCode.user.fullName}. Leave it blank to generate one automatically or enter a different code.`;
      throw new ConflictException({
        code: 'RESOURCE_CONFLICT',
        message: msg,
        userMessage: msg,
        details: [{ field: 'employeeCode', message: msg }],
      });
    }

    const passwordHash = await argon2.hash(dto.password, ARGON2_OPTIONS);
    const isActive = dto.isActive ?? true;

    const created = await this.prisma.runInTransaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          role: UserRole.DELIVERY_BOY,
          fullName: dto.fullName.trim(),
          phone,
          email,
          passwordHash,
          isActive,
        },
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
      });

      const profile = await tx.deliveryBoyProfile.create({
        data: {
          userId: user.id,
          employeeCode,
          vehicleType: dto.vehicleType?.trim() || null,
          vehicleNumber: dto.vehicleNumber?.trim() || null,
          licenseNumber: dto.licenseNumber?.trim() || null,
          bloodGroup: dto.bloodGroup?.trim().toUpperCase() || null,
          emergencyContactName: dto.emergencyContactName?.trim() || null,
          emergencyContactPhone: dto.emergencyContactPhone?.trim()
            ? normalizePhone(dto.emergencyContactPhone.trim())
            : null,
          address: dto.address?.trim() || null,
          aadhaarNumber: dto.aadhaarNumber?.replace(/\s+/g, '').trim() || null,
          panNumber: dto.panNumber?.replace(/\s+/g, '').trim().toUpperCase() || null,
          nonCriminalCertNumber: dto.nonCriminalCertNumber?.trim() || null,
          salaryMode: dto.salaryMode ?? SalaryMode.PER_LITRE,
          ratePerLitreMinor: dto.ratePerLitreMinor ?? 1200,
          commissionBps: dto.commissionBps ?? 0,
          accountStatus: dto.accountStatus ?? 'ACTIVE',
          ...(dto.cashLimitMinor !== undefined
            ? { cashLimitMinor: dto.cashLimitMinor }
            : {}),
          payPlanType: dto.payPlanType ?? 'PER_DELIVERY',
          baseSalaryMinor: dto.baseSalaryMinor ?? 0,
          notes: dto.notes?.trim() || null,
          isActive,
        },
        include: {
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
          _count: {
            select: {
              assignedZones: true,
              assignedCustomers: true,
            },
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role as UserRole | undefined,
          action: 'DELIVERY_BOY_CREATED',
          entityType: 'DeliveryBoyProfile',
          entityId: profile.id,
          after: {
            id: profile.id,
            userId: user.id,
            fullName: user.fullName,
            phone: user.phone,
            email: user.email,
            employeeCode: profile.employeeCode,
            vehicleNumber: profile.vehicleNumber,
            isActive: profile.isActive,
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

  async update(id: string, dto: UpdateDeliveryBoyDto, req: RequestWithContext) {
    const existing = await this.prisma.deliveryBoyProfile.findFirst({
      where: { id, deletedAt: null, user: { deletedAt: null } },
      include: {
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
      },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const nextFullName =
      dto.fullName !== undefined ? dto.fullName.trim() : undefined;
    if (nextFullName !== undefined && nextFullName.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a full name with at least 2 characters.',
        userMessage: 'Please enter a full name with at least 2 characters.',
      });
    }

    const nextEmployeeCode =
      dto.employeeCode !== undefined ? dto.employeeCode.trim() : undefined;
    if (nextEmployeeCode !== undefined && nextEmployeeCode.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a partner code with at least 2 characters.',
        userMessage: 'Please enter a partner code with at least 2 characters.',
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

    if (nextPhone !== undefined || nextEmail) {
      const clashes = await this.prisma.user.findMany({
        where: {
          id: { not: existing.userId },
          deletedAt: null,
          OR: [
            ...(nextPhone !== undefined ? [{ phone: nextPhone }] : []),
            ...(nextEmail
              ? [{ email: { equals: nextEmail, mode: 'insensitive' as const } }]
              : []),
          ],
        },
        select: { id: true, fullName: true, role: true, phone: true, email: true },
      });
      if (clashes.length > 0) {
        const phoneClash =
          nextPhone !== undefined
            ? clashes.find((u) => u.phone === nextPhone)
            : undefined;
        const emailClash = nextEmail
          ? clashes.find((u) => u.email?.toLowerCase() === nextEmail)
          : undefined;
        const details: Array<{ field: string; message: string }> = [];

        if (phoneClash) {
          const roleLabel = ROLE_LABELS[phoneClash.role] ?? 'account';
          details.push({
            field: 'phone',
            message: `Mobile number ${nextPhone} is already registered to ${roleLabel} (${phoneClash.fullName}). Please use a different mobile number.`,
          });
        }
        if (emailClash) {
          const roleLabel = ROLE_LABELS[emailClash.role] ?? 'account';
          details.push({
            field: 'email',
            message: `Email ${nextEmail} is already registered to ${roleLabel} (${emailClash.fullName}). Please use a different email or leave it blank.`,
          });
        }

        const msg =
          details.length > 0
            ? details.map((d) => d.message).join(' ')
            : getPlainErrorMessage('RESOURCE_CONFLICT');

        throw new ConflictException({
          code: 'RESOURCE_CONFLICT',
          message: msg,
          userMessage: msg,
          ...(details.length > 0 ? { details } : {}),
        });
      }
    }

    if (nextEmployeeCode) {
      const codeClash = await this.prisma.deliveryBoyProfile.findFirst({
        where: {
          id: { not: existing.id },
          employeeCode: nextEmployeeCode,
          deletedAt: null,
        },
        select: { id: true, user: { select: { fullName: true } } },
      });
      if (codeClash) {
        const msg = `Partner code "${nextEmployeeCode}" is already used by ${codeClash.user.fullName}. Please enter a different code.`;
        throw new ConflictException({
          code: 'RESOURCE_CONFLICT',
          message: msg,
          userMessage: msg,
          details: [{ field: 'employeeCode', message: msg }],
        });
      }
    }

    const passwordHash = dto.password
      ? await argon2.hash(dto.password, ARGON2_OPTIONS)
      : undefined;

    const updated = await this.prisma.runInTransaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.userId },
        data: {
          ...(nextFullName !== undefined ? { fullName: nextFullName } : {}),
          ...(nextPhone !== undefined ? { phone: nextPhone } : {}),
          ...(nextEmail !== undefined ? { email: nextEmail } : {}),
          ...(passwordHash !== undefined ? { passwordHash } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      const profile = await tx.deliveryBoyProfile.update({
        where: { id: existing.id },
        data: {
          ...(nextEmployeeCode !== undefined
            ? { employeeCode: nextEmployeeCode }
            : {}),
          ...(dto.vehicleType !== undefined
            ? { vehicleType: dto.vehicleType?.trim() || null }
            : {}),
          ...(dto.vehicleNumber !== undefined
            ? { vehicleNumber: dto.vehicleNumber?.trim() || null }
            : {}),
          ...(dto.licenseNumber !== undefined
            ? { licenseNumber: dto.licenseNumber?.trim() || null }
            : {}),
          ...(dto.bloodGroup !== undefined
            ? { bloodGroup: dto.bloodGroup?.trim().toUpperCase() || null }
            : {}),
          ...(dto.emergencyContactName !== undefined
            ? { emergencyContactName: dto.emergencyContactName?.trim() || null }
            : {}),
          ...(dto.emergencyContactPhone !== undefined
            ? {
                emergencyContactPhone: dto.emergencyContactPhone?.trim()
                  ? normalizePhone(dto.emergencyContactPhone.trim())
                  : null,
              }
            : {}),
          ...(dto.address !== undefined
            ? { address: dto.address?.trim() || null }
            : {}),
          ...(dto.aadhaarNumber !== undefined
            ? { aadhaarNumber: dto.aadhaarNumber?.replace(/\s+/g, '').trim() || null }
            : {}),
          ...(dto.panNumber !== undefined
            ? { panNumber: dto.panNumber?.replace(/\s+/g, '').trim().toUpperCase() || null }
            : {}),
          ...(dto.nonCriminalCertNumber !== undefined
            ? { nonCriminalCertNumber: dto.nonCriminalCertNumber?.trim() || null }
            : {}),
          ...(dto.salaryMode !== undefined
            ? { salaryMode: dto.salaryMode }
            : {}),
          ...(dto.ratePerLitreMinor !== undefined
            ? { ratePerLitreMinor: dto.ratePerLitreMinor }
            : {}),
          ...(dto.commissionBps !== undefined
            ? { commissionBps: dto.commissionBps }
            : {}),
          ...(dto.accountStatus !== undefined
            ? { accountStatus: dto.accountStatus }
            : {}),
          ...(dto.cashLimitMinor !== undefined
            ? { cashLimitMinor: dto.cashLimitMinor }
            : {}),
          ...(dto.payPlanType !== undefined
            ? { payPlanType: dto.payPlanType }
            : {}),
          ...(dto.baseSalaryMinor !== undefined
            ? { baseSalaryMinor: dto.baseSalaryMinor }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: {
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
          _count: {
            select: {
              assignedZones: { where: { deletedAt: null } },
              assignedCustomers: { where: { deletedAt: null } },
            },
          },
        },
      });

      if (dto.isActive === false || passwordHash !== undefined) {
        await tx.userSession.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: {
            revokedAt: new Date(),
            revokeReason:
              dto.isActive === false
                ? 'DELIVERY_BOY_DEACTIVATED'
                : 'PASSWORD_UPDATED',
          },
        });
      }

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role as UserRole | undefined,
          action: 'DELIVERY_BOY_UPDATED',
          entityType: 'DeliveryBoyProfile',
          entityId: existing.id,
          before: {
            fullName: existing.user.fullName,
            phone: existing.user.phone,
            email: existing.user.email,
            employeeCode: existing.employeeCode,
            vehicleNumber: existing.vehicleNumber,
            isActive: existing.isActive,
          },
          after: {
            fullName: profile.user.fullName,
            phone: profile.user.phone,
            email: profile.user.email,
            employeeCode: profile.employeeCode,
            vehicleNumber: profile.vehicleNumber,
            isActive: profile.isActive,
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

  async deactivate(id: string, req: RequestWithContext) {
    const existing = await this.prisma.deliveryBoyProfile.findFirst({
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
      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive: false, deletedAt: now },
      });

      await tx.deliveryBoyProfile.update({
        where: { id: existing.id },
        data: { isActive: false, deletedAt: now },
      });

      await tx.userSession.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokeReason: 'DELIVERY_BOY_DEACTIVATED',
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role as UserRole | undefined,
          action: 'DELIVERY_BOY_DEACTIVATED',
          entityType: 'DeliveryBoyProfile',
          entityId: existing.id,
          before: {
            fullName: existing.user.fullName,
            phone: existing.user.phone,
            isActive: existing.isActive,
          },
          after: {
            isActive: false,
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
      message: 'Delivery partner deactivated.',
    };
  }

  async uploadDocument(
    id: string,
    docType: DeliveryBoyDocType,
    file: Express.Multer.File | undefined,
    req: RequestWithContext,
  ) {
    const existing = await this.prisma.deliveryBoyProfile.findFirst({
      where: { id, deletedAt: null, user: { deletedAt: null } },
      select: {
        id: true,
        aadhaarImageKey: true,
        panImageKey: true,
        nonCriminalCertImageKey: true,
      },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const stored = await this.storage.saveValidatedReceipt(file);
    const previousKey =
      docType === 'aadhaar'
        ? existing.aadhaarImageKey
        : docType === 'pan'
          ? existing.panImageKey
          : existing.nonCriminalCertImageKey;

    try {
      const updated = await this.prisma.runInTransaction(async (tx) => {
        const profile = await tx.deliveryBoyProfile.update({
          where: { id: existing.id },
          data:
            docType === 'aadhaar'
              ? { aadhaarImageKey: stored.fileKey, aadhaarImageMime: stored.mimeType }
              : docType === 'pan'
                ? { panImageKey: stored.fileKey, panImageMime: stored.mimeType }
                : {
                    nonCriminalCertImageKey: stored.fileKey,
                    nonCriminalCertImageMime: stored.mimeType,
                  },
          include: {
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
            _count: {
              select: {
                assignedZones: { where: { deletedAt: null } },
                assignedCustomers: { where: { deletedAt: null } },
              },
            },
          },
        });

        await this.audit.log(
          {
            actorUserId: req.user?.userId,
            actorRole: req.user?.role as UserRole | undefined,
            action: 'DELIVERY_BOY_DOCUMENT_UPLOADED',
            entityType: 'DeliveryBoyProfile',
            entityId: existing.id,
            after: { docType, mimeType: stored.mimeType, sizeBytes: stored.sizeBytes },
            ipAddress: getTrustedClientIp(req),
            userAgent: req.header('user-agent') ?? null,
            requestId: req.requestId,
          },
          tx,
        );

        return profile;
      });

      if (previousKey && previousKey !== stored.fileKey) {
        await this.storage.deleteQuietly(previousKey);
      }

      return this.toDto(updated);
    } catch (err) {
      await this.storage.deleteQuietly(stored.fileKey);
      throw err;
    }
  }

  async getDocumentStream(id: string, docType: DeliveryBoyDocType) {
    const existing = await this.prisma.deliveryBoyProfile.findFirst({
      where: { id, deletedAt: null, user: { deletedAt: null } },
      select: {
        aadhaarImageKey: true,
        aadhaarImageMime: true,
        panImageKey: true,
        panImageMime: true,
        nonCriminalCertImageKey: true,
        nonCriminalCertImageMime: true,
      },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const fileKey =
      docType === 'aadhaar'
        ? existing.aadhaarImageKey
        : docType === 'pan'
          ? existing.panImageKey
          : existing.nonCriminalCertImageKey;
    const mimeType =
      (docType === 'aadhaar'
        ? existing.aadhaarImageMime
        : docType === 'pan'
          ? existing.panImageMime
          : existing.nonCriminalCertImageMime) || 'application/octet-stream';

    if (!fileKey) {
      throw new NotFoundException({
        code: 'RECEIPT_NOT_FOUND',
        message: 'Document not uploaded yet.',
        userMessage: 'This document has not been uploaded yet.',
      });
    }

    const { stream, sizeBytes } = await this.storage.openReadStream(fileKey);
    return { stream, mimeType, sizeBytes };
  }

  async deleteDocument(
    id: string,
    docType: DeliveryBoyDocType,
    req: RequestWithContext,
  ) {
    const existing = await this.prisma.deliveryBoyProfile.findFirst({
      where: { id, deletedAt: null, user: { deletedAt: null } },
      select: {
        id: true,
        aadhaarImageKey: true,
        panImageKey: true,
        nonCriminalCertImageKey: true,
      },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const previousKey =
      docType === 'aadhaar'
        ? existing.aadhaarImageKey
        : docType === 'pan'
          ? existing.panImageKey
          : existing.nonCriminalCertImageKey;

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const profile = await tx.deliveryBoyProfile.update({
        where: { id: existing.id },
        data:
          docType === 'aadhaar'
            ? { aadhaarImageKey: null, aadhaarImageMime: null }
            : docType === 'pan'
              ? { panImageKey: null, panImageMime: null }
              : { nonCriminalCertImageKey: null, nonCriminalCertImageMime: null },
        include: {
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
          _count: {
            select: {
              assignedZones: { where: { deletedAt: null } },
              assignedCustomers: { where: { deletedAt: null } },
            },
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role as UserRole | undefined,
          action: 'DELIVERY_BOY_DOCUMENT_REMOVED',
          entityType: 'DeliveryBoyProfile',
          entityId: existing.id,
          after: { docType },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return profile;
    });

    if (previousKey) {
      await this.storage.deleteQuietly(previousKey);
    }

    return this.toDto(updated);
  }
}
