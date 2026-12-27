import {
  Module,
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RoleName, TelephonyMode } from '@prisma/client';
import * as net from 'net';
import { PrismaService } from '../prisma/prisma.service';
import { CryptoService } from '../common/crypto.service';
import { AuditService } from '../common/audit.service';
import { ProvisioningService } from '../telephony/provisioning.service';
import { CurrentUser, AuthUser, Roles } from '../common/decorators';
import { RolesGuard, TenantIsolationGuard } from '../common/guards';

@Controller('telecom')
@UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
export class TelecomController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly provisioning: ProvisioningService,
  ) {}

  @Get('overview')
  @Roles(RoleName.COMPANY_ADMIN, RoleName.SUPERVISOR)
  async getOverview(@CurrentUser() user: AuthUser) {
    const [company, trunks, phoneNumbers, inboundRoutes, outboundRoutes] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: user.companyId } }),
      this.prisma.sipTrunk.findMany({
        where: { companyId: user.companyId },
        select: {
          id: true,
          providerName: true,
          trunkName: true,
          sipServer: true,
          port: true,
          transport: true,
          authMethod: true,
          username: true,
          allowedProviderIps: true,
          channelLimit: true,
          codecs: true,
          isActive: true,
          healthStatus: true,
          lastHealthCheckAt: true,
        },
      }),
      this.prisma.phoneNumber.findMany({ where: { companyId: user.companyId } }),
      this.prisma.inboundRoute.findMany({ where: { companyId: user.companyId } }),
      this.prisma.outboundRoute.findMany({
        where: { companyId: user.companyId },
        include: { sipTrunk: { select: { providerName: true, trunkName: true } } },
      }),
    ]);

    return {
      telephonyMode: company?.telephonyMode || TelephonyMode.INTERNAL_TESTING,
      outboundEnabled: company?.outboundEnabled ?? false,
      allowInternational: company?.allowInternational ?? false,
      allowPremiumRate: company?.allowPremiumRate ?? false,
      maxConcurrentCalls: company?.maxConcurrentCalls ?? 50,
      trunks,
      phoneNumbers,
      inboundRoutes,
      outboundRoutes,
    };
  }

  @Patch('mode')
  @Roles(RoleName.COMPANY_ADMIN)
  async setMode(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      telephonyMode: TelephonyMode;
      outboundEnabled?: boolean;
      allowInternational?: boolean;
      allowPremiumRate?: boolean;
    },
  ) {
    if (body.telephonyMode === TelephonyMode.PRODUCTION) {
      const activeTrunks = await this.prisma.sipTrunk.count({
        where: { companyId: user.companyId, isActive: true },
      });
      if (activeTrunks === 0) {
        throw new BadRequestException(
          'Cannot switch to Mode 2 (Production Telephony) without at least one active authorized SIP trunk.',
        );
      }
    }

    const updated = await this.prisma.company.update({
      where: { id: user.companyId },
      data: {
        telephonyMode: body.telephonyMode,
        outboundEnabled:
          body.telephonyMode === TelephonyMode.INTERNAL_TESTING ? false : Boolean(body.outboundEnabled),
        allowInternational: Boolean(body.allowInternational),
        allowPremiumRate: Boolean(body.allowPremiumRate),
      },
    });

    await this.audit.log({
      companyId: user.companyId,
      userId: user.userId,
      action: 'TELECOM_MODE_UPDATED',
      resource: 'Company',
      resourceId: user.companyId,
      metadata: body,
    });
    return updated;
  }

  @Post('trunks')
  @Roles(RoleName.COMPANY_ADMIN)
  async createTrunk(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      providerName: string;
      trunkName: string;
      sipServer: string;
      port?: number;
      transport?: string;
      authMethod?: string;
      username?: string;
      password?: string;
      allowedProviderIps?: string[];
      channelLimit?: number;
      codecs?: string;
      isActive?: boolean;
    },
  ) {
    const trunk = await this.prisma.sipTrunk.create({
      data: {
        companyId: user.companyId,
        providerName: body.providerName,
        trunkName: body.trunkName.toLowerCase().replace(/[^a-z0-9_-]/g, ''),
        sipServer: body.sipServer,
        port: body.port ?? 5060,
        transport: body.transport || 'udp',
        authMethod: body.authMethod || 'USERPASS',
        username: body.username,
        passwordEnc: body.password ? this.crypto.encrypt(body.password) : null,
        allowedProviderIps: body.allowedProviderIps ?? [],
        channelLimit: body.channelLimit ?? 10,
        codecs: body.codecs || 'ulaw,alaw',
        isActive: body.isActive ?? false,
      },
    });

    await this.provisioning.syncSipTrunks();
    await this.audit.log({
      companyId: user.companyId,
      userId: user.userId,
      action: 'SIP_TRUNK_CREATED',
      resource: 'SipTrunk',
      resourceId: trunk.id,
    });
    return { ...trunk, passwordEnc: undefined };
  }

  @Post('trunks/:id/test')
  @Roles(RoleName.COMPANY_ADMIN)
  async testTrunkConnection(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const trunk = await this.prisma.sipTrunk.findFirst({ where: { id, companyId: user.companyId } });
    if (!trunk) throw new BadRequestException('SIP trunk not found');

    const reachable = await new Promise<boolean>((resolve) => {
      const sock = new net.Socket();
      sock.setTimeout(3000);
      sock.connect(trunk.port, trunk.sipServer, () => {
        sock.destroy();
        resolve(true);
      });
      sock.on('error', () => {
        sock.destroy();
        resolve(false);
      });
      sock.on('timeout', () => {
        sock.destroy();
        resolve(false);
      });
    });

    const healthStatus = reachable ? 'HEALTHY' : 'UNREACHABLE';
    await this.prisma.sipTrunk.update({
      where: { id: trunk.id },
      data: { healthStatus, lastHealthCheckAt: new Date() },
    });
    return { trunkId: trunk.id, sipServer: trunk.sipServer, port: trunk.port, healthStatus };
  }

  @Post('phone-numbers')
  @Roles(RoleName.COMPANY_ADMIN)
  async createPhoneNumber(
    @CurrentUser() user: AuthUser,
    @Body() body: { number: string; friendlyName?: string; sipTrunkId?: string; isInternal?: boolean },
  ) {
    return this.prisma.phoneNumber.create({
      data: {
        companyId: user.companyId,
        number: body.number.trim(),
        friendlyName: body.friendlyName,
        sipTrunkId: body.sipTrunkId || null,
        isInternal: body.isInternal ?? false,
      },
    });
  }

  @Post('inbound-routes')
  @Roles(RoleName.COMPANY_ADMIN)
  async createInboundRoute(
    @CurrentUser() user: AuthUser,
    @Body() body: { name: string; didPattern: string; destinationType: string; destinationId: string },
  ) {
    return this.prisma.inboundRoute.create({
      data: {
        companyId: user.companyId,
        name: body.name,
        didPattern: body.didPattern,
        destinationType: body.destinationType,
        destinationId: body.destinationId,
      },
    });
  }

  @Delete('trunks/:id')
  @Roles(RoleName.COMPANY_ADMIN)
  async deleteTrunk(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.prisma.sipTrunk.deleteMany({ where: { id, companyId: user.companyId } });
    await this.provisioning.syncSipTrunks();
    return { deleted: true };
  }
}

@Module({ controllers: [TelecomController] })
export class TelecomModule {}
