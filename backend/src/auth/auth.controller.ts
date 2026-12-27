import { Controller, Post, Get, Delete, Body, Param, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { CurrentUser, AuthUser } from '../common/decorators';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async login(
    @Body()
    body: {
      companySlug: string;
      identifier: string;
      password: string;
      totpCode?: string;
      deviceName?: string;
    },
    @Req() req: Request,
  ) {
    return this.authService.login({
      ...body,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('refresh')
  async refresh(@Body() body: { refreshToken: string }, @Req() req: Request) {
    return this.authService.refresh(body.refreshToken, req.ip);
  }

  @Post('logout')
  @UseGuards(AuthGuard('jwt'))
  async logout(@CurrentUser() user: AuthUser) {
    return this.authService.logout(user.sessionId, user.userId, user.companyId);
  }

  @Get('me')
  @UseGuards(AuthGuard('jwt'))
  async me(@CurrentUser() user: AuthUser) {
    return user;
  }

  @Get('sip-credentials')
  @UseGuards(AuthGuard('jwt'))
  async getSipCredentials(@CurrentUser() user: AuthUser) {
    return this.authService.getMySipCredentials(user.userId);
  }

  @Get('sessions')
  @UseGuards(AuthGuard('jwt'))
  async getSessions(@CurrentUser() user: AuthUser) {
    return this.authService.listSessions(user.userId);
  }

  @Delete('sessions/:id')
  @UseGuards(AuthGuard('jwt'))
  async revokeSession(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.authService.revokeSession(user.userId, id);
  }

  @Post('2fa/setup')
  @UseGuards(AuthGuard('jwt'))
  async setup2fa(@CurrentUser() user: AuthUser) {
    return this.authService.setupTwoFactor(user.userId);
  }

  @Post('2fa/enable')
  @UseGuards(AuthGuard('jwt'))
  async enable2fa(@CurrentUser() user: AuthUser, @Body() body: { code: string }) {
    return this.authService.enableTwoFactor(user.userId, body.code);
  }
}
