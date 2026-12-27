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
  NotFoundException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { QueueStrategy, RoleName } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProvisioningService } from '../telephony/provisioning.service';
import { AmiService } from '../telephony/ami.service';
import { CurrentUser, AuthUser, Roles } from '../common/decorators';
import { RolesGuard, TenantIsolationGuard } from '../common/guards';

@Controller('queues')
@UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
export class QueuesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly provisioning: ProvisioningService,
    private readonly ami: AmiService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return this.prisma.queue.findMany({
      where: { companyId: user.companyId },
      include: {
        department: true,
        members: {
          include: {
            agent: {
              include: {
                user: { select: { fullName: true, employeeId: true } },
                extension: { select: { number: true } },
              },
            },
          },
        },
      },
      orderBy: { priority: 'asc' },
    });
  }

  @Post()
  @Roles(RoleName.COMPANY_ADMIN, RoleName.SUPERVISOR)
  async create(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      name: string;
      departmentId?: string;
      strategy?: QueueStrategy;
      ringTimeout?: number;
      maxWaitTime?: number;
      maxQueueSize?: number;
      retryInterval?: number;
      wrapUpTime?: number;
      overflowDestination?: string;
      mohClass?: string;
      announcePosition?: boolean;
      callbackEnabled?: boolean;
      priority?: number;
      skipBusyAgents?: boolean;
      agentIds?: string[];
    },
  ) {
    const company = await this.prisma.company.findUnique({ where: { id: user.companyId } });
    const slug = body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const asteriskQueueName = `q-${company?.slug || 'augnexis'}-${slug}`;

    const queue = await this.prisma.queue.create({
      data: {
        companyId: user.companyId,
        departmentId: body.departmentId || null,
        name: body.name,
        asteriskQueueName,
        strategy: body.strategy || QueueStrategy.RINGALL,
        ringTimeout: body.ringTimeout ?? 25,
        maxWaitTime: body.maxWaitTime ?? 300,
        maxQueueSize: body.maxQueueSize ?? 50,
        retryInterval: body.retryInterval ?? 5,
        wrapUpTime: body.wrapUpTime ?? 15,
        overflowDestination: body.overflowDestination,
        mohClass: body.mohClass || 'default',
        announcePosition: body.announcePosition ?? true,
        callbackEnabled: body.callbackEnabled ?? false,
        priority: body.priority ?? 1,
        skipBusyAgents: body.skipBusyAgents ?? true,
      },
    });

    if (body.agentIds?.length) {
      await this.prisma.queueMember.createMany({
        data: body.agentIds.map((agentId) => ({ queueId: queue.id, agentId })),
        skipDuplicates: true,
      });
    }

    await this.provisioning.syncQueues();
    return queue;
  }

  @Patch(':id')
  @Roles(RoleName.COMPANY_ADMIN, RoleName.SUPERVISOR)
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { agentIds?: string[]; [key: string]: any },
  ) {
    const existing = await this.prisma.queue.findFirst({ where: { id, companyId: user.companyId } });
    if (!existing) throw new NotFoundException('Queue not found');

    const { agentIds, ...fields } = body;
    const updated = await this.prisma.queue.update({
      where: { id },
      data: fields,
    });

    if (Array.isArray(agentIds)) {
      await this.prisma.queueMember.deleteMany({ where: { queueId: id } });
      if (agentIds.length > 0) {
        await this.prisma.queueMember.createMany({
          data: agentIds.map((agentId) => ({ queueId: id, agentId })),
          skipDuplicates: true,
        });
      }
    }

    await this.provisioning.syncQueues();
    return updated;
  }

  @Post(':id/members/:agentId/pause')
  @Roles(RoleName.COMPANY_ADMIN, RoleName.SUPERVISOR)
  async pauseMember(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('agentId') agentId: string,
    @Body() body: { paused: boolean; reason?: string },
  ) {
    const queue = await this.prisma.queue.findFirst({ where: { id, companyId: user.companyId } });
    const agent = await this.prisma.agent.findFirst({
      where: { id: agentId, companyId: user.companyId },
      include: { extension: true },
    });
    if (!queue || !agent) throw new NotFoundException('Queue or Agent not found');

    await this.prisma.queueMember.update({
      where: { queueId_agentId: { queueId: id, agentId } },
      data: { paused: body.paused, pauseReason: body.reason },
    });

    if (agent.extension && this.ami.isConnected()) {
      await this.ami
        .queuePause(`PJSIP/${agent.extension.number}`, body.paused, queue.asteriskQueueName, body.reason)
        .catch(() => {});
    }

    return { paused: body.paused };
  }

  @Delete(':id')
  @Roles(RoleName.COMPANY_ADMIN)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.prisma.queue.deleteMany({ where: { id, companyId: user.companyId } });
    await this.provisioning.syncQueues();
    return { deleted: true };
  }
}

@Module({ controllers: [QueuesController] })
export class QueuesModule {}
