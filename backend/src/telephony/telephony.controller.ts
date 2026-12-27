import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RoleName } from '@prisma/client';
import { AmiService } from './ami.service';
import { AriService } from './ari.service';
import { ProvisioningService } from './provisioning.service';
import { RedisService } from '../redis/redis.service';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, AuthUser, Roles } from '../common/decorators';
import { RolesGuard, TenantIsolationGuard } from '../common/guards';

@Controller('telephony')
export class TelephonyController {
  constructor(
    private readonly ami: AmiService,
    private readonly ari: AriService,
    private readonly provisioning: ProvisioningService,
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('health')
  async getHealth() {
    const ariOnline = await this.ari.ping();
    return {
      status: 'ok',
      asteriskAmi: this.ami.isConnected(),
      asteriskAri: ariOnline,
      redis: this.redis.isConnected(),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('channels')
  @UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
  @Roles(RoleName.COMPANY_ADMIN, RoleName.SUPERVISOR)
  async getChannels() {
    return this.ari.getActiveChannels();
  }

  @Post('originate')
  @UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
  async originateCall(
    @CurrentUser() user: AuthUser,
    @Body() body: { fromExtension: string; destination: string },
  ) {
    const dest = (body.destination || '').trim();
    if (!/^[0-9+*#]{2,20}$/.test(dest)) {
      throw new BadRequestException('Invalid destination number');
    }

    const company = await this.prisma.company.findUnique({ where: { id: user.companyId } });
    if (!company) throw new ForbiddenException('Company not found');

    const isInternal = /^[12][0-9]{2,3}$/.test(dest);
    if (!isInternal) {
      if (company.telephonyMode === 'INTERNAL_TESTING' || !company.outboundEnabled) {
        throw new ForbiddenException(
          'External PSTN outbound calling is disabled in Mode 1 (Internal Testing). Configure an authorized SIP trunk first.',
        );
      }
      if ((dest.startsWith('00') || dest.startsWith('+')) && !company.allowInternational) {
        throw new ForbiddenException('International dialing is blocked by company security policy');
      }
      if (dest.startsWith('1900') && !company.allowPremiumRate) {
        throw new ForbiddenException('Premium-rate dialing is blocked by company security policy');
      }
    }

    // Check concurrent call limit
    const activeCount = await this.prisma.call.count({
      where: { companyId: user.companyId, status: { in: ['RINGING', 'WAITING', 'ANSWERED'] } },
    });
    if (activeCount >= company.maxConcurrentCalls) {
      throw new ForbiddenException('Company concurrent call limit reached');
    }

    return this.ami.originate({
      channel: `PJSIP/${body.fromExtension}`,
      exten: dest,
      context: 'augnexis-internal',
      callerId: `"${user.employeeId}" <${body.fromExtension}>`,
    });
  }

  @Post('transfer')
  @UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
  async transfer(
    @Body() body: { channel: string; targetExtension: string; type: 'BLIND' | 'ATTENDED' },
  ) {
    if (!/^[0-9]{2,15}$/.test(body.targetExtension)) {
      throw new BadRequestException('Invalid target extension');
    }
    if (body.type === 'ATTENDED') {
      return this.ami.atxfer(body.channel, body.targetExtension);
    }
    return this.ami.redirect(body.channel, body.targetExtension);
  }

  @Post('hangup')
  @UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
  async hangup(@Body() body: { channel: string }) {
    return this.ami.hangup(body.channel);
  }

  @Post('sync')
  @UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
  @Roles(RoleName.COMPANY_ADMIN)
  async syncAllConfigs() {
    const [pjsip, queues, trunks] = await Promise.all([
      this.provisioning.syncPjsipEndpoints(),
      this.provisioning.syncQueues(),
      this.provisioning.syncSipTrunks(),
    ]);
    return { pjsip, queues, trunks };
  }
}
