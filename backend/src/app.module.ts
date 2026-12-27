import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { CommonModule } from './common/common.module';
import { RealtimeModule } from './realtime/realtime.module';
import { TelephonyModule } from './telephony/telephony.module';
import { AuthModule } from './auth/auth.module';
import { CompaniesModule } from './companies/companies.module';
import { DepartmentsModule } from './departments/departments.module';
import { AgentsModule } from './agents/agents.module';
import { QueuesModule } from './queues/queues.module';
import { IvrModule } from './ivr/ivr.module';
import { CallsModule } from './calls/calls.module';
import { RecordingsModule } from './recordings/recordings.module';
import { CustomersModule } from './customers/customers.module';
import { BusinessHoursModule } from './business-hours/business-hours.module';
import { TelecomModule } from './telecom/telecom.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { SystemSettingsModule } from './system-settings/system-settings.module';
import { AppController } from './app.controller';

@Module({
  controllers: [AppController],
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }]),
    PrismaModule,
    RedisModule,
    CommonModule,
    RealtimeModule,
    TelephonyModule,
    AuthModule,
    CompaniesModule,
    DepartmentsModule,
    AgentsModule,
    QueuesModule,
    IvrModule,
    CallsModule,
    RecordingsModule,
    CustomersModule,
    BusinessHoursModule,
    TelecomModule,
    AnalyticsModule,
    SystemSettingsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
