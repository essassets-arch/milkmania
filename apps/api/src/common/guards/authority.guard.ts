import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import {
  getPlainErrorMessage,
  grantAllowsAction,
  roleToAuthorityPanel,
  type AuthorityAction,
} from '@milkmania/shared';
import {
  AUTHORITY_KEY,
  type RoleAuthorityMap,
} from '../decorators/authority.decorator';
import type { RequestWithContext } from '../middleware/request-id.middleware';
import { AuthorityService } from '../../modules/authority/authority.service';

function actionToErrorCode(action: AuthorityAction): string {
  switch (action) {
    case 'READ':
      return 'AUTHORITY_READ_DENIED';
    case 'WRITE':
      return 'AUTHORITY_WRITE_DENIED';
    case 'EDIT':
      return 'AUTHORITY_EDIT_DENIED';
    case 'DELETE':
      return 'AUTHORITY_DELETE_DENIED';
    default:
      return 'AUTHORITY_DENIED';
  }
}

@Injectable()
export class AuthorityGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authorityService: AuthorityService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rules = this.reflector.getAllAndOverride<RoleAuthorityMap>(
      AUTHORITY_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!rules) {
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

    // Super Admin always holds unconditional authority across all panels.
    if (user.role === UserRole.SUPER_ADMIN) {
      return true;
    }

    const panel = roleToAuthorityPanel(user.role);
    if (!panel) {
      return true;
    }

    const requirement = rules[panel];
    if (!requirement) {
      return true;
    }

    const effective = await this.authorityService.resolveEffectiveAuthorityForUser(
      user.userId,
      user.role as UserRole,
    );
    if (!effective) {
      throw new ForbiddenException({
        code: 'AUTHORITY_DENIED',
        message: getPlainErrorMessage('AUTHORITY_DENIED'),
        userMessage: getPlainErrorMessage('AUTHORITY_DENIED'),
      });
    }

    if ('anyOf' in requirement) {
      const allowed = requirement.anyOf.some((check) => {
        const grant = effective[check.section];
        return grant ? grantAllowsAction(grant, check.action) : false;
      });
      if (!allowed) {
        const primaryAction = requirement.anyOf[0]?.action ?? 'READ';
        const code = actionToErrorCode(primaryAction);
        throw new ForbiddenException({
          code,
          message: getPlainErrorMessage(code),
          userMessage: getPlainErrorMessage(code),
        });
      }
      return true;
    }

    const grant = effective[requirement.section];
    if (!grant || !grantAllowsAction(grant, requirement.action)) {
      const code = actionToErrorCode(requirement.action);
      throw new ForbiddenException({
        code,
        message: getPlainErrorMessage(code),
        userMessage: getPlainErrorMessage(code),
      });
    }

    return true;
  }
}
