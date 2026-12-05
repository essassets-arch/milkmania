import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getPlainErrorMessage } from '@milkmania/shared';
import { getEnv } from '../config/env';
import { getPortalCookieNames, resolvePortalScope } from '../constants/auth.constants';
import { SKIP_CSRF_KEY } from '../decorators/skip-csrf.decorator';
import type { RequestWithContext } from '../middleware/request-id.middleware';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestWithContext>();
    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      return true;
    }

    const skipCsrf = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skipCsrf) {
      return true;
    }

    // Mobile / explicit Bearer clients do not use browser cookies for auth.
    if (req.authTransport === 'bearer') {
      return true;
    }

    const cookieNames = getPortalCookieNames(resolvePortalScope(req));
    const hasAuthCookie = Boolean(
      req.cookies?.[cookieNames.accessToken] ||
        req.cookies?.[cookieNames.refreshToken] ||
        req.authTransport === 'cookie',
    );
    if (!hasAuthCookie) {
      return true;
    }

    const env = getEnv();
    const origin = req.header('origin');
    if (origin && !env.CORS_ORIGINS.includes(origin)) {
      throw new ForbiddenException({
        code: 'CSRF_INVALID',
        message: getPlainErrorMessage('CSRF_INVALID'),
        userMessage: getPlainErrorMessage('CSRF_INVALID'),
      });
    }

    const headerToken = req.header('x-csrf-token');
    const cookieVal = req.cookies?.[cookieNames.csrfToken];
    if (
      typeof headerToken !== 'string' ||
      typeof cookieVal !== 'string' ||
      !headerToken ||
      !cookieVal
    ) {
      throw new ForbiddenException({
        code: 'CSRF_INVALID',
        message: getPlainErrorMessage('CSRF_INVALID'),
        userMessage: getPlainErrorMessage('CSRF_INVALID'),
      });
    }

    const dotIdx = cookieVal.indexOf('.');
    if (dotIdx <= 0) {
      throw new ForbiddenException({
        code: 'CSRF_INVALID',
        message: getPlainErrorMessage('CSRF_INVALID'),
        userMessage: getPlainErrorMessage('CSRF_INVALID'),
      });
    }

    const rawCookieToken = cookieVal.slice(0, dotIdx);
    const cookieSig = cookieVal.slice(dotIdx + 1);
    const expectedSig = createHmac('sha256', env.CSRF_SECRET)
      .update(rawCookieToken)
      .digest('base64url');

    if (
      !safeCompareStrings(cookieSig, expectedSig) ||
      !safeCompareStrings(headerToken, rawCookieToken)
    ) {
      throw new ForbiddenException({
        code: 'CSRF_INVALID',
        message: getPlainErrorMessage('CSRF_INVALID'),
        userMessage: getPlainErrorMessage('CSRF_INVALID'),
      });
    }

    return true;
  }
}
