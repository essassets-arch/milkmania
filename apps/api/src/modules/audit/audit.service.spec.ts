import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from './audit.service';

describe('AuditService.list', () => {
  it('expands YYYY-MM-DD fromDate and toDate into full IST day UTC bounds', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const prisma = {
      auditLog: { findMany, count },
    } as unknown as PrismaService;

    const service = new AuditService(prisma);
    await service.list({
      page: 1,
      limit: 25,
      sortOrder: 'desc',
      sortBy: 'createdAt',
      fromDate: '2026-11-29',
      toDate: '2026-11-29',
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          createdAt: {
            gte: new Date('2026-11-29T00:00:00.000+05:30'),
            lte: new Date('2026-11-29T23:59:59.999+05:30'),
          },
        }),
      }),
    );
  });

  it('rejects inverted date range (fromDate > toDate) with BadRequestException INVALID_DATE_RANGE', async () => {
    const prisma = {
      auditLog: { findMany: jest.fn(), count: jest.fn() },
    } as unknown as PrismaService;

    const service = new AuditService(prisma);
    let thrown: unknown;
    try {
      await service.list({
        page: 1,
        limit: 25,
        sortOrder: 'desc',
        sortBy: 'createdAt',
        fromDate: '2026-12-10',
        toDate: '2026-12-01',
      });
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(BadRequestException);
    const body = (thrown as BadRequestException).getResponse() as Record<string, unknown>;
    expect(body.code).toBe('INVALID_DATE_RANGE');
  });
});
