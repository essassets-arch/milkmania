import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { TeamRbacService } from './team-rbac.service';

class CreateRoleDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsArray()
  @IsString({ each: true })
  permissions!: string[];
}

class UpdateRoleDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

class CreateStaffDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(20)
  phone!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsString()
  @MinLength(8)
  @MaxLength(100)
  password!: string;

  @IsString()
  staffRoleId!: string;
}

class UpdateStaffDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  password?: string;

  @IsOptional()
  @IsString()
  staffRoleId?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

@Controller('team')
@Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
@RequirePermissions('MANAGE_TEAM_ROLES')
export class TeamRbacController {
  constructor(private readonly teamService: TeamRbacService) {}

  @Get('roles')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_team', action: 'READ' },
  })
  listRoles() {
    return this.teamService.listRoles();
  }

  @Post('roles')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_team', action: 'WRITE' },
  })
  createRole(
    @Body() dto: CreateRoleDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.teamService.createRole(dto, user, req);
  }

  @Patch('roles/:id')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_team', action: 'EDIT' },
  })
  updateRole(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.teamService.updateRole(id, dto, user, req);
  }

  @Delete('roles/:id')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_team', action: 'DELETE' },
  })
  deleteRole(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.teamService.deleteRole(id, user, req);
  }

  @Get('staff')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_team', action: 'READ' },
  })
  listStaff() {
    return this.teamService.listStaffUsers();
  }

  @Post('staff')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_team', action: 'WRITE' },
  })
  createStaff(
    @Body() dto: CreateStaffDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.teamService.createStaffUser(dto, user, req);
  }

  @Patch('staff/:id')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_team', action: 'EDIT' },
  })
  updateStaff(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateStaffDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.teamService.updateStaffUser(id, dto, user, req);
  }

  @Delete('staff/:id')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_team', action: 'DELETE' },
  })
  deleteStaff(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.teamService.deleteStaffUser(id, user, req);
  }
}
