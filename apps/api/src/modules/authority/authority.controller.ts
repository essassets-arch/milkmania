import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { AuthorityService } from './authority.service';
import {
  BulkAuthorityUpdateDto,
  CreateFinanceUserDto,
  ListPanelAuthorityQueryDto,
  UpdateFinanceUserDto,
} from './dto/authority.dto';

@Controller('authority')
@Roles(UserRole.SUPER_ADMIN)
export class AuthorityController {
  constructor(private readonly authorityService: AuthorityService) {}

  @Get('overview')
  getOverview() {
    return this.authorityService.getOverview();
  }

  @Get('panels/:panel')
  getPanelMatrix(
    @Param('panel') panel: string,
    @Query() query: ListPanelAuthorityQueryDto,
  ) {
    return this.authorityService.getPanelMatrix(panel, query);
  }

  @Put('panels/:panel')
  updatePanelPolicy(
    @Param('panel') panel: string,
    @Body() dto: BulkAuthorityUpdateDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.authorityService.updatePanelPolicy(panel, dto.updates, user, req);
  }

  @Get('users/:userId')
  getPersonAuthority(@Param('userId', ParseEntityIdPipe) userId: string) {
    return this.authorityService.getPersonAuthority(userId);
  }

  @Put('users/:userId')
  updatePersonAuthority(
    @Param('userId', ParseEntityIdPipe) userId: string,
    @Body() dto: BulkAuthorityUpdateDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.authorityService.updatePersonAuthority(
      userId,
      dto.updates,
      user,
      req,
    );
  }

  @Delete('users/:userId/overrides')
  resetPersonAuthority(
    @Param('userId', ParseEntityIdPipe) userId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.authorityService.resetPersonAuthority(userId, user, req);
  }

  @Post('finance-users')
  createFinanceUser(
    @Body() dto: CreateFinanceUserDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.authorityService.createFinanceUser(dto, user, req);
  }

  @Patch('finance-users/:userId')
  updateFinanceUser(
    @Param('userId', ParseEntityIdPipe) userId: string,
    @Body() dto: UpdateFinanceUserDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.authorityService.updateFinanceUser(userId, dto, user, req);
  }
}
