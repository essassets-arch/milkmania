import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { getPlainErrorMessage } from '@milkmania/shared';
import { IS_AUTHENTICATED_KEY } from '../decorators/authenticated.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import type { RequestWithContext } from '../middleware/request-id.middleware';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    const isAuthenticatedOnly = this.reflector.getAllAndOverride<boolean>(
      IS_AUTHENTICATED_KEY,
      [context.getHandler(), context.getClass()],
    );

    const req = context.switchToHttp().getRequest<RequestWithContext>();
    const user = req.user;
    if (!user) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: getPlainErrorMessage('FORBIDDEN'),
        userMessage: getPlainErrorMessage('FORBIDDEN'),
      });
    }

    if (requiredRoles && requiredRoles.length > 0) {
      if (!requiredRoles.includes(user.role as UserRole)) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: getPlainErrorMessage('FORBIDDEN'),
          userMessage: getPlainErrorMessage('FORBIDDEN'),
        });
      }
      return true;
    }

    if (isAuthenticatedOnly) {
      return true;
    }

    // Default-deny if a non-public route omits both @Roles(...) and @Authenticated().
    throw new ForbiddenException({
      code: 'FORBIDDEN',
      message: getPlainErrorMessage('FORBIDDEN'),
      userMessage: getPlainErrorMessage('FORBIDDEN'),
    });
  }
}
