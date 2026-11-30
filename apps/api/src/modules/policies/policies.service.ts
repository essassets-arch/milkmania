import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class PoliciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listAll() {
    const items = await this.prisma.policyDocument.findMany({
      orderBy: { key: 'asc' },
      include: { updatedByUser: { select: { id: true, fullName: true } } },
    });
    return { items };
  }

  async upsert(
    keyRaw: string,
    dto: { title: string; contentMarkdown: string },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const key = keyRaw.trim().toUpperCase();
    return this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.policyDocument.findUnique({ where: { key } });
      const saved = await tx.policyDocument.upsert({
        where: { key },
        update: {
          title: dto.title.trim(),
          contentMarkdown: dto.contentMarkdown.trim(),
          version: (existing?.version ?? 0) + 1,
          updatedByUserId: actor.userId,
        },
        create: {
          key,
          title: dto.title.trim(),
          contentMarkdown: dto.contentMarkdown.trim(),
          version: 1,
          updatedByUserId: actor.userId,
        },
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'POLICY_DOCUMENT_UPDATED',
          entityType: 'PolicyDocument',
          entityId: saved.id,
          after: { key: saved.key, version: saved.version },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
      return saved;
    });
  }
}
