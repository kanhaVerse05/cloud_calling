import { Module, Controller, Get, Patch, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RoleName } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, AuthUser, Roles } from '../common/decorators';
import { RolesGuard, TenantIsolationGuard } from '../common/guards';

@Controller('system')
@UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
export class SystemSettingsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('audit-logs')
  @Roles(RoleName.COMPANY_ADMIN)
  async getAuditLogs(@CurrentUser() user: AuthUser) {
    return this.prisma.auditLog.findMany({
      where: { companyId: user.companyId },
      include: { user: { select: { fullName: true, employeeId: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Get('notifications')
  async getNotifications(@CurrentUser() user: AuthUser) {
    return this.prisma.notification.findMany({
      where: {
        companyId: user.companyId,
        OR: [{ userId: user.userId }, { userId: null }],
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  @Patch('notifications/:id/read')
  async markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.prisma.notification.updateMany({
      where: { id, companyId: user.companyId },
      data: { isRead: true },
    });
  }
}

@Module({ controllers: [SystemSettingsController] })
export class SystemSettingsModule {}
