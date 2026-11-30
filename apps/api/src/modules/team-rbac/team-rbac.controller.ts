import {
  Body,
  Controller,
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

class ToggleStaffDto {
  @IsBoolean()
  isActive!: boolean;
}

@Controller('team')
@Roles(UserRole.SUPER_ADMIN)
export class TeamRbacController {
  constructor(private readonly teamService: TeamRbacService) {}

  @Get('roles')
  listRoles() {
    return this.teamService.listRoles();
  }

  @Post('roles')
  createRole(
    @Body() dto: CreateRoleDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.teamService.createRole(dto, user, req);
  }

  @Patch('roles/:id')
  updateRole(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.teamService.updateRole(id, dto, user, req);
  }

  @Get('staff')
  listStaff() {
    return this.teamService.listStaffUsers();
  }

  @Post('staff')
  createStaff(
    @Body() dto: CreateStaffDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.teamService.createStaffUser(dto, user, req);
  }

  @Patch('staff/:id')
  toggleStaff(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: ToggleStaffDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.teamService.toggleStaffActive(id, dto.isActive, user, req);
  }
}
