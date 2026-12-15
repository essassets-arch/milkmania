import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { getPlainErrorMessage } from '@milkmania/shared';
import { AUTHORITY_KEY } from '../decorators/authority.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import type { RequestWithContext } from '../middleware/request-id.middleware';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // When a route uses granular @RequireAuthority, AuthorityGuard evaluates
    // both StaffRole baseline and per-person Read/Write/Edit/Delete overrides.
    const hasAuthorityRules = this.reflector.getAllAndOverride<unknown>(
      AUTHORITY_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (hasAuthorityRules) {
      return true;
    }

    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<RequestWithContext>();
    const user = req.user;
    if (!user) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: getPlainErrorMessage('FORBIDDEN'),
        userMessage: getPlainErrorMessage('FORBIDDEN'),
      });
    }

    // Super Admin always holds all permissions
    if (user.role === UserRole.SUPER_ADMIN) {
      return true;
    }

    // Non-STAFF roles rely on @Roles guard unless STAFF sub-user
    if (user.role !== UserRole.STAFF) {
      return true;
    }

    const dbUser = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { staffRole: { select: { isActive: true, permissions: true } } },
    });

    if (!dbUser?.staffRole?.isActive) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: getPlainErrorMessage('FORBIDDEN'),
        userMessage: getPlainErrorMessage('FORBIDDEN'),
      });
    }

    const granted = new Set(dbUser.staffRole.permissions ?? []);
    const hasAll = required.every((perm) => granted.has(perm));
    if (!hasAll) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: getPlainErrorMessage('FORBIDDEN'),
        userMessage: getPlainErrorMessage('FORBIDDEN'),
      });
    }
    return true;
  }
}
