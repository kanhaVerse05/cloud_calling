import { Module, Controller, Get, Post, Patch, Param, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CompanyStatus, RoleName, TelephonyMode } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser, AuthUser, Roles } from '../common/decorators';
import { RolesGuard } from '../common/guards';

@Controller('companies')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class CompaniesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Roles(RoleName.SUPER_ADMIN)
  async listAll() {
    return this.prisma.company.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { users: true, agents: true, queues: true, calls: true } },
      },
    });
  }

  @Get('current')
  async getCurrent(@CurrentUser() user: AuthUser) {
    return this.prisma.company.findUnique({ where: { id: user.companyId } });
  }

  @Post()
  @Roles(RoleName.SUPER_ADMIN)
  async create(
    @CurrentUser() user: AuthUser,
    @Body() body: { name: string; slug: string; domain?: string; maxConcurrentCalls?: number },
  ) {
    const company = await this.prisma.company.create({
      data: {
        name: body.name,
        slug: body.slug.toLowerCase().replace(/[^a-z0-9-]/g, ''),
        domain: body.domain,
        maxConcurrentCalls: body.maxConcurrentCalls ?? 50,
      },
    });
    await this.audit.log({
      companyId: company.id,
      userId: user.userId,
      action: 'COMPANY_CREATED',
      resource: 'Company',
      resourceId: company.id,
    });
    return company;
  }

  @Patch(':id/status')
  @Roles(RoleName.SUPER_ADMIN)
  async updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: CompanyStatus },
  ) {
    const updated = await this.prisma.company.update({
      where: { id },
      data: { status: body.status },
    });
    await this.audit.log({
      companyId: id,
      userId: user.userId,
      action: `COMPANY_${body.status}`,
      resource: 'Company',
      resourceId: id,
    });
    return updated;
  }

  @Patch('current/settings')
  @Roles(RoleName.COMPANY_ADMIN)
  async updateSettings(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      timezone?: string;
      recordingEnabled?: boolean;
      recordingAnnounce?: boolean;
      recordingRetention?: number;
      telephonyMode?: TelephonyMode;
      outboundEnabled?: boolean;
      allowInternational?: boolean;
      allowPremiumRate?: boolean;
    },
  ) {
    return this.prisma.company.update({
      where: { id: user.companyId },
      data: body,
    });
  }
}

@Module({ controllers: [CompaniesController] })
export class CompaniesModule {}
