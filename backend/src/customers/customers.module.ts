import { Module, Controller, Get, Post, Patch, Param, Query, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, AuthUser } from '../common/decorators';
import { RolesGuard, TenantIsolationGuard } from '../common/guards';

@Controller('customers')
@UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
export class CustomersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query('search') search?: string) {
    const where: any = { companyId: user.companyId };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { mobileNumber: { contains: search } },
        { email: { contains: search, mode: 'insensitive' } },
        { customerCompany: { contains: search, mode: 'insensitive' } },
      ];
    }
    return this.prisma.customer.findMany({
      where,
      include: {
        assignedAgent: { include: { user: { select: { fullName: true } } } },
        notes: { orderBy: { createdAt: 'desc' }, take: 5 },
        followUps: { where: { isCompleted: false }, orderBy: { dueAt: 'asc' } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
  }

  /**
   * Used by Incoming Call Popup to automatically identify existing customers by phone number
   */
  @Get('lookup/:phone')
  async lookupByPhone(@CurrentUser() user: AuthUser, @Param('phone') phone: string) {
    const cleanPhone = phone.trim();
    const customer = await this.prisma.customer.findUnique({
      where: { companyId_mobileNumber: { companyId: user.companyId, mobileNumber: cleanPhone } },
      include: {
        assignedAgent: { include: { user: { select: { fullName: true } } } },
        notes: { orderBy: { createdAt: 'desc' }, take: 5 },
        calls: {
          orderBy: { startTime: 'desc' },
          take: 5,
          include: { agent: { include: { user: { select: { fullName: true } } } } },
        },
      },
    });
    return { found: Boolean(customer), customer };
  }

  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      name: string;
      mobileNumber: string;
      email?: string;
      customerCompany?: string;
      address?: string;
      tags?: string[];
      assignedAgentId?: string;
    },
  ) {
    return this.prisma.customer.create({
      data: {
        companyId: user.companyId,
        name: body.name,
        mobileNumber: body.mobileNumber.trim(),
        email: body.email,
        customerCompany: body.customerCompany,
        address: body.address,
        tags: body.tags ?? [],
        assignedAgentId: body.assignedAgentId || null,
      },
    });
  }

  @Patch(':id')
  async update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.prisma.customer.updateMany({
      where: { id, companyId: user.companyId },
      data: body,
    });
  }

  @Post(':id/notes')
  async addNote(
    @CurrentUser() user: AuthUser,
    @Param('id') customerId: string,
    @Body() body: { content: string; callId?: string },
  ) {
    const agent = await this.prisma.agent.findUnique({ where: { userId: user.userId } });
    return this.prisma.customerNote.create({
      data: {
        companyId: user.companyId,
        customerId,
        agentId: agent?.id ?? null,
        callId: body.callId,
        content: body.content,
      },
    });
  }

  @Post(':id/follow-ups')
  async addFollowUp(
    @CurrentUser() user: AuthUser,
    @Param('id') customerId: string,
    @Body() body: { dueAt: string; notes?: string },
  ) {
    const agent = await this.prisma.agent.findUnique({ where: { userId: user.userId } });
    return this.prisma.followUp.create({
      data: {
        companyId: user.companyId,
        customerId,
        agentId: agent?.id ?? null,
        dueAt: new Date(body.dueAt),
        notes: body.notes,
      },
    });
  }
}

@Module({ controllers: [CustomersController] })
export class CustomersModule {}
