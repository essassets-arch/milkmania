import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { getPlainErrorMessage } from '@milkmania/shared';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { getPortalCookieNames, resolvePortalScope } from '../constants/auth.constants';
import type { RequestWithContext } from '../middleware/request-id.middleware';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  override canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const req = context.switchToHttp().getRequest<RequestWithContext>();
    const cookieNames = getPortalCookieNames(resolvePortalScope(req));
    const authHeader = req.header('authorization');
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      req.authTransport = 'bearer';
    } else if (req.cookies?.[cookieNames.accessToken]) {
      req.authTransport = 'cookie';
    }

    return super.canActivate(context);
  }

  override handleRequest<TUser = unknown>(
    err: unknown,
    user: TUser,
  ): TUser {
    if (err || !user) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: getPlainErrorMessage('AUTH_REQUIRED'),
        userMessage: getPlainErrorMessage('AUTH_REQUIRED'),
      });
    }
    return user;
  }
}
