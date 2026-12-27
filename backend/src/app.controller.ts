import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get()
  getRoot() {
    return {
      service: 'Augnexis Cloud Connect API',
      status: 'running',
      apiBase: '/api/v1',
      healthEndpoint: '/api/v1/telephony/health',
      timestamp: new Date().toISOString(),
    };
  }
}
