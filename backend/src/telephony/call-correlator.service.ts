import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { AgentStatus, CallDirection, CallStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AmiService, AmiMessage } from './ami.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

/**
 * Correlates live Asterisk AMI events into unified Call, CallLeg, CallEvent,
 * CallRecording, and Agent status updates.
 * Prevents duplicate call counting across multi-leg queue/transfer channels.
 */
@Injectable()
export class CallCorrelatorService implements OnModuleInit {
  private readonly logger = new Logger(CallCorrelatorService.name);

  constructor(
    private readonly ami: AmiService,
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit() {
    this.ami.on('ami:event', (ev: AmiMessage) => {
      this.handleEvent(ev).catch((err) => {
        this.logger.warn(`AMI event handler error (${ev.Event}): ${(err as Error).message}`);
      });
    });
  }

  async handleEvent(ev: AmiMessage) {
    switch (ev.Event) {
      case 'ContactStatus':
        await this.handleContactStatus(ev);
        break;
      case 'DeviceStateChange':
        await this.handleDeviceStateChange(ev);
        break;
      case 'Newchannel':
        await this.handleNewChannel(ev);
        break;
      case 'QueueCallerJoin':
        await this.handleQueueJoin(ev);
        break;
      case 'AgentConnect':
        await this.handleAgentConnect(ev);
        break;
      case 'QueueCallerAbandon':
        await this.handleQueueAbandon(ev);
        break;
      case 'Hold':
        await this.handleHold(ev, true);
        break;
      case 'Unhold':
        await this.handleHold(ev, false);
        break;
      case 'BlindTransfer':
      case 'AttendedTransfer':
        await this.handleTransfer(ev);
        break;
      case 'MixMonitorStart':
        await this.handleMixMonitorStart(ev);
        break;
      case 'UserEvent':
        if (ev.UserEvent === 'AugnexisIvrSelect') {
          await this.handleIvrSelect(ev);
        }
        break;
      case 'Hangup':
        await this.handleHangup(ev);
        break;
    }
  }

  private extractEndpointFromDevice(device?: string): string | null {
    if (!device) return null;
    const match = device.match(/^PJSIP\/([a-zA-Z0-9_-]+)/i);
    return match ? match[1] : null;
  }

  private async handleContactStatus(ev: AmiMessage) {
    const endpointName = ev.EndpointName || ev.AOR;
    if (!endpointName) return;
    const status = ev.ContactStatus || 'Unknown';
    const isReachable = status === 'Reachable' || status === 'Created';

    const sip = await this.prisma.sipEndpoint.findUnique({
      where: { endpointName },
      include: { extension: { include: { agent: true } } },
    });
    if (!sip) return;

    await this.prisma.sipEndpoint.update({
      where: { id: sip.id },
      data: {
        contactStatus: status,
        registeredIp: ev.URI?.match(/@([^:;]+)/)?.[1] || sip.registeredIp,
        userAgent: ev.UserAgent || sip.userAgent,
        lastRegisteredAt: isReachable ? new Date() : sip.lastRegisteredAt,
      },
    });

    const agent = sip.extension.agent;
    if (agent) {
      const nextStatus: AgentStatus = !isReachable
        ? AgentStatus.OFFLINE
        : agent.status === AgentStatus.OFFLINE
          ? AgentStatus.AVAILABLE
          : agent.status;

      await this.updateAgentState(agent.id, agent.companyId, nextStatus, isReachable, `SIP ${status}`);
    }
  }

  private async handleDeviceStateChange(ev: AmiMessage) {
    const endpointName = this.extractEndpointFromDevice(ev.Device);
    if (!endpointName) return;

    const sip = await this.prisma.sipEndpoint.findUnique({
      where: { endpointName },
      include: { extension: { include: { agent: true } } },
    });
    const agent = sip?.extension?.agent;
    if (!agent) return;

    const state = (ev.State || '').toUpperCase();
    let nextStatus: AgentStatus | null = null;
    let sipReg = agent.sipRegistered;

    if (state === 'UNAVAILABLE' || state === 'INVALID') {
      nextStatus = AgentStatus.OFFLINE;
      sipReg = false;
    } else if (state === 'RINGING') {
      nextStatus = AgentStatus.RINGING;
      sipReg = true;
    } else if (state === 'INUSE' || state === 'BUSY') {
      nextStatus = AgentStatus.ON_CALL;
      sipReg = true;
    } else if (state === 'ONHOLD') {
      nextStatus = AgentStatus.ON_HOLD;
      sipReg = true;
    } else if (state === 'NOT_INUSE') {
      sipReg = true;
      if (agent.status !== AgentStatus.BREAK && agent.status !== AgentStatus.ACW) {
        nextStatus = AgentStatus.AVAILABLE;
      }
    }

    if (nextStatus) {
      await this.updateAgentState(agent.id, agent.companyId, nextStatus, sipReg, `AMI DeviceState: ${state}`);
    }
  }

  private async updateAgentState(
    agentId: string,
    companyId: string,
    toStatus: AgentStatus,
    sipRegistered: boolean,
    reason: string,
  ) {
    const existing = await this.prisma.agent.findUnique({ where: { id: agentId } });
    if (!existing) return;

    const now = new Date();
    const durationSec = Math.floor((now.getTime() - existing.lastStateChangeAt.getTime()) / 1000);

    await this.prisma.agent.update({
      where: { id: agentId },
      data: {
        status: toStatus,
        sipRegistered,
        lastStateChangeAt: existing.status !== toStatus ? now : existing.lastStateChangeAt,
      },
    });

    if (existing.status !== toStatus) {
      await this.prisma.agentStatusHistory.create({
        data: {
          agentId,
          fromStatus: existing.status,
          toStatus,
          reason,
          durationSec,
        },
      });
    }

    this.realtime.emitToCompany(companyId, 'agent:status_changed', {
      agentId,
      status: toStatus,
      sipRegistered,
      updatedAt: now.toISOString(),
    });
  }

  private async handleNewChannel(ev: AmiMessage) {
    const uniqueId = ev.Uniqueid;
    const linkedId = ev.Linkedid || uniqueId;
    if (!uniqueId || !linkedId) return;

    // Resolve company from default slug or accountcode
    const companySlug = ev.AccountCode || 'augnexis';
    const company =
      (await this.prisma.company.findUnique({ where: { slug: companySlug } })) ||
      (await this.prisma.company.findFirst());
    if (!company) return;

    const callerNumber = ev.CallerIDNum || 'Unknown';
    const destinationNumber = ev.Exten || '1000';

    // Correlate by Linkedid so multi-leg queue/transfer channels stay under ONE Call
    let call = await this.prisma.call.findUnique({ where: { linkedId } });
    if (!call) {
      const customer = await this.prisma.customer.findUnique({
        where: { companyId_mobileNumber: { companyId: company.id, mobileNumber: callerNumber } },
      });

      const direction: CallDirection =
        destinationNumber === '1000' || destinationNumber.startsWith('200')
          ? CallDirection.INBOUND
          : /^\d{3}$/.test(callerNumber) && /^\d{3}$/.test(destinationNumber)
            ? CallDirection.INTERNAL
            : CallDirection.OUTBOUND;

      call = await this.prisma.call.create({
        data: {
          companyId: company.id,
          uniqueId,
          linkedId,
          callerNumber,
          destinationNumber,
          direction,
          status: CallStatus.RINGING,
          customerId: customer?.id,
          startTime: new Date(),
        },
      });

      this.realtime.emitToCompany(company.id, 'call:started', {
        call,
        customer,
      });
    }

    // Record channel leg
    await this.prisma.callLeg.upsert({
      where: { uniqueId },
      update: {},
      create: {
        callId: call.id,
        uniqueId,
        channel: ev.Channel || 'unknown',
        extension: this.extractEndpointFromDevice(ev.Channel) || destinationNumber,
        legType: uniqueId === linkedId ? 'CALLER' : 'AGENT_DIAL',
      },
    });

    await this.prisma.callEvent.create({
      data: {
        callId: call.id,
        eventType: 'Newchannel',
        payload: ev,
      },
    });
  }

  private async handleQueueJoin(ev: AmiMessage) {
    const linkedId = ev.Linkedid || ev.Uniqueid;
    if (!linkedId) return;
    const call = await this.prisma.call.findUnique({ where: { linkedId } });
    if (!call) return;

    const queue = ev.Queue
      ? await this.prisma.queue.findUnique({ where: { asteriskQueueName: ev.Queue } })
      : null;

    await this.prisma.call.update({
      where: { id: call.id },
      data: {
        status: CallStatus.WAITING,
        queueId: queue?.id ?? call.queueId,
        departmentId: queue?.departmentId ?? call.departmentId,
      },
    });

    this.realtime.emitToCompany(call.companyId, 'call:queued', {
      callId: call.id,
      queueName: ev.Queue,
      position: Number(ev.Position || 1),
      callerNumber: call.callerNumber,
    });
  }

  private async handleAgentConnect(ev: AmiMessage) {
    const linkedId = ev.Linkedid || ev.Uniqueid;
    if (!linkedId) return;
    const call = await this.prisma.call.findUnique({ where: { linkedId } });
    if (!call) return;

    const extNum = this.extractEndpointFromDevice(ev.Interface || ev.MemberName);
    const ext = extNum
      ? await this.prisma.extension.findUnique({
          where: { companyId_number: { companyId: call.companyId, number: extNum } },
          include: { agent: true },
        })
      : null;

    const updated = await this.prisma.call.update({
      where: { id: call.id },
      data: {
        status: CallStatus.ANSWERED,
        answerTime: new Date(),
        waitDuration: Number(ev.HoldTime || 0),
        ringDuration: Number(ev.RingTime || 0),
        agentId: ext?.agent?.id ?? call.agentId,
        extensionNumber: extNum ?? call.extensionNumber,
      },
    });

    if (ext?.agent) {
      await this.updateAgentState(ext.agent.id, call.companyId, AgentStatus.ON_CALL, true, 'Queue AgentConnect');
    }

    this.realtime.emitToCompany(call.companyId, 'call:answered', updated);
  }

  private async handleQueueAbandon(ev: AmiMessage) {
    const linkedId = ev.Linkedid || ev.Uniqueid;
    if (!linkedId) return;
    const call = await this.prisma.call.findUnique({ where: { linkedId } });
    if (!call) return;

    await this.prisma.call.update({
      where: { id: call.id },
      data: {
        status: CallStatus.ABANDONED,
        waitDuration: Number(ev.HoldTime || 0),
        endTime: new Date(),
      },
    });

    this.realtime.emitToCompany(call.companyId, 'call:abandoned', { callId: call.id });
  }

  private async handleHold(ev: AmiMessage, isHeld: boolean) {
    const linkedId = ev.Linkedid || ev.Uniqueid;
    if (!linkedId) return;
    const call = await this.prisma.call.findUnique({ where: { linkedId } });
    if (!call) return;

    await this.prisma.callEvent.create({
      data: { callId: call.id, eventType: isHeld ? 'Hold' : 'Unhold', payload: ev },
    });
    this.realtime.emitToCompany(call.companyId, 'call:hold_state', { callId: call.id, isHeld });
  }

  private async handleTransfer(ev: AmiMessage) {
    const linkedId = ev.TransfereeLinkedid || ev.Linkedid || ev.Uniqueid;
    if (!linkedId) return;
    const call = await this.prisma.call.findUnique({ where: { linkedId } });
    if (!call) return;

    await this.prisma.callTransfer.create({
      data: {
        callId: call.id,
        fromAgentId: call.agentId,
        toExtension: ev.Extension || ev.SecondTransfererCallerIDNum || 'unknown',
        transferType: ev.Event === 'AttendedTransfer' ? 'ATTENDED' : 'BLIND',
        status: ev.Result || 'COMPLETED',
      },
    });

    this.realtime.emitToCompany(call.companyId, 'call:transferred', { callId: call.id, event: ev.Event });
  }

  private async handleMixMonitorStart(ev: AmiMessage) {
    const linkedId = ev.Linkedid || ev.Uniqueid;
    if (!linkedId || !ev.File) return;
    const call = await this.prisma.call.findUnique({
      where: { linkedId },
      include: { company: true },
    });
    if (!call) return;

    const retentionDays = call.company.recordingRetention || 90;
    const retentionUntil = new Date(Date.now() + retentionDays * 86400 * 1000);

    await this.prisma.callRecording.create({
      data: {
        companyId: call.companyId,
        callId: call.id,
        filePath: ev.File,
        format: ev.File.endsWith('.mp3') ? 'mp3' : 'wav',
        retentionUntil,
      },
    });

    this.realtime.emitToCompany(call.companyId, 'call:recording_started', { callId: call.id });
  }

  private async handleIvrSelect(ev: AmiMessage) {
    const linkedId = ev.Linkedid || ev.Uniqueid;
    if (!linkedId) return;
    const call = await this.prisma.call.findUnique({ where: { linkedId } });
    if (!call) return;

    await this.prisma.call.update({
      where: { id: call.id },
      data: { ivrSelection: ev.Digit || ev.Target || '1' },
    });
  }

  private async handleHangup(ev: AmiMessage) {
    const uniqueId = ev.Uniqueid;
    const linkedId = ev.Linkedid || uniqueId;
    if (!linkedId) return;

    // Close individual leg
    if (uniqueId) {
      await this.prisma.callLeg
        .update({
          where: { uniqueId },
          data: { endTime: new Date(), disposition: ev['Cause-txt'] || ev.Cause },
        })
        .catch(() => {});
    }

    // Only finalize the parent Call when the primary caller channel hangs up
    if (uniqueId !== linkedId) return;

    const call = await this.prisma.call.findUnique({ where: { linkedId } });
    if (!call) return;

    const now = new Date();
    const talkDuration = call.answerTime
      ? Math.max(0, Math.floor((now.getTime() - call.answerTime.getTime()) / 1000))
      : 0;

    let finalStatus = call.status;
    if (call.status === CallStatus.ANSWERED) {
      finalStatus = CallStatus.COMPLETED;
    } else if (call.status === CallStatus.RINGING) {
      finalStatus = CallStatus.MISSED;
    } else if (call.status === CallStatus.WAITING) {
      finalStatus = CallStatus.ABANDONED;
    }

    const updated = await this.prisma.call.update({
      where: { id: call.id },
      data: {
        status: finalStatus,
        endTime: now,
        talkDuration,
        hangupReason: ev['Cause-txt'] || `Cause ${ev.Cause || '16'}`,
      },
    });

    if (call.customerId) {
      await this.prisma.customer
        .update({
          where: { id: call.customerId },
          data: { lastInteractionAt: now, totalCalls: { increment: 1 } },
        })
        .catch(() => {});
    }

    this.realtime.emitToCompany(call.companyId, 'call:ended', updated);
  }
}
