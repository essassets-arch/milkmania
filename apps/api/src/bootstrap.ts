import {
  BadRequestException,
  INestApplication,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Response } from 'express';
import helmet from 'helmet';
import { getPlainErrorMessage } from '@milkmania/shared';
import { validateEnv } from './common/config/env';
import type { RequestWithContext } from './common/middleware/request-id.middleware';

const REQUEST_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

function flattenValidationErrors(
  errors: ValidationError[],
  parentPath = '',
): Array<{ field: string; message: string }> {
  const details: Array<{ field: string; message: string }> = [];
  for (const err of errors) {
    const field = parentPath ? `${parentPath}.${err.property}` : err.property;
    if (err.constraints) {
      const firstMsg = Object.values(err.constraints)[0] ?? 'Invalid value.';
      details.push({
        field,
        message: firstMsg.includes('should not exist')
          ? 'This field is not allowed.'
          : firstMsg,
      });
    }
    if (err.children && err.children.length > 0) {
      details.push(...flattenValidationErrors(err.children, field));
    }
  }
  return details;
}

export function configureApp(app: INestApplication): INestApplication {
  const env = validateEnv();
  const expressApp = app.getHttpAdapter().getInstance();

  expressApp.disable('x-powered-by');
  expressApp.set('trust proxy', env.TRUST_PROXY_HOPS);

  app.setGlobalPrefix(env.API_PREFIX);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );
  app.use((req: RequestWithContext, res: Response, next: NextFunction) => {
    const incoming = req.header('x-request-id');
    const requestId =
      incoming && REQUEST_ID_RE.test(incoming) ? incoming : `req_${randomUUID()}`;
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  app.use(cookieParser());
  app.use(
    express.json({
      limit: '64kb',
      verify: (req, _res, buf) => {
        (req as RequestWithContext & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: true, limit: '64kb' }));

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || env.CORS_ORIGINS.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-CSRF-Token',
      'X-Request-Id',
      'Idempotency-Key',
      'X-OH-Portal',
    ],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors: ValidationError[]) => {
        const msg = getPlainErrorMessage('VALIDATION_ERROR');
        return new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: msg,
          userMessage: msg,
          details: flattenValidationErrors(errors),
        });
      },
    }),
  );

  app.enableShutdownHooks();

  return app;
}
