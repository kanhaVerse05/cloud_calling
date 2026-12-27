import { Module, Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AgentStatus, CallDirection, CallStatus } from '@prisma/client';
import { Response } from 'express';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../prisma/prisma.service';
import { AmiService } from '../telephony/ami.service';
import { CurrentUser, AuthUser } from '../common/decorators';
import { RolesGuard, TenantIsolationGuard } from '../common/guards';

@Controller('analytics')
@UseGuards(AuthGuard('jwt'), RolesGuard, TenantIsolationGuard)
export class AnalyticsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ami: AmiService,
  ) {}

  /**
   * Computes all 14 real-time dashboard KPIs strictly from actual PostgreSQL call & agent records.
   * Zero hardcoded statistics.
   */
  @Get('dashboard')
  async getDashboard(
    @CurrentUser() user: AuthUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const startDate = from ? new Date(from) : new Date(new Date().setHours(0, 0, 0, 0));
    const endDate = to ? new Date(to) : new Date();

    const [calls, agents, departments] = await Promise.all([
      this.prisma.call.findMany({
        where: {
          companyId: user.companyId,
          startTime: { gte: startDate, lte: endDate },
        },
        include: {
          agent: { include: { user: { select: { fullName: true, employeeId: true } } } },
          department: true,
        },
        orderBy: { startTime: 'desc' },
      }),
      this.prisma.agent.findMany({
        where: { companyId: user.companyId },
        include: { user: { select: { fullName: true, employeeId: true } }, department: true, extension: true },
      }),
      this.prisma.department.findMany({ where: { companyId: user.companyId } }),
    ]);

    const totalIncoming = calls.filter((c) => c.direction === CallDirection.INBOUND).length;
    const totalOutgoing = calls.filter((c) => c.direction === CallDirection.OUTBOUND).length;
    const answeredCalls = calls.filter(
      (c) => c.status === CallStatus.ANSWERED || c.status === CallStatus.COMPLETED,
    ).length;
    const missedCalls = calls.filter((c) => c.status === CallStatus.MISSED).length;
    const abandonedCalls = calls.filter((c) => c.status === CallStatus.ABANDONED).length;
    const activeCalls = calls.filter(
      (c) => c.status === CallStatus.ANSWERED || c.status === CallStatus.RINGING,
    ).length;
    const waitingCalls = calls.filter((c) => c.status === CallStatus.WAITING).length;

    const availableAgents = agents.filter((a) => a.status === AgentStatus.AVAILABLE && a.sipRegistered).length;
    const busyAgents = agents.filter(
      (a) => a.status === AgentStatus.ON_CALL || a.status === AgentStatus.RINGING || a.status === AgentStatus.ON_HOLD,
    ).length;
    const offlineAgents = agents.filter((a) => a.status === AgentStatus.OFFLINE || !a.sipRegistered).length;

    const avgWaitTime =
      calls.length > 0 ? Math.round(calls.reduce((s, c) => s + c.waitDuration, 0) / calls.length) : 0;
    const answeredList = calls.filter((c) => c.talkDuration > 0);
    const avgTalkTime =
      answeredList.length > 0
        ? Math.round(answeredList.reduce((s, c) => s + c.talkDuration, 0) / answeredList.length)
        : 0;
    const answerRate = calls.length > 0 ? Number(((answeredCalls / calls.length) * 100).toFixed(1)) : 0;

    // Peak concurrent calls sweep-line calculation from real call intervals
    const timelineEvents: Array<{ t: number; delta: number }> = [];
    for (const c of calls) {
      timelineEvents.push({ t: c.startTime.getTime(), delta: 1 });
      timelineEvents.push({ t: (c.endTime || new Date()).getTime(), delta: -1 });
    }
    timelineEvents.sort((a, b) => a.t - b.t);
    let currentConc = 0;
    let peakConcurrentCalls = 0;
    for (const ev of timelineEvents) {
      currentConc += ev.delta;
      if (currentConc > peakConcurrentCalls) peakConcurrentCalls = currentConc;
    }

    // Hourly call volume (00..23)
    const hourlyVolume = Array.from({ length: 24 }, (_, hour) => {
      const hourCalls = calls.filter((c) => c.startTime.getHours() === hour);
      return {
        hour: `${String(hour).padStart(2, '0')}:00`,
        total: hourCalls.length,
        answered: hourCalls.filter(
          (c) => c.status === CallStatus.ANSWERED || c.status === CallStatus.COMPLETED,
        ).length,
        missed: hourCalls.filter(
          (c) => c.status === CallStatus.MISSED || c.status === CallStatus.ABANDONED,
        ).length,
      };
    });

    // Department performance
    const departmentPerformance = departments.map((dept) => {
      const deptCalls = calls.filter((c) => c.departmentId === dept.id);
      const deptAns = deptCalls.filter(
        (c) => c.status === CallStatus.ANSWERED || c.status === CallStatus.COMPLETED,
      ).length;
      return {
        departmentId: dept.id,
        name: dept.name,
        totalCalls: deptCalls.length,
        answeredCalls: deptAns,
        missedCalls: deptCalls.filter((c) => c.status === CallStatus.MISSED).length,
        answerRate: deptCalls.length > 0 ? Math.round((deptAns / deptCalls.length) * 100) : 0,
      };
    });

    // Agent leaderboard
    const agentLeaderboard = agents
      .map((ag) => {
        const agCalls = calls.filter((c) => c.agentId === ag.id);
        const agTalk = agCalls.reduce((s, c) => s + c.talkDuration, 0);
        return {
          agentId: ag.id,
          name: ag.user.fullName,
          employeeId: ag.user.employeeId,
          extension: ag.extension?.number || '-',
          status: ag.status,
          sipRegistered: ag.sipRegistered,
          handledCalls: agCalls.length,
          totalTalkTimeSec: agTalk,
          avgHandleTimeSec: agCalls.length > 0 ? Math.round(agTalk / agCalls.length) : 0,
        };
      })
      .sort((a, b) => b.handledCalls - a.handledCalls);

    const recentMissedCalls = calls
      .filter((c) => c.status === CallStatus.MISSED || c.status === CallStatus.ABANDONED)
      .slice(0, 10);

    const callDistribution = [
      { name: 'Answered', value: answeredCalls },
      { name: 'Missed', value: missedCalls },
      { name: 'Abandoned', value: abandonedCalls },
      { name: 'Waiting', value: waitingCalls },
    ];

    return {
      kpis: {
        totalIncoming,
        totalOutgoing,
        answeredCalls,
        missedCalls,
        abandonedCalls,
        activeCalls,
        waitingCalls,
        availableAgents,
        busyAgents,
        offlineAgents,
        avgWaitTime,
        avgTalkTime,
        answerRate,
        peakConcurrentCalls,
      },
      serverConnectivity: {
        asteriskAmi: this.ami.isConnected(),
        checkedAt: new Date().toISOString(),
      },
      hourlyVolume,
      departmentPerformance,
      agentLeaderboard,
      callDistribution,
      recentMissedCalls,
    };
  }

  @Get('export')
  async exportReport(
    @CurrentUser() user: AuthUser,
    @Query('format') format: 'csv' | 'xlsx' = 'csv',
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Res() res?: Response,
  ) {
    const startDate = from ? new Date(from) : new Date(Date.now() - 30 * 86400 * 1000);
    const endDate = to ? new Date(to) : new Date();

    const calls = await this.prisma.call.findMany({
      where: { companyId: user.companyId, startTime: { gte: startDate, lte: endDate } },
      include: {
        agent: { include: { user: { select: { fullName: true } } } },
        department: true,
        disposition: true,
      },
      orderBy: { startTime: 'desc' },
    });

    if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Augnexis Call Report');
      sheet.columns = [
        { header: 'Call ID', key: 'uniqueId', width: 22 },
        { header: 'Direction', key: 'direction', width: 12 },
        { header: 'Caller', key: 'callerNumber', width: 16 },
        { header: 'Destination', key: 'destinationNumber', width: 16 },
        { header: 'Agent', key: 'agent', width: 20 },
        { header: 'Department', key: 'department', width: 18 },
        { header: 'Status', key: 'status', width: 14 },
        { header: 'Wait (s)', key: 'waitDuration', width: 10 },
        { header: 'Talk (s)', key: 'talkDuration', width: 10 },
        { header: 'Disposition', key: 'disposition', width: 18 },
        { header: 'Start Time', key: 'startTime', width: 24 },
      ];
      for (const c of calls) {
        sheet.addRow({
          uniqueId: c.uniqueId,
          direction: c.direction,
          callerNumber: c.callerNumber,
          destinationNumber: c.destinationNumber,
          agent: c.agent?.user.fullName || '-',
          department: c.department?.name || '-',
          status: c.status,
          waitDuration: c.waitDuration,
          talkDuration: c.talkDuration,
          disposition: c.disposition?.name || '-',
          startTime: c.startTime.toISOString(),
        });
      }
      res!.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res!.setHeader('Content-Disposition', 'attachment; filename="augnexis-call-report.xlsx"');
      await workbook.xlsx.write(res!);
      res!.end();
      return;
    }

    const header =
      'CallID,Direction,Caller,Destination,Agent,Department,Status,WaitSec,TalkSec,Disposition,StartTime\n';
    const rows = calls
      .map((c) =>
        [
          c.uniqueId,
          c.direction,
          c.callerNumber,
          c.destinationNumber,
          `"${c.agent?.user.fullName || '-'}"`,
          `"${c.department?.name || '-'}"`,
          c.status,
          c.waitDuration,
          c.talkDuration,
          `"${c.disposition?.name || '-'}"`,
          c.startTime.toISOString(),
        ].join(','),
      )
      .join('\n');

    res!.setHeader('Content-Type', 'text/csv');
    res!.setHeader('Content-Disposition', 'attachment; filename="augnexis-call-report.csv"');
    res!.send(header + rows);
  }
}

@Module({ controllers: [AnalyticsController] })
export class AnalyticsModule {}
