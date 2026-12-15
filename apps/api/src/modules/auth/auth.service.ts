import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import {
  getPlainErrorMessage,
  roleToAuthorityPanel,
  type AuthorityPanel,
  type EffectiveAuthorityMap,
} from '@milkmania/shared';
import { getEnv } from '../../common/config/env';
import {
  ARGON2_OPTIONS,
  DUMMY_ARGON2_HASH,
  getPortalCookieNames,
  resolvePortalScope,
} from '../../common/constants/auth.constants';
import { PrismaService } from '../../common/prisma/prisma.service';
import { LoginLockoutService } from '../../common/redis/login-lockout.service';
import { RedisService } from '../../common/redis/redis.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { normalizeIdentifier, normalizePhone } from '../../common/utils/phone.util';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { AuditService } from '../audit/audit.service';
import { AuthorityService } from '../authority/authority.service';
import { ZonesService } from '../zones/zones.service';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import type { RefreshDto } from './dto/refresh.dto';

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function createRefreshTokenSecret(): string {
  return randomBytes(48).toString('base64url');
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly redis: RedisService,
    private readonly loginLockout: LoginLockoutService,
    private readonly audit: AuditService,
    private readonly authorityService: AuthorityService,
    private readonly zonesService: ZonesService,
  ) {}

  private toSafeUser(user: {
    id: string;
    role: UserRole;
    fullName: string;
    email: string | null;
    phone: string;
    isActive: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
    deliveryBoyProfile?: {
      id: string;
      employeeCode: string | null;
      vehicleType: string | null;
      vehicleNumber: string | null;
      isActive: boolean;
    } | null;
    customerProfile?: {
      id: string;
      addressLine: string;
      landmark: string | null;
      pincode?: string | null;
      latitude: number | null;
      longitude: number | null;
      approvalStatus: string;
      zoneId: string | null;
      assignedDeliveryBoyId: string | null;
      balanceMinor: number;
    } | null;
    vendorProfile?: {
      id: string;
      companyName: string;
      contactPhone: string;
      ratePerLitreMinor: number;
      isActive: boolean;
    } | null;
    staffRole?: {
      id: string;
      name: string;
      isActive: boolean;
      permissions: string[];
    } | null;
    effectiveAuthority?: EffectiveAuthorityMap | null;
    authorityPanel?: AuthorityPanel | null;
  }) {
    return {
      id: user.id,
      role: user.role,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      deliveryBoyProfile: user.deliveryBoyProfile ?? null,
      customerProfile: user.customerProfile ?? null,
      vendorProfile: user.vendorProfile ?? null,
      staffRole: user.staffRole ?? null,
      authorityPanel:
        user.authorityPanel !== undefined
          ? user.authorityPanel
          : roleToAuthorityPanel(user.role),
      effectiveAuthority: user.effectiveAuthority ?? null,
    };
  }

  private async attachAuthority<
    T extends {
      id: string;
      role: UserRole;
      staffRole?: { isActive: boolean; permissions: string[] } | null;
    },
  >(
    user: T,
  ): Promise<
    T & {
      effectiveAuthority: EffectiveAuthorityMap | null;
      authorityPanel: AuthorityPanel | null;
    }
  > {
    const authorityPanel = roleToAuthorityPanel(user.role);
    const effectiveAuthority = authorityPanel
      ? await this.authorityService.resolveEffectiveAuthorityForUser(
          user.id,
          user.role,
          user.role === UserRole.STAFF
            ? user.staffRole?.isActive
              ? user.staffRole.permissions
              : []
            : undefined,
        )
      : null;
    return { ...user, authorityPanel, effectiveAuthority };
  }

  private signAccessToken(userId: string, role: UserRole, sessionId: string): string {
    const env = getEnv();
    return this.jwtService.sign(
      {
        sub: userId,
        role,
        sid: sessionId,
        type: 'access',
        jti: randomUUID(),
      },
      {
        secret: env.JWT_ACCESS_SECRET,
        expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      },
    );
  }

  issueCsrfCookie(res: Response, req?: Request): string {
    const env = getEnv();
    const cookieNames = getPortalCookieNames(resolvePortalScope(req));
    const rawToken = randomBytes(24).toString('base64url');
    const sig = createHmac('sha256', env.CSRF_SECRET)
      .update(rawToken)
      .digest('base64url');

    res.cookie(cookieNames.csrfToken, `${rawToken}.${sig}`, {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: 'lax',
      path: '/',
      maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    });
    return rawToken;
  }

  private setAuthCookies(
    res: Response,
    accessToken: string,
    refreshToken: string,
    req?: Request,
  ): string {
    const env = getEnv();
    const cookieNames = getPortalCookieNames(resolvePortalScope(req));
    res.cookie(cookieNames.accessToken, accessToken, {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: 'lax',
      path: '/',
      maxAge: env.ACCESS_TOKEN_TTL_SECONDS * 1000,
    });

    res.cookie(cookieNames.refreshToken, refreshToken, {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: 'lax',
      path: `/${env.API_PREFIX}/auth`,
      maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    });

    return this.issueCsrfCookie(res, req);
  }

  clearAuthCookies(res: Response, req?: Request): void {
    const env = getEnv();
    const cookieNames = getPortalCookieNames(resolvePortalScope(req));
    res.clearCookie(cookieNames.accessToken, {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: 'lax',
      path: '/',
    });
    res.clearCookie(cookieNames.refreshToken, {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: 'lax',
      path: `/${env.API_PREFIX}/auth`,
    });
    res.clearCookie(cookieNames.csrfToken, {
      httpOnly: true,
      secure: env.COOKIE_SECURE,
      sameSite: 'lax',
      path: '/',
    });
  }

  async login(dto: LoginDto, req: RequestWithContext, res: Response) {
    const env = getEnv();
    const ip = getTrustedClientIp(req);
    const userAgent = req.header('user-agent') ?? null;
    const norm = normalizeIdentifier(dto.identifier);
    const clientType = dto.clientType ?? 'mobile';

    await this.loginLockout.assertNotLocked('password', ip, norm.value);

    const user = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        ...(norm.type === 'email'
          ? { email: { equals: norm.value, mode: 'insensitive' } }
          : { phone: norm.value }),
      },
      include: {
        deliveryBoyProfile: {
          select: {
            id: true,
            employeeCode: true,
            vehicleType: true,
            vehicleNumber: true,
            isActive: true,
            deletedAt: true,
          },
        },
        customerProfile: {
          select: {
            id: true,
            addressLine: true,
            landmark: true,
            pincode: true,
            latitude: true,
            longitude: true,
            approvalStatus: true,
            zoneId: true,
            assignedDeliveryBoyId: true,
            balanceMinor: true,
            deletedAt: true,
          },
        },
        vendorProfile: {
          select: {
            id: true,
            companyName: true,
            contactPhone: true,
            ratePerLitreMinor: true,
            isActive: true,
            deletedAt: true,
          },
        },
        staffRole: {
          select: {
            id: true,
            name: true,
            isActive: true,
            permissions: true,
          },
        },
      },
    });

    if (!user) {
      await argon2.verify(DUMMY_ARGON2_HASH, dto.password).catch(() => false);
      const lockout = await this.loginLockout.recordFailure('password', ip, norm.value);
      await this.penalizeLoginFailure(ip, norm.value);
      await this.audit.log({
        action: lockout.locked ? 'AUTH_LOGIN_LOCKED' : 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        metadata: {
          reason: 'unknown_identifier',
          identifierType: norm.type,
          attemptsRemaining: lockout.attemptsRemaining,
          lockoutTier: lockout.lockoutTier,
        },
        ipAddress: ip,
        userAgent,
        requestId: req.requestId,
      });
      if (lockout.locked) {
        const msg = this.loginLockout.formatLockedMessage(lockout.retryAfterSeconds);
        throw new HttpException(
          {
            code: 'LOGIN_LOCKED',
            message: msg,
            userMessage: msg,
            retryAfterSeconds: lockout.retryAfterSeconds,
            lockedUntil: lockout.lockedUntil,
            lockoutTier: lockout.lockoutTier,
            attemptsRemaining: 0,
            maxAttempts: lockout.maxAttempts,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const warnMsg = this.loginLockout.formatRemainingWarning(
        'password',
        lockout.attemptsRemaining,
        lockout.nextLockMinutes,
      );
      throw new UnauthorizedException({
        code: 'AUTH_INVALID_CREDENTIALS',
        message: warnMsg,
        userMessage: warnMsg,
        attemptsRemaining: lockout.attemptsRemaining,
        maxAttempts: lockout.maxAttempts,
        lockoutTier: lockout.lockoutTier,
      });
    }

    const validPassword = await argon2.verify(user.passwordHash, dto.password);
    if (!validPassword) {
      const lockout = await this.loginLockout.recordFailure('password', ip, norm.value);
      await this.penalizeLoginFailure(ip, norm.value);
      await this.prisma.user
        .update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: { increment: 1 },
            ...(lockout.locked && lockout.lockedUntil
              ? { lockedUntil: new Date(lockout.lockedUntil) }
              : {}),
          },
        })
        .catch(() => undefined);
      await this.audit.log({
        actorUserId: user.id,
        actorRole: user.role,
        action: lockout.locked ? 'AUTH_LOGIN_LOCKED' : 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        metadata: {
          reason: 'password_mismatch',
          attemptsRemaining: lockout.attemptsRemaining,
          lockoutTier: lockout.lockoutTier,
        },
        ipAddress: ip,
        userAgent,
        requestId: req.requestId,
      });
      if (lockout.locked) {
        const msg = this.loginLockout.formatLockedMessage(lockout.retryAfterSeconds);
        throw new HttpException(
          {
            code: 'LOGIN_LOCKED',
            message: msg,
            userMessage: msg,
            retryAfterSeconds: lockout.retryAfterSeconds,
            lockedUntil: lockout.lockedUntil,
            lockoutTier: lockout.lockoutTier,
            attemptsRemaining: 0,
            maxAttempts: lockout.maxAttempts,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const warnMsg = this.loginLockout.formatRemainingWarning(
        'password',
        lockout.attemptsRemaining,
        lockout.nextLockMinutes,
      );
      throw new UnauthorizedException({
        code: 'AUTH_INVALID_CREDENTIALS',
        message: warnMsg,
        userMessage: warnMsg,
        attemptsRemaining: lockout.attemptsRemaining,
        maxAttempts: lockout.maxAttempts,
        lockoutTier: lockout.lockoutTier,
      });
    }

    if (
      !user.isActive ||
      (user.role === UserRole.DELIVERY_BOY &&
        (!user.deliveryBoyProfile ||
          !user.deliveryBoyProfile.isActive ||
          user.deliveryBoyProfile.deletedAt !== null)) ||
      (user.role === UserRole.CONSUMER &&
        (!user.customerProfile || user.customerProfile.deletedAt !== null)) ||
      (user.role === UserRole.VENDOR &&
        (!user.vendorProfile ||
          !user.vendorProfile.isActive ||
          user.vendorProfile.deletedAt !== null)) ||
      (user.role === UserRole.STAFF &&
        (!user.staffRole || !user.staffRole.isActive))
    ) {
      await this.audit.log({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'AUTH_LOGIN_BLOCKED_INACTIVE',
        entityType: 'User',
        entityId: user.id,
        ipAddress: ip,
        userAgent,
        requestId: req.requestId,
      });
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    await this.clearLoginFailures(ip, norm.value);
    await this.loginLockout.reset('password', ip, norm.value);

    const rawRefreshToken = createRefreshTokenSecret();
    const refreshHash = sha256Hex(rawRefreshToken);
    const familyId = randomUUID();
    const expiresAt = new Date(
      Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    const session = await this.prisma.runInTransaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date(), failedLoginAttempts: 0, lockedUntil: null },
      });

      const createdSession = await tx.userSession.create({
        data: {
          userId: user.id,
          familyId,
          refreshTokenHash: refreshHash,
          clientType,
          userAgent,
          ipAddress: ip,
          expiresAt,
        },
      });

      await this.audit.log(
        {
          actorUserId: user.id,
          actorRole: user.role,
          action: 'AUTH_LOGIN_SUCCESS',
          entityType: 'UserSession',
          entityId: createdSession.id,
          metadata: { clientType },
          ipAddress: ip,
          userAgent,
          requestId: req.requestId,
        },
        tx,
      );

      return createdSession;
    });

    const accessToken = this.signAccessToken(user.id, user.role, session.id);
    const safeUser = this.toSafeUser(await this.attachAuthority(user));

    if (clientType === 'web') {
      const csrfToken = this.setAuthCookies(res, accessToken, rawRefreshToken, req);
      return { user: safeUser, csrfToken };
    }

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      user: safeUser,
    };
  }

  async issueSessionForUserId(
    userId: string,
    clientType: 'web' | 'mobile',
    req: RequestWithContext,
    res: Response,
  ) {
    const env = getEnv();
    const ip = getTrustedClientIp(req);
    const userAgent = req.header('user-agent') ?? null;

    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: {
        deliveryBoyProfile: {
          select: {
            id: true,
            employeeCode: true,
            vehicleType: true,
            vehicleNumber: true,
            isActive: true,
          },
        },
        customerProfile: {
          select: {
            id: true,
            addressLine: true,
            landmark: true,
            pincode: true,
            latitude: true,
            longitude: true,
            approvalStatus: true,
            zoneId: true,
            assignedDeliveryBoyId: true,
            balanceMinor: true,
          },
        },
        vendorProfile: {
          select: {
            id: true,
            companyName: true,
            contactPhone: true,
            ratePerLitreMinor: true,
            isActive: true,
          },
        },
      },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const rawRefreshToken = randomBytes(48).toString('base64url');
    const refreshHash = createHash('sha256').update(rawRefreshToken).digest('hex');
    const familyId = randomUUID();
    const expiresAt = new Date(
      Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    const session = await this.prisma.runInTransaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date(), failedLoginAttempts: 0, lockedUntil: null },
      });

      const createdSession = await tx.userSession.create({
        data: {
          userId: user.id,
          familyId,
          refreshTokenHash: refreshHash,
          clientType,
          userAgent,
          ipAddress: ip,
          expiresAt,
        },
      });

      await this.audit.log(
        {
          actorUserId: user.id,
          actorRole: user.role,
          action: 'AUTH_OTP_LOGIN_SUCCESS',
          entityType: 'UserSession',
          entityId: createdSession.id,
          metadata: { clientType },
          ipAddress: ip,
          userAgent,
          requestId: req.requestId,
        },
        tx,
      );

      return createdSession;
    });

    const accessToken = this.signAccessToken(user.id, user.role, session.id);
    const safeUser = this.toSafeUser(await this.attachAuthority(user));

    if (clientType === 'web') {
      const csrfToken = this.setAuthCookies(res, accessToken, rawRefreshToken, req);
      return { user: safeUser, csrfToken };
    }

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      user: safeUser,
    };
  }

  async registerConsumer(dto: RegisterDto, req: RequestWithContext, res: Response) {
    const env = getEnv();
    const ip = getTrustedClientIp(req);
    const userAgent = req.header('user-agent') ?? null;
    const fullName = (dto.fullName ?? dto.name ?? '').trim();
    const addressLine = (dto.addressLine ?? dto.address ?? '').trim();

    if (fullName.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter your full name.',
        userMessage: 'Please enter your full name.',
        details: [{ field: 'name', message: 'Please enter at least 2 characters.' }],
      });
    }
    if (addressLine.length < 5) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter your delivery address.',
        userMessage: 'Please enter your delivery address.',
        details: [{ field: 'address', message: 'Please enter your full address.' }],
      });
    }

    const hasLat = typeof dto.latitude === 'number' && Number.isFinite(dto.latitude);
    const hasLng = typeof dto.longitude === 'number' && Number.isFinite(dto.longitude);
    if (
      hasLat !== hasLng ||
      (dto.latitude !== undefined && dto.latitude !== null && !hasLat) ||
      (dto.longitude !== undefined && dto.longitude !== null && !hasLng)
    ) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please pin your location on the map with both coordinates.',
        userMessage: 'Please pin your location on the map.',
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
    const clientType = dto.clientType ?? 'mobile';

    const existing = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { phone },
          ...(email ? [{ email: { equals: email, mode: 'insensitive' as const } }] : []),
        ],
      },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException({
        code: 'RESOURCE_CONFLICT',
        message: getPlainErrorMessage('RESOURCE_CONFLICT'),
        userMessage: getPlainErrorMessage('RESOURCE_CONFLICT'),
      });
    }

    const passwordHash = await argon2.hash(dto.password, ARGON2_OPTIONS);
    const rawRefreshToken = createRefreshTokenSecret();
    const refreshHash = sha256Hex(rawRefreshToken);
    const familyId = randomUUID();
    const expiresAt = new Date(
      Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    const result = await this.prisma.runInTransaction(async (tx) => {
      let matchedZoneId: string | null = null;
      let matchedDeliveryBoyId: string | null = null;

      if (hasLat && hasLng) {
        const zone = await this.zonesService.findZoneForCoordinates(
          dto.latitude!,
          dto.longitude!,
          tx,
        );
        if (zone) {
          matchedZoneId = zone.zoneId;
          matchedDeliveryBoyId = zone.assignedDeliveryBoyId;
        }
      }

      const cleanPincode = dto.pincode?.trim() || null;
      if (!matchedZoneId && cleanPincode) {
        const zoneByPin = await this.zonesService.findZoneForPincode(
          cleanPincode,
          tx,
        );
        if (zoneByPin) {
          matchedZoneId = zoneByPin.zoneId;
          matchedDeliveryBoyId = zoneByPin.assignedDeliveryBoyId;
        }
      }

      const createdUser = await tx.user.create({
        data: {
          role: UserRole.CONSUMER,
          fullName,
          phone,
          email,
          passwordHash,
          isActive: true,
          lastLoginAt: new Date(),
        },
      });

      const customerProfile = await tx.customerProfile.create({
        data: {
          userId: createdUser.id,
          addressLine,
          landmark: dto.landmark?.trim() || null,
          pincode: cleanPincode,
          latitude: dto.latitude ?? null,
          longitude: dto.longitude ?? null,
          approvalStatus: 'APPROVED',
          submissionSource: 'SELF_REGISTERED',
          approvedAt: new Date(),
          zoneId: matchedZoneId,
          assignedDeliveryBoyId: matchedDeliveryBoyId,
        },
      });

      const session = await tx.userSession.create({
        data: {
          userId: createdUser.id,
          familyId,
          refreshTokenHash: refreshHash,
          clientType,
          userAgent,
          ipAddress: ip,
          expiresAt,
        },
      });

      await this.audit.log(
        {
          actorUserId: createdUser.id,
          actorRole: UserRole.CONSUMER,
          action: 'CONSUMER_REGISTERED',
          entityType: 'CustomerProfile',
          entityId: customerProfile.id,
          after: {
            fullName,
            phone,
            email,
            zoneId: matchedZoneId,
            assignedDeliveryBoyId: matchedDeliveryBoyId,
          },
          ipAddress: ip,
          userAgent,
          requestId: req.requestId,
        },
        tx,
      );

      return { createdUser, customerProfile, session };
    });

    const accessToken = this.signAccessToken(
      result.createdUser.id,
      UserRole.CONSUMER,
      result.session.id,
    );
    const safeUser = this.toSafeUser({
      ...result.createdUser,
      customerProfile: result.customerProfile,
      deliveryBoyProfile: null,
    });

    if (clientType === 'web') {
      const csrfToken = this.setAuthCookies(res, accessToken, rawRefreshToken, req);
      return { user: safeUser, csrfToken };
    }

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      user: safeUser,
    };
  }

  private async revokeRefreshFamilyOnReuse(
    session: {
      id: string;
      userId: string;
      familyId: string;
      user: { role: UserRole };
    },
    ip: string,
    userAgent: string | null,
    req: RequestWithContext,
    res: Response,
    usedCookie: boolean,
    metadataExtra: Record<string, unknown> = {},
  ): Promise<never> {
    const now = new Date();
    await this.prisma.runInTransaction(async (tx) => {
      await tx.userSession.updateMany({
        where: { familyId: session.familyId, revokedAt: null },
        data: { revokedAt: now, revokeReason: 'REFRESH_REUSE_DETECTED' },
      });
      await this.audit.log(
        {
          actorUserId: session.userId,
          actorRole: session.user.role,
          action: 'AUTH_REFRESH_REUSE_DETECTED',
          entityType: 'UserSession',
          entityId: session.id,
          metadata: { familyId: session.familyId, ...metadataExtra },
          ipAddress: ip,
          userAgent,
          requestId: req.requestId,
        },
        tx,
      );
    });
    if (usedCookie) {
      this.clearAuthCookies(res, req);
    }
    throw new UnauthorizedException({
      code: 'TOKEN_REUSED',
      message: getPlainErrorMessage('TOKEN_REUSED'),
      userMessage: getPlainErrorMessage('TOKEN_REUSED'),
    });
  }

  async refresh(dto: RefreshDto, req: RequestWithContext, res: Response) {
    const env = getEnv();
    const ip = getTrustedClientIp(req);
    const userAgent = req.header('user-agent') ?? null;

    const cookieNames = getPortalCookieNames(resolvePortalScope(req));
    const cookieRefresh = req.cookies?.[cookieNames.refreshToken];
    const usedCookie = typeof cookieRefresh === 'string' && cookieRefresh.length > 0 && !dto.refreshToken;
    const rawRefreshToken = dto.refreshToken || cookieRefresh;

    if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
      throw new UnauthorizedException({
        code: 'AUTH_INVALID_REFRESH',
        message: getPlainErrorMessage('AUTH_INVALID_REFRESH'),
        userMessage: getPlainErrorMessage('AUTH_INVALID_REFRESH'),
      });
    }

    const tokenHash = sha256Hex(rawRefreshToken);
    const session = await this.prisma.userSession.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: {
        user: {
          include: {
            deliveryBoyProfile: {
              select: {
                id: true,
                employeeCode: true,
                vehicleType: true,
                vehicleNumber: true,
                isActive: true,
                deletedAt: true,
              },
            },
            customerProfile: {
              select: {
                id: true,
                addressLine: true,
                landmark: true,
                pincode: true,
                latitude: true,
                longitude: true,
                approvalStatus: true,
                zoneId: true,
                assignedDeliveryBoyId: true,
                balanceMinor: true,
                deletedAt: true,
              },
            },
            vendorProfile: {
              select: {
                id: true,
                companyName: true,
                contactPhone: true,
                ratePerLitreMinor: true,
                isActive: true,
                deletedAt: true,
              },
            },
            staffRole: {
              select: {
                id: true,
                name: true,
                isActive: true,
                permissions: true,
              },
            },
          },
        },
      },
    });

    if (!session) {
      throw new UnauthorizedException({
        code: 'AUTH_INVALID_REFRESH',
        message: getPlainErrorMessage('AUTH_INVALID_REFRESH'),
        userMessage: getPlainErrorMessage('AUTH_INVALID_REFRESH'),
      });
    }

    const now = new Date();
    if (session.revokedAt !== null || session.replacedById !== null) {
      return this.revokeRefreshFamilyOnReuse(
        session,
        ip,
        userAgent,
        req,
        res,
        usedCookie,
      );
    }

    if (
      session.expiresAt <= now ||
      !session.user.isActive ||
      session.user.deletedAt !== null ||
      (session.user.role === UserRole.DELIVERY_BOY &&
        (!session.user.deliveryBoyProfile ||
          !session.user.deliveryBoyProfile.isActive ||
          session.user.deliveryBoyProfile.deletedAt !== null)) ||
      (session.user.role === UserRole.CONSUMER &&
        (!session.user.customerProfile ||
          session.user.customerProfile.deletedAt !== null)) ||
      (session.user.role === UserRole.VENDOR &&
        (!session.user.vendorProfile ||
          !session.user.vendorProfile.isActive ||
          session.user.vendorProfile.deletedAt !== null)) ||
      (session.user.role === UserRole.STAFF &&
        (!session.user.staffRole || !session.user.staffRole.isActive))
    ) {
      if (usedCookie) {
        this.clearAuthCookies(res, req);
      }
      throw new UnauthorizedException({
        code: 'AUTH_INVALID_REFRESH',
        message: getPlainErrorMessage('AUTH_INVALID_REFRESH'),
        userMessage: getPlainErrorMessage('AUTH_INVALID_REFRESH'),
      });
    }

    const newRawRefreshToken = createRefreshTokenSecret();
    const newRefreshHash = sha256Hex(newRawRefreshToken);
    const newExpiresAt = new Date(
      Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    const rotationResult = await this.prisma.runInTransaction(async (tx) => {
      const rotated = await tx.userSession.updateMany({
        where: { id: session.id, revokedAt: null, replacedById: null },
        data: {
          revokedAt: now,
          lastUsedAt: now,
          revokeReason: 'ROTATED',
        },
      });

      if (rotated.count === 0) {
        await tx.userSession.updateMany({
          where: { familyId: session.familyId, revokedAt: null },
          data: { revokedAt: now, revokeReason: 'REFRESH_REUSE_DETECTED' },
        });
        await this.audit.log(
          {
            actorUserId: session.userId,
            actorRole: session.user.role,
            action: 'AUTH_REFRESH_REUSE_DETECTED',
            entityType: 'UserSession',
            entityId: session.id,
            metadata: { familyId: session.familyId, race: true },
            ipAddress: ip,
            userAgent,
            requestId: req.requestId,
          },
          tx,
        );
        return { outcome: 'REUSE_DETECTED' as const };
      }

      const created = await tx.userSession.create({
        data: {
          userId: session.userId,
          familyId: session.familyId,
          refreshTokenHash: newRefreshHash,
          clientType: session.clientType,
          userAgent,
          ipAddress: ip,
          expiresAt: newExpiresAt,
        },
      });

      await tx.userSession.update({
        where: { id: session.id },
        data: { replacedById: created.id },
      });

      return { outcome: 'ROTATED' as const, session: created };
    });

    if (rotationResult.outcome === 'REUSE_DETECTED') {
      if (usedCookie) {
        this.clearAuthCookies(res, req);
      }
      throw new UnauthorizedException({
        code: 'TOKEN_REUSED',
        message: getPlainErrorMessage('TOKEN_REUSED'),
        userMessage: getPlainErrorMessage('TOKEN_REUSED'),
      });
    }

    const newSession = rotationResult.session;

    const accessToken = this.signAccessToken(
      session.userId,
      session.user.role,
      newSession.id,
    );
    const safeUser = this.toSafeUser(await this.attachAuthority(session.user));

    if (session.clientType === 'web' || usedCookie) {
      const csrfToken = this.setAuthCookies(res, accessToken, newRawRefreshToken, req);
      return { user: safeUser, csrfToken };
    }

    return {
      accessToken,
      refreshToken: newRawRefreshToken,
      user: safeUser,
    };
  }

  async logout(
    userId: string,
    sessionId: string,
    req: RequestWithContext,
    res: Response,
  ) {
    const ip = getTrustedClientIp(req);
    const userAgent = req.header('user-agent') ?? null;
    const now = new Date();

    await this.prisma.runInTransaction(async (tx) => {
      await tx.userSession.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: now, revokeReason: 'USER_LOGOUT' },
      });

      await this.audit.log(
        {
          actorUserId: userId,
          actorRole: req.user?.role as UserRole | undefined,
          action: 'AUTH_LOGOUT',
          entityType: 'UserSession',
          entityId: sessionId,
          ipAddress: ip,
          userAgent,
          requestId: req.requestId,
        },
        tx,
      );
    });

    this.clearAuthCookies(res, req);
    return { ok: true };
  }

  async changePassword(
    userId: string,
    sessionId: string,
    dto: { currentPassword: string; newPassword: string },
    req: RequestWithContext,
  ) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null, isActive: true },
      select: { id: true, role: true, passwordHash: true },
    });
    if (!user) {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: getPlainErrorMessage('AUTH_REQUIRED'),
        userMessage: getPlainErrorMessage('AUTH_REQUIRED'),
      });
    }

    const valid = await argon2.verify(user.passwordHash, dto.currentPassword);
    if (!valid) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Current password is incorrect.',
        userMessage: 'Your current password is incorrect. Please check and try again.',
      });
    }

    if (dto.newPassword.trim().length < 8) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'New password must be at least 8 characters.',
        userMessage: 'New password must be at least 8 characters long.',
      });
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'New password must be different from your current password.',
        userMessage: 'Please choose a new password different from your current password.',
      });
    }

    const newHash = await argon2.hash(dto.newPassword, ARGON2_OPTIONS);
    const now = new Date();
    await this.prisma.runInTransaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash: newHash },
      });
      await tx.userSession.updateMany({
        where: { userId, id: { not: sessionId }, revokedAt: null },
        data: { revokedAt: now, revokeReason: 'PASSWORD_CHANGED' },
      });
      await this.audit.log(
        {
          actorUserId: userId,
          actorRole: user.role,
          action: 'AUTH_PASSWORD_CHANGED',
          entityType: 'User',
          entityId: userId,
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });

    return { ok: true, message: 'Password updated successfully.' };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: {
        deliveryBoyProfile: {
          select: {
            id: true,
            employeeCode: true,
            vehicleType: true,
            vehicleNumber: true,
            isActive: true,
          },
        },
        customerProfile: {
          select: {
            id: true,
            addressLine: true,
            landmark: true,
            pincode: true,
            latitude: true,
            longitude: true,
            approvalStatus: true,
            zoneId: true,
            assignedDeliveryBoyId: true,
            balanceMinor: true,
            deletedAt: true,
          },
        },
        vendorProfile: {
          select: {
            id: true,
            companyName: true,
            contactPhone: true,
            ratePerLitreMinor: true,
            isActive: true,
            deletedAt: true,
          },
        },
        staffRole: {
          select: {
            id: true,
            name: true,
            isActive: true,
            permissions: true,
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: getPlainErrorMessage('AUTH_REQUIRED'),
        userMessage: getPlainErrorMessage('AUTH_REQUIRED'),
      });
    }

    return { user: this.toSafeUser(await this.attachAuthority(user)) };
  }

  async getOptionalSession(req: Request): Promise<{ user: ReturnType<AuthService['toSafeUser']> | null }> {
    const cookieNames = getPortalCookieNames(resolvePortalScope(req));
    const cookieToken =
      typeof req.cookies?.[cookieNames.accessToken] === 'string'
        ? (req.cookies[cookieNames.accessToken] as string)
        : undefined;
    const authHeader = req.header('authorization');
    const bearerToken =
      authHeader && authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : undefined;
    const token = bearerToken || cookieToken;
    if (!token) {
      return { user: null };
    }

    try {
      const env = getEnv();
      const payload = await this.jwtService.verifyAsync<{
        sub?: string;
        sid?: string;
        type?: string;
      }>(token, {
        secret: env.JWT_ACCESS_SECRET,
        algorithms: ['HS256'],
      });
      if (!payload?.sub || !payload?.sid || (payload.type && payload.type !== 'access')) {
        return { user: null };
      }

      const session = await this.prisma.userSession.findFirst({
        where: {
          id: payload.sid,
          userId: payload.sub,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      });
      if (!session) {
        return { user: null };
      }

      const me = await this.getMe(payload.sub);
      return me;
    } catch {
      return { user: null };
    }
  }

  private async penalizeLoginFailure(ip: string, normIdent: string): Promise<void> {
    await this.redis.consumeLoginFailure(ip, normIdent);
  }

  private async clearLoginFailures(ip: string, normIdent: string): Promise<void> {
    await this.redis.resetLoginFailure(ip, normIdent);
  }
}
