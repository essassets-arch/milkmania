import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { getPlainErrorMessage } from '@milkmania/shared';
import { RateLimitExceededException } from '../exceptions/rate-limit.exception';
import { AppLoggerService } from '../logger/app-logger.service';
import type { RequestWithContext } from '../middleware/request-id.middleware';

function statusToDefaultCode(status: number): string {
  switch (status) {
    case HttpStatus.BAD_REQUEST:
      return 'VALIDATION_ERROR';
    case HttpStatus.UNAUTHORIZED:
      return 'AUTH_REQUIRED';
    case HttpStatus.FORBIDDEN:
      return 'FORBIDDEN';
    case HttpStatus.NOT_FOUND:
      return 'NOT_FOUND';
    case HttpStatus.CONFLICT:
      return 'RESOURCE_CONFLICT';
    case HttpStatus.PAYLOAD_TOO_LARGE:
      return 'PAYLOAD_TOO_LARGE';
    case HttpStatus.TOO_MANY_REQUESTS:
      return 'RATE_LIMITED';
    case HttpStatus.SERVICE_UNAVAILABLE:
      return 'SERVICE_UNAVAILABLE';
    default:
      return 'INTERNAL_ERROR';
  }
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: AppLoggerService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<RequestWithContext>();
    const res = ctx.getResponse<Response>();
    const requestId = req.requestId ?? 'req_unknown';

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = getPlainErrorMessage('INTERNAL_ERROR');
    let details: unknown = undefined;
    let lockoutMeta: Record<string, unknown> | undefined = undefined;

    if (exception instanceof RateLimitExceededException) {
      const { limit, remaining, resetEpochSeconds, retryAfterSeconds } =
        exception.rateLimitMeta;
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.setHeader('X-RateLimit-Limit', String(limit));
      res.setHeader('X-RateLimit-Remaining', String(remaining));
      res.setHeader('X-RateLimit-Reset', String(resetEpochSeconds));
    }

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'object' && body !== null) {
        const obj = body as Record<string, unknown>;
        const isMultipartTooLarge =
          statusCode === HttpStatus.PAYLOAD_TOO_LARGE &&
          typeof obj.code !== 'string' &&
          ((typeof obj.message === 'string' &&
            /file too large/i.test(obj.message)) ||
            (typeof req.headers?.['content-type'] === 'string' &&
              req.headers['content-type']
                .toLowerCase()
                .includes('multipart/form-data')));
        code = isMultipartTooLarge
          ? 'UPLOAD_TOO_LARGE'
          : typeof obj.code === 'string'
            ? obj.code
            : statusToDefaultCode(statusCode);
        if (
          typeof obj.userMessage === 'string' &&
          !/^Cannot\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+/i.test(
            obj.userMessage,
          )
        ) {
          message = obj.userMessage;
        } else {
          message = getPlainErrorMessage(code);
        }
        if (obj.details !== undefined) {
          details = obj.details;
        }
        const meta: Record<string, unknown> = {};
        if (typeof obj.attemptsRemaining === 'number') {
          meta.attemptsRemaining = obj.attemptsRemaining;
        }
        if (typeof obj.maxAttempts === 'number') {
          meta.maxAttempts = obj.maxAttempts;
        }
        if (typeof obj.retryAfterSeconds === 'number') {
          meta.retryAfterSeconds = obj.retryAfterSeconds;
          res.setHeader('Retry-After', String(obj.retryAfterSeconds));
        }
        if (typeof obj.lockedUntil === 'string') {
          meta.lockedUntil = obj.lockedUntil;
        }
        if (typeof obj.lockoutTier === 'number') {
          meta.lockoutTier = obj.lockoutTier;
        }
        if (Object.keys(meta).length > 0) {
          lockoutMeta = meta;
        }
      } else {
        code = statusToDefaultCode(statusCode);
        message = getPlainErrorMessage(code);
      }
    } else if (
      typeof exception === 'object' &&
      exception !== null &&
      (exception as { name?: string }).name === 'MulterError'
    ) {
      const multerErr = exception as { code?: string };
      if (multerErr.code === 'LIMIT_FILE_SIZE') {
        statusCode = HttpStatus.PAYLOAD_TOO_LARGE;
        code = 'UPLOAD_TOO_LARGE';
        message = getPlainErrorMessage('UPLOAD_TOO_LARGE');
      } else {
        statusCode = HttpStatus.BAD_REQUEST;
        code = 'VALIDATION_ERROR';
        message = getPlainErrorMessage('VALIDATION_ERROR');
      }
    } else if (
      typeof exception === 'object' &&
      exception !== null &&
      ((exception as { type?: string }).type === 'entity.too.large' ||
        (exception as { status?: number }).status === HttpStatus.PAYLOAD_TOO_LARGE ||
        (exception as { statusCode?: number }).statusCode ===
          HttpStatus.PAYLOAD_TOO_LARGE ||
        (exception as Error).name === 'PayloadTooLargeError')
    ) {
      statusCode = HttpStatus.PAYLOAD_TOO_LARGE;
      code = 'PAYLOAD_TOO_LARGE';
      message = getPlainErrorMessage(
        'PAYLOAD_TOO_LARGE',
        'The submitted request is too large. Please shorten it and try again.',
      );
    } else if (
      exception instanceof SyntaxError &&
      ((exception as { type?: string }).type === 'entity.parse.failed' ||
        (exception as { status?: number }).status === HttpStatus.BAD_REQUEST)
    ) {
      statusCode = HttpStatus.BAD_REQUEST;
      code = 'VALIDATION_ERROR';
      message = getPlainErrorMessage('VALIDATION_ERROR');
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        statusCode = HttpStatus.CONFLICT;
        code = 'RESOURCE_CONFLICT';
        message = getPlainErrorMessage('RESOURCE_CONFLICT');
      } else if (exception.code === 'P2025') {
        statusCode = HttpStatus.NOT_FOUND;
        code = 'NOT_FOUND';
        message = getPlainErrorMessage('NOT_FOUND');
      } else if (exception.code === 'P2003') {
        statusCode = HttpStatus.BAD_REQUEST;
        code = 'INVALID_REFERENCE';
        message = getPlainErrorMessage('INVALID_REFERENCE');
      } else if (exception.code === 'P2028') {
        statusCode = HttpStatus.SERVICE_UNAVAILABLE;
        code = 'SERVICE_UNAVAILABLE';
        message = getPlainErrorMessage('SERVICE_UNAVAILABLE');
        this.logger.warn(
          `Prisma transaction timeout P2028 on ${req.method} ${req.originalUrl}`,
          'AllExceptionsFilter',
        );
      } else {
        this.logger.error(
          `Prisma error ${exception.code} on ${req.method} ${req.originalUrl}`,
          exception.stack,
          'AllExceptionsFilter',
        );
      }
    } else if (exception instanceof Error) {
      this.logger.error(
        `Unhandled error on ${req.method} ${req.originalUrl}: ${exception.message}`,
        exception.stack,
        'AllExceptionsFilter',
      );
    } else {
      this.logger.error(
        `Unknown error on ${req.method} ${req.originalUrl}`,
        undefined,
        'AllExceptionsFilter',
      );
    }

    const payload: Record<string, unknown> = {
      statusCode,
      code,
      message,
      userMessage: message,
      requestId,
    };
    if (details !== undefined) {
      payload.details = details;
    }
    if (lockoutMeta !== undefined) {
      Object.assign(payload, lockoutMeta);
    }

    res.status(statusCode).json(payload);
  }
}
