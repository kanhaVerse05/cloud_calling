import { Module, Controller, Get, Post, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RoleName } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, AuthUser, Roles } from '../common/decorators';
import { RolesGuard, TenantIsolationGuard } from '../common/guards';

@Controller('departments')
@UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
export class DepartmentsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return this.prisma.department.findMany({
      where: { companyId: user.companyId },
      include: { _count: { select: { agents: true, queues: true, calls: true } } },
      orderBy: { name: 'asc' },
    });
  }

  @Post()
  @Roles(RoleName.COMPANY_ADMIN)
  async create(
    @CurrentUser() user: AuthUser,
    @Body() body: { name: string; code: string; description?: string; recordingOverride?: boolean | null },
  ) {
    return this.prisma.department.create({
      data: {
        companyId: user.companyId,
        name: body.name,
        code: body.code.toUpperCase().replace(/[^A-Z0-9_]/g, ''),
        description: body.description,
        recordingOverride: body.recordingOverride ?? null,
      },
    });
  }

  @Patch(':id')
  @Roles(RoleName.COMPANY_ADMIN)
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { name?: string; description?: string; recordingOverride?: boolean | null; isActive?: boolean },
  ) {
    return this.prisma.department.updateMany({
      where: { id, companyId: user.companyId },
      data: body,
    });
  }

  @Delete(':id')
  @Roles(RoleName.COMPANY_ADMIN)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.prisma.department.deleteMany({
      where: { id, companyId: user.companyId },
    });
  }
}

@Module({ controllers: [DepartmentsController] })
export class DepartmentsModule {}
