import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { Authenticated } from '../../common/decorators/authenticated.decorator';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SkipCsrf } from '../../common/decorators/skip-csrf.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';

class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/\S/, { message: 'Password cannot be blank spaces.' })
  newPassword!: string;
}

class VerifyMfaCodeDto {
  @IsString()
  @MinLength(6)
  @MaxLength(24)
  code!: string;
}

class DisableMfaDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(24)
  code!: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('csrf')
  @Public()
  @RateLimit('skip')
  getCsrfToken(
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const csrfToken = this.authService.issueCsrfCookie(res, req);
    return { csrfToken };
  }

  @Post('login')
  @Public()
  @SkipCsrf()
  @RateLimit('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.login(dto, req, res);
  }

  @Post('register')
  @Public()
  @SkipCsrf()
  @RateLimit('register')
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body() dto: RegisterDto,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.registerConsumer(dto, req, res);
  }

  @Post('refresh')
  @Public()
  @RateLimit('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.refresh(dto, req, res);
  }

  @Post('logout')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.logout(user.userId, user.sessionId, req, res);
  }

  @Post('change-password')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.changePassword(user.userId, user.sessionId, dto, req);
  }

  @Get('me')
  @Authenticated()
  async getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user.userId);
  }

  @Get('session')
  @Public()
  @RateLimit('skip')
  async getOptionalSession(@Req() req: RequestWithContext) {
    return this.authService.getOptionalSession(req);
  }

  @Post('mfa/setup')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE)
  @HttpCode(HttpStatus.OK)
  async setupMfa(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.setupMfa(user.userId, req);
  }

  @Post('mfa/verify-setup')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE)
  @HttpCode(HttpStatus.OK)
  async verifyMfaSetup(
    @Body() dto: VerifyMfaCodeDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.verifyMfaSetup(user.userId, dto.code, req);
  }

  @Post('mfa/disable')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE)
  @HttpCode(HttpStatus.OK)
  async disableMfa(
    @Body() dto: DisableMfaDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.disableMfa(user.userId, dto.currentPassword, dto.code, req);
  }

  @Get('my-data-export')
  @Roles(UserRole.CONSUMER)
  @RateLimit('register')
  async exportMyData(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.exportMyCustomerData(user.userId, req);
  }
}
