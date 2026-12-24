import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { getPlainErrorMessage } from '@milkmania/shared';
import { getEnv } from '../../../common/config/env';
import {
  getPortalCookieNames,
  resolvePortalScope,
} from '../../../common/constants/auth.constants';
import { PrismaService } from '../../../common/prisma/prisma.service';
import type { AuthenticatedUser } from '../../../common/decorators/current-user.decorator';

export interface AccessTokenPayload {
  sub: string;
  role: string;
  sid: string;
  jti: string;
}

function extractJwtFromRequest(req: Request): string | null {
  const fromBearer = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
  if (fromBearer) {
    return fromBearer;
  }
  const cookieNames = getPortalCookieNames(resolvePortalScope(req));
  const cookieToken = req.cookies?.[cookieNames.accessToken];
  return typeof cookieToken === 'string' && cookieToken.length > 0
    ? cookieToken
    : null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private readonly prisma: PrismaService) {
    const env = getEnv();
    super({
      jwtFromRequest: extractJwtFromRequest,
      ignoreExpiration: false,
      secretOrKey: env.JWT_ACCESS_SECRET,
      algorithms: ['HS256'],
    });
  }

  async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
    if (!payload?.sub || !payload?.sid) {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: getPlainErrorMessage('AUTH_REQUIRED'),
        userMessage: getPlainErrorMessage('AUTH_REQUIRED'),
      });
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid },
      include: {
        user: {
          select: {
            id: true,
            role: true,
            isActive: true,
            deletedAt: true,
            deliveryBoyProfile: {
              select: { id: true, isActive: true, deletedAt: true },
            },
            customerProfile: {
              select: { id: true, deletedAt: true },
            },
            vendorProfile: {
              select: { id: true, isActive: true, deletedAt: true },
            },
            staffRole: {
              select: { id: true, isActive: true },
            },
          },
        },
      },
    });

    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date() ||
      !session.user ||
      !session.user.isActive ||
      session.user.deletedAt !== null
    ) {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: getPlainErrorMessage('AUTH_REQUIRED'),
        userMessage: getPlainErrorMessage('AUTH_REQUIRED'),
      });
    }

    if (
      session.user.role === 'DELIVERY_BOY' &&
      (!session.user.deliveryBoyProfile ||
        !session.user.deliveryBoyProfile.isActive ||
        session.user.deliveryBoyProfile.deletedAt !== null)
    ) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    if (
      session.user.role === 'CONSUMER' &&
      (!session.user.customerProfile ||
        session.user.customerProfile.deletedAt !== null)
    ) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    if (
      session.user.role === 'VENDOR' &&
      (!session.user.vendorProfile ||
        !session.user.vendorProfile.isActive ||
        session.user.vendorProfile.deletedAt !== null)
    ) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    if (
      session.user.role === 'STAFF' &&
      (!session.user.staffRole || !session.user.staffRole.isActive)
    ) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    return {
      userId: session.user.id,
      role: session.user.role,
      sessionId: session.id,
      deliveryBoyProfileId:
        session.user.deliveryBoyProfile &&
        session.user.deliveryBoyProfile.deletedAt === null
          ? session.user.deliveryBoyProfile.id
          : null,
      customerProfileId:
        session.user.customerProfile &&
        session.user.customerProfile.deletedAt === null
          ? session.user.customerProfile.id
          : null,
      vendorProfileId:
        session.user.vendorProfile &&
        session.user.vendorProfile.deletedAt === null
          ? session.user.vendorProfile.id
          : null,
    };
  }
}
