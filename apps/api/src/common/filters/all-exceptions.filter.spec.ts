import { type ArgumentsHost, PayloadTooLargeException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { MulterError } from 'multer';
import { BANNED_UI_TERMS } from '@milkmania/shared';
import type { AppLoggerService } from '../logger/app-logger.service';
import { AllExceptionsFilter } from './all-exceptions.filter';

function createHttpHost(method = 'POST', originalUrl = '/api/v1/customers/c1/approve') {
  const statusFn = jest.fn();
  const jsonFn = jest.fn();
  const setHeaderFn = jest.fn();
  const res = {
    status: statusFn.mockImplementation(() => ({ json: jsonFn })),
    setHeader: setHeaderFn,
  };
  const req = {
    method,
    originalUrl,
    requestId: 'req_test_123',
  };

  const host = {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  } as unknown as ArgumentsHost;

  return { host, statusFn, jsonFn };
}

describe('AllExceptionsFilter', () => {
  const logger = {
    warn: jest.fn(),
    error: jest.fn(),
    log: jest.fn(),
  } as unknown as AppLoggerService;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('maps Prisma P2028 transaction timeout to 503 SERVICE_UNAVAILABLE with plain-language message', () => {
    const filter = new AllExceptionsFilter(logger);
    const { host, statusFn, jsonFn } = createHttpHost();
    const err = new Prisma.PrismaClientKnownRequestError(
      'Transaction API error: Unable to start a transaction in the given time.',
      { code: 'P2028', clientVersion: '6.19.3' },
    );

    filter.catch(err, host);

    expect(statusFn).toHaveBeenCalledWith(503);
    expect(jsonFn).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
        requestId: 'req_test_123',
      }),
    );
    const body = jsonFn.mock.calls[0]?.[0] as Record<string, unknown>;
    const msg = String(body.userMessage ?? '');
    expect(msg.length).toBeGreaterThan(5);
    for (const banned of BANNED_UI_TERMS) {
      expect(msg.toLowerCase()).not.toContain(banned.toLowerCase());
    }
    expect(msg).not.toContain('P2028');
  });

  it('maps MulterError LIMIT_FILE_SIZE to 413 UPLOAD_TOO_LARGE and other Multer errors to 400 VALIDATION_ERROR', () => {
    const filter = new AllExceptionsFilter(logger);
    const { host, statusFn, jsonFn } = createHttpHost('POST', '/api/v1/p2p-payments');

    filter.catch(new MulterError('LIMIT_FILE_SIZE', 'screenshot'), host);
    expect(statusFn).toHaveBeenCalledWith(413);
    expect(jsonFn).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 413,
        code: 'UPLOAD_TOO_LARGE',
        requestId: 'req_test_123',
      }),
    );

    jest.clearAllMocks();
    const { host: host2, statusFn: statusFn2, jsonFn: jsonFn2 } = createHttpHost(
      'POST',
      '/api/v1/p2p-payments',
    );
    filter.catch(new MulterError('LIMIT_UNEXPECTED_FILE', 'wrongField'), host2);
    expect(statusFn2).toHaveBeenCalledWith(400);
    expect(jsonFn2).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
      }),
    );

    jest.clearAllMocks();
    const { host: host3, statusFn: statusFn3, jsonFn: jsonFn3 } = createHttpHost(
      'POST',
      '/api/v1/p2p-payments',
    );
    filter.catch(new PayloadTooLargeException('File too large'), host3);
    expect(statusFn3).toHaveBeenCalledWith(413);
    expect(jsonFn3).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 413,
        code: 'UPLOAD_TOO_LARGE',
      }),
    );
  });
});
