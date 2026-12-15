import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { getPlainErrorMessage, STAFF_PERMISSIONS } from '@milkmania/shared';
import { ARGON2_OPTIONS } from '../../common/constants/auth.constants';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { normalizePhone } from '../../common/utils/phone.util';
import { AuditService } from '../audit/audit.service';
import { AuthorityService } from '../authority/authority.service';

const ALLOWED_PERMS = new Set<string>(STAFF_PERMISSIONS);

@Injectable()
export class TeamRbacService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly authorityService: AuthorityService,
  ) {}

  private sanitizePermissions(perms: string[]): string[] {
    const out = Array.from(new Set(perms.filter((p) => ALLOWED_PERMS.has(p))));
    if (out.length === 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Select at least one valid permission for this role.',
        userMessage: 'Select at least one valid permission for this role.',
      });
    }
    return out;
  }

  async listRoles() {
    const items = await this.prisma.staffRole.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { users: true } } },
    });
    return { items };
  }

  async createRole(
    dto: { name: string; description?: string; permissions: string[] },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const name = dto.name.trim();
    const permissions = this.sanitizePermissions(dto.permissions);

    const clash = await this.prisma.staffRole.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (clash) {
      throw new ConflictException({
        code: 'RESOURCE_CONFLICT',
        message: 'A role with that name already exists.',
        userMessage: 'A role with that name already exists.',
      });
    }

    return this.prisma.runInTransaction(async (tx) => {
      const created = await tx.staffRole.create({
        data: {
          name,
          description: dto.description?.trim() || null,
          permissions,
          isActive: true,
        },
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'STAFF_ROLE_CREATED',
          entityType: 'StaffRole',
          entityId: created.id,
          after: { name: created.name, permissions: created.permissions },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
      return created;
    });
  }

  async updateRole(
    id: string,
    dto: { name?: string; description?: string | null; permissions?: string[]; isActive?: boolean },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const existing = await this.prisma.staffRole.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }
    const permissions = dto.permissions ? this.sanitizePermissions(dto.permissions) : undefined;

    const updatedRole = await this.prisma.runInTransaction(async (tx) => {
      const updated = await tx.staffRole.update({
        where: { id },
        data: {
          ...(dto.name ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
          ...(permissions ? { permissions } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'STAFF_ROLE_UPDATED',
          entityType: 'StaffRole',
          entityId: id,
          after: { name: updated.name, permissions: updated.permissions, isActive: updated.isActive },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
      return updated;
    });
    await this.authorityService.invalidatePanelCache('ADMIN_STAFF');
    return updatedRole;
  }

  async deleteRole(
    id: string,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const existing = await this.prisma.staffRole.findUnique({
      where: { id },
      include: { _count: { select: { users: { where: { deletedAt: null } } } } },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }
    if (existing._count.users > 0) {
      throw new ConflictException({
        code: 'RESOURCE_CONFLICT',
        message: 'Reassign or remove team members using this role before deleting it.',
        userMessage: `Cannot delete "${existing.name}" because ${existing._count.users} team member(s) are assigned to it. Reassign them first.`,
      });
    }

    await this.prisma.runInTransaction(async (tx) => {
      await tx.staffRole.delete({ where: { id } });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'STAFF_ROLE_DELETED',
          entityType: 'StaffRole',
          entityId: id,
          before: { name: existing.name, permissions: existing.permissions },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });

    return { id, deleted: true, message: 'Role deleted.' };
  }

  async listStaffUsers() {
    const users = await this.prisma.user.findMany({
      where: { role: UserRole.STAFF, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        staffRole: {
          select: { id: true, name: true, permissions: true },
        },
      },
    });
    return { items: users };
  }

  async createStaffUser(
    dto: {
      fullName: string;
      phone: string;
      email?: string;
      password: string;
      staffRoleId: string;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const phone = normalizePhone(dto.phone);
    const email = dto.email?.trim().toLowerCase() || null;

    const role = await this.prisma.staffRole.findFirst({
      where: { id: dto.staffRoleId, isActive: true },
    });
    if (!role) {
      throw new BadRequestException({
        code: 'INVALID_REFERENCE',
        message: 'Selected staff role was not found.',
        userMessage: 'Selected staff role was not found.',
      });
    }

    const clash = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [{ phone }, ...(email ? [{ email }] : [])],
      },
      select: { id: true },
    });
    if (clash) {
      throw new ConflictException({
        code: 'RESOURCE_CONFLICT',
        message: 'That phone number or email is already registered.',
        userMessage: 'That phone number or email is already registered.',
      });
    }

    const passwordHash = await argon2.hash(dto.password, ARGON2_OPTIONS);

    return this.prisma.runInTransaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          role: UserRole.STAFF,
          fullName: dto.fullName.trim(),
          phone,
          email,
          passwordHash,
          staffRoleId: role.id,
          isActive: true,
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          isActive: true,
          staffRole: { select: { id: true, name: true, permissions: true } },
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'STAFF_USER_CREATED',
          entityType: 'User',
          entityId: created.id,
          after: { fullName: created.fullName, staffRoleId: role.id, roleName: role.name },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return created;
    });
  }

  async updateStaffUser(
    id: string,
    dto: {
      fullName?: string;
      phone?: string;
      email?: string | null;
      password?: string;
      staffRoleId?: string;
      isActive?: boolean;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const existing = await this.prisma.user.findFirst({
      where: { id, role: UserRole.STAFF, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const nextPhone = dto.phone !== undefined ? normalizePhone(dto.phone) : undefined;
    const nextEmail =
      dto.email !== undefined ? dto.email?.trim().toLowerCase() || null : undefined;

    if (nextPhone || nextEmail) {
      const clash = await this.prisma.user.findFirst({
        where: {
          deletedAt: null,
          id: { not: id },
          OR: [
            ...(nextPhone ? [{ phone: nextPhone }] : []),
            ...(nextEmail ? [{ email: nextEmail }] : []),
          ],
        },
        select: { id: true },
      });
      if (clash) {
        throw new ConflictException({
          code: 'RESOURCE_CONFLICT',
          message: 'That phone number or email is already registered.',
          userMessage: 'That phone number or email is already registered.',
        });
      }
    }

    if (dto.staffRoleId !== undefined) {
      const role = await this.prisma.staffRole.findFirst({
        where: { id: dto.staffRoleId, isActive: true },
        select: { id: true },
      });
      if (!role) {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Selected staff role was not found.',
          userMessage: 'Selected staff role was not found.',
        });
      }
    }

    const passwordHash =
      dto.password && dto.password.trim().length >= 8
        ? await argon2.hash(dto.password, ARGON2_OPTIONS)
        : undefined;

    const now = new Date();
    const updatedStaff = await this.prisma.runInTransaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: {
          ...(dto.fullName ? { fullName: dto.fullName.trim() } : {}),
          ...(nextPhone !== undefined ? { phone: nextPhone } : {}),
          ...(nextEmail !== undefined ? { email: nextEmail } : {}),
          ...(dto.staffRoleId !== undefined ? { staffRoleId: dto.staffRoleId } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(passwordHash ? { passwordHash } : {}),
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          isActive: true,
          staffRole: { select: { id: true, name: true, permissions: true } },
        },
      });

      if (dto.isActive === false || passwordHash) {
        await tx.userSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: {
            revokedAt: now,
            revokeReason: dto.isActive === false ? 'STAFF_PAUSED' : 'PASSWORD_RESET',
          },
        });
      }

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'STAFF_USER_UPDATED',
          entityType: 'User',
          entityId: id,
          after: {
            fullName: updated.fullName,
            staffRoleId: updated.staffRole?.id ?? null,
            isActive: updated.isActive,
            passwordReset: Boolean(passwordHash),
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
      return updated;
    });
    await this.authorityService.invalidateUserCache(id, 'ADMIN_STAFF');
    return updatedStaff;
  }

  async deleteStaffUser(
    id: string,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const existing = await this.prisma.user.findFirst({
      where: { id, role: UserRole.STAFF, deletedAt: null },
      select: { id: true, fullName: true, phone: true },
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
        where: { id },
        data: { isActive: false, deletedAt: now },
      });
      await tx.userSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: now, revokeReason: 'STAFF_DELETED' },
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'STAFF_USER_DELETED',
          entityType: 'User',
          entityId: id,
          before: { fullName: existing.fullName, phone: existing.phone },
          after: { deleted: true, isActive: false },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });

    return { id, deleted: true, message: 'Team member removed.' };
  }
}
