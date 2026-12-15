import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { IsString, MaxLength, MinLength } from 'class-validator';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PoliciesService } from './policies.service';

class UpsertPolicyDto {
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  title!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(15000)
  contentMarkdown!: string;
}

@Controller('policies')
export class PoliciesController {
  constructor(private readonly policiesService: PoliciesService) {}

  @Get('public')
  @Public()
  listPublic() {
    return this.policiesService.listAll();
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_POLICY_CMS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_policies', action: 'READ' },
  })
  listAdmin() {
    return this.policiesService.listAll();
  }

  @Put(':key')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_POLICY_CMS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_policies', action: 'EDIT' },
  })
  upsert(
    @Param('key') key: string,
    @Body() dto: UpsertPolicyDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.policiesService.upsert(key, dto, user, req);
  }
}
