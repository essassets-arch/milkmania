import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

export const DEFAULT_TX_OPTIONS = {
  maxWait: 10000,
  timeout: 15000,
} as const;

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  runInTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: {
      maxWait?: number;
      timeout?: number;
      isolationLevel?: Prisma.TransactionIsolationLevel;
    },
  ): Promise<T> {
    return this.$transaction(fn, {
      maxWait: options?.maxWait ?? DEFAULT_TX_OPTIONS.maxWait,
      timeout: options?.timeout ?? DEFAULT_TX_OPTIONS.timeout,
      ...(options?.isolationLevel
        ? { isolationLevel: options.isolationLevel }
        : {}),
    });
  }
}
