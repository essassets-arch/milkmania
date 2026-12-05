import { Controller, Get, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuditService } from './audit.service';
import { ListAuditLogsDto } from './dto/list-audit-logs.dto';

@Controller('audit-logs')
@Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
@RequirePermissions('VIEW_FINANCE')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  async list(@Query() query: ListAuditLogsDto) {
    return this.auditService.list(query);
  }
}
