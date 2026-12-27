import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';

@WebSocketGateway({
  cors: { origin: '*', credentials: true },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth?.token ||
        (client.handshake.headers.authorization || '').replace('Bearer ', '');
      if (!token) {
        client.disconnect(true);
        return;
      }
      const payload = this.jwtService.verify(token, {
        secret: this.config.get<string>('JWT_ACCESS_SECRET', 'dev_access_secret'),
      });
      client.data.user = payload;
      await client.join(`company:${payload.companyId}`);
      await client.join(`user:${payload.sub}`);
      if (payload.role === 'SUPER_ADMIN') {
        await client.join('super-admins');
      }
      this.logger.debug(`Socket connected: ${client.id} (company=${payload.companyId})`);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`Socket disconnected: ${client.id}`);
  }

  emitToCompany(companyId: string, event: string, data: any) {
    this.server?.to(`company:${companyId}`).emit(event, data);
  }

  emitToUser(userId: string, event: string, data: any) {
    this.server?.to(`user:${userId}`).emit(event, data);
  }

  emitServerStatus(status: { asteriskAmi: boolean; asteriskAri: boolean; redis: boolean; timestamp: string }) {
    this.server?.emit('telephony:server_status', status);
  }
}
