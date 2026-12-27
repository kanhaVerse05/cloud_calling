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
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AgentStatus, ExtensionType, RoleName } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { CryptoService } from '../common/crypto.service';
import { AuditService } from '../common/audit.service';
import { ProvisioningService } from '../telephony/provisioning.service';
import { AmiService } from '../telephony/ami.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CurrentUser, AuthUser, Roles } from '../common/decorators';
import { RolesGuard, TenantIsolationGuard } from '../common/guards';

@Controller('agents')
@UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
export class AgentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly provisioning: ProvisioningService,
    private readonly ami: AmiService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return this.prisma.agent.findMany({
      where: { companyId: user.companyId },
      include: {
        user: {
          select: {
            id: true,
            employeeId: true,
            fullName: true,
            email: true,
            mobileNumber: true,
            designation: true,
            isActive: true,
            profileImageUrl: true,
            role: { select: { name: true } },
          },
        },
        department: true,
        extension: {
          include: {
            sipEndpoint: {
              select: {
                endpointName: true,
                authUsername: true,
                webrtcEnabled: true,
                contactStatus: true,
                registeredIp: true,
                lastRegisteredAt: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  @Get('extensions')
  async listExtensions(@CurrentUser() user: AuthUser) {
    return this.prisma.extension.findMany({
      where: { companyId: user.companyId },
      include: {
        sipEndpoint: {
          select: {
            endpointName: true,
            authUsername: true,
            webrtcEnabled: true,
            transport: true,
            codecs: true,
            contactStatus: true,
            registeredIp: true,
            lastRegisteredAt: true,
          },
        },
        agent: {
          include: {
            user: { select: { fullName: true, employeeId: true } },
            department: { select: { name: true } },
          },
        },
      },
      orderBy: { number: 'asc' },
    });
  }

  @Post()
  @Roles(RoleName.COMPANY_ADMIN)
  async createAgent(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      employeeId: string;
      fullName: string;
      email: string;
      mobileNumber?: string;
      departmentId?: string;
      designation?: string;
      extensionNumber: string;
      password: string;
      role?: RoleName;
      reportingManagerId?: string;
    },
  ) {
    if (!/^[0-9]{3,6}$/.test(body.extensionNumber)) {
      throw new BadRequestException('Extension number must be 3-6 digits');
    }

    const cleanEmployeeId = body.employeeId.trim();
    const cleanEmail = body.email.toLowerCase().trim();
    const cleanExt = body.extensionNumber.trim();

    const [existingEmp, existingEmail, existingExt] = await Promise.all([
      this.prisma.user.findUnique({
        where: { companyId_employeeId: { companyId: user.companyId, employeeId: cleanEmployeeId } },
      }),
      this.prisma.user.findUnique({
        where: { companyId_email: { companyId: user.companyId, email: cleanEmail } },
      }),
      this.prisma.extension.findUnique({
        where: { companyId_number: { companyId: user.companyId, number: cleanExt } },
      }),
    ]);

    if (existingEmp) {
      throw new ConflictException(
        `Employee ID "${cleanEmployeeId}" already exists. Use a unique ID (e.g. EMP106).`,
      );
    }
    if (existingEmail) {
      throw new ConflictException(`Email "${cleanEmail}" is already registered in this company.`);
    }
    if (existingExt) {
      throw new ConflictException(`Extension "${cleanExt}" is already assigned.`);
    }

    const roleName = body.role || RoleName.AGENT;
    const role = await this.prisma.role.findUnique({ where: { name: roleName } });
    if (!role) throw new BadRequestException('Invalid role');

    const passwordHash = await argon2.hash(body.password, { type: argon2.argon2id });
    const sipSecret = this.crypto.generateSipSecret(20);

    const agent = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          companyId: user.companyId,
          roleId: role.id,
          employeeId: cleanEmployeeId,
          fullName: body.fullName.trim(),
          email: cleanEmail,
          mobileNumber: body.mobileNumber,
          designation: body.designation,
          passwordHash,
        },
      });

      const extension = await tx.extension.create({
        data: {
          companyId: user.companyId,
          number: cleanExt,
          displayName: body.fullName.trim(),
          type: ExtensionType.AGENT,
        },
      });

      await tx.sipEndpoint.create({
        data: {
          companyId: user.companyId,
          extensionId: extension.id,
          endpointName: cleanExt,
          authUsername: cleanExt,
          authPasswordEnc: this.crypto.encrypt(sipSecret),
          webrtcEnabled: true,
        },
      });

      return tx.agent.create({
        data: {
          companyId: user.companyId,
          userId: createdUser.id,
          departmentId: body.departmentId || null,
          extensionId: extension.id,
          reportingManagerId: body.reportingManagerId || null,
          status: AgentStatus.OFFLINE,
          sipRegistered: false,
        },
        include: { user: true, extension: true, department: true },
      });
    });

    await this.provisioning.syncPjsipEndpoints().catch(() => {});
    await this.audit.log({
      companyId: user.companyId,
      userId: user.userId,
      action: 'AGENT_PROVISIONED',
      resource: 'Agent',
      resourceId: agent.id,
      metadata: { extensionNumber: cleanExt },
    });

    return agent;
  }

  /**
   * Strict Device-Registered Availability Gate:
   * An agent CANNOT transition to AVAILABLE unless their SIP device is registered!
   */
  @Patch(':id/status')
  async updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: AgentStatus; reason?: string },
  ) {
    const agent = await this.prisma.agent.findFirst({
      where: { id, companyId: user.companyId },
      include: { extension: true },
    });
    if (!agent) throw new NotFoundException('Agent not found');

    if (body.status === AgentStatus.AVAILABLE && !agent.sipRegistered) {
      throw new BadRequestException(
        'Cannot mark agent as Available: WebRTC/SIP calling device is not registered with Asterisk.',
      );
    }

    const now = new Date();
    const durationSec = Math.floor((now.getTime() - agent.lastStateChangeAt.getTime()) / 1000);

    const updated = await this.prisma.agent.update({
      where: { id: agent.id },
      data: {
        status: body.status,
        lastStateChangeAt: now,
      },
    });

    await this.prisma.agentStatusHistory.create({
      data: {
        agentId: agent.id,
        fromStatus: agent.status,
        toStatus: body.status,
        reason: body.reason || 'Manual agent toggle',
        durationSec,
      },
    });

    // Sync pause state with Asterisk native queues
    if (agent.extension && this.ami.isConnected()) {
      const shouldPause =
        body.status === AgentStatus.BREAK ||
        body.status === AgentStatus.ACW ||
        body.status === AgentStatus.OFFLINE;
      await this.ami
        .queuePause(`PJSIP/${agent.extension.number}`, shouldPause, undefined, body.status)
        .catch(() => {});
    }

    this.realtime.emitToCompany(user.companyId, 'agent:status_changed', {
      agentId: agent.id,
      status: body.status,
      sipRegistered: agent.sipRegistered,
      updatedAt: now.toISOString(),
    });

    return updated;
  }

  @Delete(':id')
  @Roles(RoleName.COMPANY_ADMIN)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const agent = await this.prisma.agent.findFirst({
      where: { id, companyId: user.companyId },
    });
    if (!agent) throw new NotFoundException('Agent not found');

    await this.prisma.user.update({
      where: { id: agent.userId },
      data: { isActive: false },
    });
    if (agent.extensionId) {
      await this.prisma.extension.update({
        where: { id: agent.extensionId },
        data: { isActive: false },
      });
    }
    await this.provisioning.syncPjsipEndpoints();
    return { deactivated: true };
  }
}

@Module({ controllers: [AgentsController] })
export class AgentsModule {}
