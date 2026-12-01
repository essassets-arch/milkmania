import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { RequestWithContext } from '../middleware/request-id.middleware';
import { PrismaService } from '../prisma/prisma.service';

const BYPASS_PREFIXES = [
  '/api/v1/health',
  '/api/v1/auth',
  '/api/v1/settings',
  '/api/v1/public/catalog',
];

@Injectable()
export class MaintenanceGuard implements CanActivate {
  private cachedMode = false;
  private cachedAt = 0;

  constructor(private readonly prisma: PrismaService) {}

  private async isMaintenanceActive(): Promise<boolean> {
    const now = Date.now();
    if (now - this.cachedAt < 5_000) {
      return this.cachedMode;
    }
    try {
      const rule = await this.prisma.operationalRule.findUnique({
        where: { id: 'default' },
        select: { maintenanceMode: true },
      });
      this.cachedMode = rule?.maintenanceMode ?? false;
      this.cachedAt = now;
    } catch {
      // Do not block traffic if settings lookup transiently fails
    }
    return this.cachedMode;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithContext>();
    const urlPath = (req.originalUrl || req.url || '').split('?')[0] ?? '';

    if (BYPASS_PREFIXES.some((prefix) => urlPath.startsWith(prefix))) {
      return true;
    }

    if (
      req.user &&
      (req.user.role === UserRole.SUPER_ADMIN ||
        req.user.role === UserRole.FINANCE ||
        req.user.role === UserRole.STAFF)
    ) {
      return true;
    }

    if (await this.isMaintenanceActive()) {
      throw new ServiceUnavailableException({
        code: 'MAINTENANCE_MODE',
        message: 'We are currently performing scheduled maintenance. Please check back shortly.',
        userMessage: 'We are currently performing scheduled maintenance. Please check back shortly.',
      });
    }

    return true;
  }
}
