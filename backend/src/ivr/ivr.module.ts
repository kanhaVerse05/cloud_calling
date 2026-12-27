import {
  Module,
  Controller,
  Get,
  Post,
  Put,
  Param,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { IvrNodeType, RoleName } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { execFile } from 'child_process';
import { PrismaService } from '../prisma/prisma.service';
import { IvrCompilerService } from '../telephony/ivr-compiler.service';
import { ProvisioningService } from '../telephony/provisioning.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser, AuthUser, Roles } from '../common/decorators';
import { RolesGuard, TenantIsolationGuard } from '../common/guards';

@Controller('ivr')
@UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
export class IvrController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly compiler: IvrCompilerService,
    private readonly provisioning: ProvisioningService,
    private readonly audit: AuditService,
  ) {}

  @Get('flows')
  async listFlows(@CurrentUser() user: AuthUser) {
    return this.prisma.ivrFlow.findMany({
      where: { companyId: user.companyId },
      include: {
        nodes: true,
        connections: true,
        versions: { orderBy: { versionNumber: 'desc' }, take: 10 },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('flows')
  @Roles(RoleName.COMPANY_ADMIN)
  async createFlow(
    @CurrentUser() user: AuthUser,
    @Body() body: { name: string; description?: string; extensionNumber: string; timeoutSec?: number; maxRetries?: number },
  ) {
    return this.prisma.ivrFlow.create({
      data: {
        companyId: user.companyId,
        name: body.name,
        description: body.description,
        extensionNumber: body.extensionNumber,
        timeoutSec: body.timeoutSec ?? 10,
        maxRetries: body.maxRetries ?? 3,
      },
    });
  }

  @Put('flows/:id/draft')
  @Roles(RoleName.COMPANY_ADMIN)
  async saveDraft(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      timeoutSec?: number;
      maxRetries?: number;
      nodes: Array<{ nodeKey: string; type: IvrNodeType; label: string; positionX: number; positionY: number; config: any }>;
      edges: Array<{ edgeKey: string; sourceNode: string; targetNode: string; sourceHandle?: string; label?: string }>;
    },
  ) {
    const flow = await this.prisma.ivrFlow.findFirst({ where: { id, companyId: user.companyId } });
    if (!flow) throw new NotFoundException('IVR flow not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.ivrFlow.update({
        where: { id },
        data: {
          name: body.name ?? flow.name,
          timeoutSec: body.timeoutSec ?? flow.timeoutSec,
          maxRetries: body.maxRetries ?? flow.maxRetries,
        },
      });
      await tx.ivrNode.deleteMany({ where: { ivrFlowId: id } });
      await tx.ivrConnection.deleteMany({ where: { ivrFlowId: id } });

      if (body.nodes?.length) {
        await tx.ivrNode.createMany({
          data: body.nodes.map((n) => ({
            ivrFlowId: id,
            nodeKey: n.nodeKey,
            type: n.type,
            label: n.label,
            positionX: n.positionX,
            positionY: n.positionY,
            config: n.config ?? {},
          })),
        });
      }
      if (body.edges?.length) {
        await tx.ivrConnection.createMany({
          data: body.edges.map((e) => ({
            ivrFlowId: id,
            edgeKey: e.edgeKey,
            sourceNode: e.sourceNode,
            targetNode: e.targetNode,
            sourceHandle: e.sourceHandle ?? null,
            label: e.label ?? null,
          })),
        });
      }
    });

    return this.prisma.ivrFlow.findUnique({
      where: { id },
      include: { nodes: true, connections: true },
    });
  }

  @Post('flows/:id/publish')
  @Roles(RoleName.COMPANY_ADMIN)
  async publishFlow(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const flow = await this.prisma.ivrFlow.findFirst({
      where: { id, companyId: user.companyId },
      include: { nodes: true, connections: true, company: true },
    });
    if (!flow) throw new NotFoundException('IVR flow not found');

    const compiledDialplan = this.compiler.compile({
      companySlug: flow.company.slug,
      extensionNumber: flow.extensionNumber,
      timeoutSec: flow.timeoutSec,
      maxRetries: flow.maxRetries,
      recordingEnabled: flow.company.recordingEnabled,
      recordingAnnounce: flow.company.recordingAnnounce,
      nodes: flow.nodes.map((n) => ({
        nodeKey: n.nodeKey,
        type: n.type,
        label: n.label,
        config: (n.config as Record<string, any>) || {},
      })),
      edges: flow.connections.map((e) => ({
        edgeKey: e.edgeKey,
        sourceNode: e.sourceNode,
        targetNode: e.targetNode,
        sourceHandle: e.sourceHandle,
        label: e.label,
      })),
    });

    const latestVersion = await this.prisma.ivrVersion.findFirst({
      where: { ivrFlowId: id },
      orderBy: { versionNumber: 'desc' },
    });
    const nextVersionNumber = (latestVersion?.versionNumber ?? 0) + 1;

    const version = await this.prisma.ivrVersion.create({
      data: {
        ivrFlowId: id,
        versionNumber: nextVersionNumber,
        nodesSnapshot: flow.nodes as any,
        edgesSnapshot: flow.connections as any,
        compiledDialplan,
        publishedBy: user.userId,
      },
    });

    await this.prisma.ivrFlow.update({
      where: { id },
      data: { isPublished: true, activeVersion: nextVersionNumber },
    });

    const writeResult = await this.provisioning.writeIvrDialplan(compiledDialplan);
    await this.audit.log({
      companyId: user.companyId,
      userId: user.userId,
      action: 'IVR_PUBLISHED',
      resource: 'IvrFlow',
      resourceId: id,
      metadata: { version: nextVersionNumber, reloaded: writeResult.reloaded },
    });

    return { version, compiledDialplan, asteriskReloaded: writeResult.reloaded };
  }

  @Post('flows/:id/restore/:versionNumber')
  @Roles(RoleName.COMPANY_ADMIN)
  async restoreVersion(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('versionNumber') versionNumber: string,
  ) {
    const version = await this.prisma.ivrVersion.findUnique({
      where: { ivrFlowId_versionNumber: { ivrFlowId: id, versionNumber: Number(versionNumber) } },
      include: { ivrFlow: true },
    });
    if (!version || version.ivrFlow.companyId !== user.companyId) {
      throw new NotFoundException('IVR version not found');
    }

    const nodes = (version.nodesSnapshot as any[]) || [];
    const edges = (version.edgesSnapshot as any[]) || [];

    await this.prisma.$transaction(async (tx) => {
      await tx.ivrNode.deleteMany({ where: { ivrFlowId: id } });
      await tx.ivrConnection.deleteMany({ where: { ivrFlowId: id } });
      if (nodes.length) {
        await tx.ivrNode.createMany({
          data: nodes.map((n) => ({
            ivrFlowId: id,
            nodeKey: n.nodeKey,
            type: n.type,
            label: n.label,
            positionX: n.positionX,
            positionY: n.positionY,
            config: n.config ?? {},
          })),
        });
      }
      if (edges.length) {
        await tx.ivrConnection.createMany({
          data: edges.map((e) => ({
            ivrFlowId: id,
            edgeKey: e.edgeKey,
            sourceNode: e.sourceNode,
            targetNode: e.targetNode,
            sourceHandle: e.sourceHandle ?? null,
            label: e.label ?? null,
          })),
        });
      }
      await tx.ivrFlow.update({ where: { id }, data: { activeVersion: version.versionNumber } });
    });

    await this.provisioning.writeIvrDialplan(version.compiledDialplan);
    return { restoredVersion: version.versionNumber };
  }

  @Get('audio')
  async listAudio(@CurrentUser() user: AuthUser) {
    return this.prisma.audioFile.findMany({
      where: { companyId: user.companyId },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('audio/upload')
  @Roles(RoleName.COMPANY_ADMIN)
  @UseInterceptors(FileInterceptor('file'))
  async uploadAudio(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { name?: string },
  ) {
    if (!file) throw new BadRequestException('Audio file (MP3/WAV) is required');
    const soundsDir = process.env.ASTERISK_SOUNDS_DIR || './storage/sounds';
    const uploadDir = path.join(soundsDir, 'uploads');
    fs.mkdirSync(uploadDir, { recursive: true });

    const safeBase = `${Date.now()}-${(body.name || file.originalname).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40)}`;
    const ext = path.extname(file.originalname).toLowerCase() || '.wav';
    const rawPath = path.join(uploadDir, `${safeBase}${ext}`);
    const wavPath = path.join(soundsDir, `${safeBase}.wav`);

    fs.writeFileSync(rawPath, file.buffer);

    // Convert to Asterisk-compatible 8kHz 16-bit mono WAV using ffmpeg (controlled execFile, no shell)
    await new Promise<void>((resolve) => {
      execFile(
        'ffmpeg',
        ['-y', '-i', rawPath, '-ar', '8000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath],
        () => resolve(),
      );
    });

    return this.prisma.audioFile.create({
      data: {
        companyId: user.companyId,
        name: body.name || file.originalname,
        originalFileName: file.originalname,
        mimeType: file.mimetype,
        originalPath: rawPath,
        asteriskSoundPath: `custom/${safeBase}`,
        fileSizeBytes: file.size,
      },
    });
  }
}

@Module({ controllers: [IvrController] })
export class IvrModule {}
