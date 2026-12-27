import { Module, Controller, Get, Patch, Param, Query, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CallStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, AuthUser } from '../common/decorators';
import { RolesGuard, TenantIsolationGuard } from '../common/guards';

@Controller('calls')
@UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
export class CallsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('live')
  async getLiveCalls(@CurrentUser() user: AuthUser) {
    return this.prisma.call.findMany({
      where: {
        companyId: user.companyId,
        status: { in: [CallStatus.RINGING, CallStatus.WAITING, CallStatus.ANSWERED] },
      },
      include: {
        agent: { include: { user: { select: { fullName: true, employeeId: true } }, extension: true } },
        department: true,
        queue: true,
        customer: true,
        recordings: { select: { id: true } },
      },
      orderBy: { startTime: 'desc' },
    });
  }

  @Get('history')
  async getHistory(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: CallStatus,
    @Query('direction') direction?: string,
    @Query('search') search?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit = '50',
  ) {
    const where: any = { companyId: user.companyId };
    if (status) where.status = status;
    if (direction) where.direction = direction;
    if (search) {
      where.OR = [
        { callerNumber: { contains: search } },
        { destinationNumber: { contains: search } },
        { extensionNumber: { contains: search } },
      ];
    }
    if (from || to) {
      where.startTime = {};
      if (from) where.startTime.gte = new Date(from);
      if (to) where.startTime.lte = new Date(to);
    }

    return this.prisma.call.findMany({
      where,
      include: {
        agent: { include: { user: { select: { fullName: true, employeeId: true } } } },
        department: true,
        customer: true,
        disposition: true,
        recordings: { where: { deletedAt: null }, select: { id: true, durationSec: true, format: true } },
        transfers: true,
      },
      orderBy: { startTime: 'desc' },
      take: Math.min(Number(limit) || 50, 200),
    });
  }

  @Get('dispositions')
  async getDispositions(@CurrentUser() user: AuthUser) {
    return this.prisma.callDisposition.findMany({
      where: { companyId: user.companyId },
      orderBy: { name: 'asc' },
    });
  }

  @Patch(':id')
  async updateCallMeta(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { notes?: string; dispositionId?: string; customerId?: string },
  ) {
    return this.prisma.call.updateMany({
      where: { id, companyId: user.companyId },
      data: body,
    });
  }
}

@Module({ controllers: [CallsController] })
export class CallsModule {}
