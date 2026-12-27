import {
  Module,
  Controller,
  Get,
  Param,
  Res,
  UseGuards,
  NotFoundException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RoleName } from '@prisma/client';
import { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser, AuthUser, Roles } from '../common/decorators';
import { RolesGuard, TenantIsolationGuard } from '../common/guards';

@Injectable()
export class RecordingRetentionService {
  private readonly logger = new Logger(RecordingRetentionService.name);
  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async purgeExpiredRecordings() {
    const expired = await this.prisma.callRecording.findMany({
      where: { deletedAt: null, retentionUntil: { lt: new Date() } },
    });
    const baseDir = process.env.ASTERISK_RECORDINGS_DIR || './storage/recordings';

    for (const rec of expired) {
      const fullPath = path.resolve(baseDir, rec.filePath);
      if (fullPath.startsWith(path.resolve(baseDir)) && fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
      await this.prisma.callRecording.update({
        where: { id: rec.id },
        data: { deletedAt: new Date() },
      });
    }
    if (expired.length > 0) {
      this.logger.log(`Purged ${expired.length} expired call recordings per retention policy`);
    }
  }
}

@Controller('recordings')
@UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
export class RecordingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Roles(RoleName.COMPANY_ADMIN, RoleName.SUPERVISOR)
  async list(@CurrentUser() user: AuthUser) {
    const recordings = await this.prisma.callRecording.findMany({
      where: { companyId: user.companyId, deletedAt: null },
      include: {
        call: {
          include: {
            agent: { include: { user: { select: { fullName: true, employeeId: true } } } },
            department: true,
            customer: { select: { name: true, mobileNumber: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const totalBytes = recordings.reduce((acc, r) => acc + r.fileSizeBytes, 0);
    return { recordings, totalBytes, count: recordings.length };
  }

  @Get(':id/stream')
  @Roles(RoleName.COMPANY_ADMIN, RoleName.SUPERVISOR)
  async stream(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const rec = await this.prisma.callRecording.findFirst({
      where: { id, companyId: user.companyId, deletedAt: null },
    });
    if (!rec) throw new NotFoundException('Recording not found');

    const baseDir = path.resolve(process.env.ASTERISK_RECORDINGS_DIR || './storage/recordings');
    const fullPath = path.resolve(baseDir, rec.filePath);
    if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath)) {
      throw new NotFoundException('Recording audio file not present on storage volume');
    }

    await this.audit.log({
      companyId: user.companyId,
      userId: user.userId,
      action: 'RECORDING_PLAYED',
      resource: 'CallRecording',
      resourceId: rec.id,
    });

    res.setHeader('Content-Type', rec.format === 'mp3' ? 'audio/mpeg' : 'audio/wav');
    fs.createReadStream(fullPath).pipe(res);
  }

  @Get(':id/download')
  @Roles(RoleName.COMPANY_ADMIN, RoleName.SUPERVISOR)
  async download(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const rec = await this.prisma.callRecording.findFirst({
      where: { id, companyId: user.companyId, deletedAt: null },
    });
    if (!rec) throw new NotFoundException('Recording not found');

    const baseDir = path.resolve(process.env.ASTERISK_RECORDINGS_DIR || './storage/recordings');
    const fullPath = path.resolve(baseDir, rec.filePath);
    if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath)) {
      throw new NotFoundException('Recording audio file not present on storage volume');
    }

    await this.audit.log({
      companyId: user.companyId,
      userId: user.userId,
      action: 'RECORDING_DOWNLOADED',
      resource: 'CallRecording',
      resourceId: rec.id,
    });

    res.download(fullPath, `augnexis-recording-${rec.id}.${rec.format}`);
  }
}

@Module({
  controllers: [RecordingsController],
  providers: [RecordingRetentionService],
})
export class RecordingsModule {}
