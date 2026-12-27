import { Module, Controller, Get, Put, Post, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RoleName } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, AuthUser, Roles } from '../common/decorators';
import { RolesGuard, TenantIsolationGuard } from '../common/guards';

@Controller('business-hours')
@UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
export class BusinessHoursController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async getSchedule(@CurrentUser() user: AuthUser) {
    const [hours, holidays] = await Promise.all([
      this.prisma.businessHour.findMany({
        where: { companyId: user.companyId },
        orderBy: { dayOfWeek: 'asc' },
      }),
      this.prisma.holiday.findMany({
        where: { companyId: user.companyId },
        orderBy: { date: 'asc' },
      }),
    ]);
    return { hours, holidays };
  }

  @Get('status')
  async evaluateNow(@CurrentUser() user: AuthUser) {
    const hours = await this.prisma.businessHour.findMany({ where: { companyId: user.companyId } });
    const tz = hours[0]?.timezone || 'Asia/Kolkata';
    const nowInTz = new Date(new Date().toLocaleString('en-US', { timeZone: tz }));
    const day = nowInTz.getDay();
    const hhmm = `${String(nowInTz.getHours()).padStart(2, '0')}:${String(nowInTz.getMinutes()).padStart(2, '0')}`;

    const todayRule = hours.find((h) => h.dayOfWeek === day);
    if (!todayRule || !todayRule.isOpen) {
      return { isOpen: false, reason: 'Weekly off', timezone: tz, currentTime: hhmm };
    }
    if (todayRule.lunchStart && todayRule.lunchEnd && hhmm >= todayRule.lunchStart && hhmm < todayRule.lunchEnd) {
      return { isOpen: false, reason: 'Lunch break', timezone: tz, currentTime: hhmm };
    }
    const isOpen = hhmm >= todayRule.openTime && hhmm < todayRule.closeTime;
    return {
      isOpen,
      reason: isOpen ? 'Within business hours' : 'After hours',
      timezone: tz,
      currentTime: hhmm,
      afterHoursAction: todayRule.afterHoursAction,
    };
  }

  @Put()
  @Roles(RoleName.COMPANY_ADMIN)
  async saveSchedule(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      hours: Array<{
        dayOfWeek: number;
        isOpen: boolean;
        openTime: string;
        closeTime: string;
        lunchStart?: string | null;
        lunchEnd?: string | null;
        timezone?: string;
        afterHoursAction?: string;
        afterHoursTarget?: string | null;
        emergencyTarget?: string | null;
      }>;
    },
  ) {
    for (const h of body.hours) {
      await this.prisma.businessHour.upsert({
        where: { companyId_dayOfWeek: { companyId: user.companyId, dayOfWeek: h.dayOfWeek } },
        update: {
          isOpen: h.isOpen,
          openTime: h.openTime,
          closeTime: h.closeTime,
          lunchStart: h.lunchStart ?? null,
          lunchEnd: h.lunchEnd ?? null,
          timezone: h.timezone || 'Asia/Kolkata',
          afterHoursAction: h.afterHoursAction || 'ANNOUNCEMENT',
          afterHoursTarget: h.afterHoursTarget ?? null,
          emergencyTarget: h.emergencyTarget ?? null,
        },
        create: {
          companyId: user.companyId,
          dayOfWeek: h.dayOfWeek,
          isOpen: h.isOpen,
          openTime: h.openTime,
          closeTime: h.closeTime,
          lunchStart: h.lunchStart ?? null,
          lunchEnd: h.lunchEnd ?? null,
          timezone: h.timezone || 'Asia/Kolkata',
          afterHoursAction: h.afterHoursAction || 'ANNOUNCEMENT',
          afterHoursTarget: h.afterHoursTarget ?? null,
          emergencyTarget: h.emergencyTarget ?? null,
        },
      });
    }
    return this.getSchedule(user);
  }

  @Post('holidays')
  @Roles(RoleName.COMPANY_ADMIN)
  async addHoliday(
    @CurrentUser() user: AuthUser,
    @Body() body: { name: string; date: string; isRecurring?: boolean; routingAction?: string },
  ) {
    return this.prisma.holiday.create({
      data: {
        companyId: user.companyId,
        name: body.name,
        date: new Date(body.date),
        isRecurring: body.isRecurring ?? false,
        routingAction: body.routingAction || 'ANNOUNCEMENT',
      },
    });
  }

  @Delete('holidays/:id')
  @Roles(RoleName.COMPANY_ADMIN)
  async deleteHoliday(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.prisma.holiday.deleteMany({ where: { id, companyId: user.companyId } });
  }
}

@Module({ controllers: [BusinessHoursController] })
export class BusinessHoursModule {}
