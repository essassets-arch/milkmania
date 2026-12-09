import { Injectable, NestMiddleware } from '@nestjs/common';
import type { UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AppLoggerService } from '../logger/app-logger.service';
import { getTrustedClientIp } from '../utils/ip.util';

const REQUEST_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export interface RequestWithContext extends Request {
  requestId?: string;
  authTransport?: 'bearer' | 'cookie';
  user?: {
    userId: string;
    role: UserRole;
    sessionId: string;
    deliveryBoyProfileId?: string | null;
    customerProfileId?: string | null;
    vendorProfileId?: string | null;
  };
}

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  constructor(private readonly logger: AppLoggerService) {}

  use(req: RequestWithContext, res: Response, next: NextFunction) {
    const incoming = req.header('x-request-id');
    const requestId =
      req.requestId ??
      (incoming && REQUEST_ID_RE.test(incoming) ? incoming : `req_${randomUUID()}`);

    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('Cache-Control', 'private, no-store');

    const start = Date.now();
    res.on('finish', () => {
      if (process.env.NODE_ENV === 'test') {
        return;
      }
      this.logger.logHttp({
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - start,
        userId: req.user?.userId ?? null,
        ip: getTrustedClientIp(req),
      });
    });

    next();
  }
}
