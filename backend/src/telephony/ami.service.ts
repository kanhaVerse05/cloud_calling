import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as net from 'net';
import { EventEmitter } from 'events';
import * as crypto from 'crypto';

export interface AmiMessage {
  [key: string]: string;
}

@Injectable()
export class AmiService extends EventEmitter implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AmiService.name);
  private socket: net.Socket | null = null;
  private buffer = '';
  private connected = false;
  private authenticated = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private destroyed = false;
  private pendingActions = new Map<
    string,
    { resolve: (msg: AmiMessage) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
  >();

  constructor(private readonly config: ConfigService) {
    super();
  }

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.connect();
  }

  onModuleDestroy() {
    this.destroyed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.socket) this.socket.destroy();
  }

  isConnected(): boolean {
    return this.connected && this.authenticated;
  }

  private connect() {
    if (this.destroyed) return;
    const host = this.config.get<string>('ASTERISK_HOST', '127.0.0.1');
    const port = Number(this.config.get<number>('AMI_PORT', 5038));

    this.socket = new net.Socket();
    this.socket.setEncoding('utf8');

    this.socket.connect(port, host, () => {
      this.connected = true;
      this.logger.log(`Connected to Asterisk AMI at ${host}:${port}`);
      this.login();
    });

    this.socket.on('data', (chunk: string) => {
      this.buffer += chunk;
      this.processBuffer();
    });

    this.socket.on('error', (err) => {
      this.connected = false;
      this.authenticated = false;
      this.logger.warn(`Asterisk AMI connection error (${host}:${port}): ${err.message}`);
    });

    this.socket.on('close', () => {
      this.connected = false;
      this.authenticated = false;
      this.emit('disconnected');
      if (!this.destroyed) {
        this.scheduleReconnect();
      }
    });
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, 5000);
  }

  private async login() {
    const username = this.config.get<string>('AMI_USERNAME', 'augnexis_ami');
    const secret = this.config.get<string>('AMI_PASSWORD', 'augnexis_ami_secret');
    try {
      const res = await this.sendAction({
        Action: 'Login',
        Username: username,
        Secret: secret,
        Events: 'on',
      });
      if (res.Response === 'Success') {
        this.authenticated = true;
        this.logger.log('Authenticated with Asterisk AMI');
        this.emit('connected');
      } else {
        this.logger.error(`AMI authentication failed: ${res.Message}`);
      }
    } catch (err) {
      this.logger.error(`AMI login error: ${(err as Error).message}`);
    }
  }

  private processBuffer() {
    const packets = this.buffer.split('\r\n\r\n');
    this.buffer = packets.pop() ?? '';

    for (const raw of packets) {
      const msg: AmiMessage = {};
      for (const line of raw.split('\r\n')) {
        if (!line || line.startsWith('Asterisk Call Manager')) continue;
        const idx = line.indexOf(':');
        if (idx === -1) continue;
        const key = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).trim();
        msg[key] = val;
      }
      if (Object.keys(msg).length === 0) continue;

      if (msg.ActionID && this.pendingActions.has(msg.ActionID)) {
        const pending = this.pendingActions.get(msg.ActionID)!;
        clearTimeout(pending.timer);
        this.pendingActions.delete(msg.ActionID);
        pending.resolve(msg);
      }

      if (msg.Event) {
        this.emit('ami:event', msg);
        this.emit(`ami:${msg.Event}`, msg);
      }
    }
  }

  sendAction(action: Record<string, string | number>): Promise<AmiMessage> {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.connected) {
        return reject(new Error('Asterisk AMI is not connected'));
      }
      const actionId = crypto.randomBytes(8).toString('hex');
      const lines = [`ActionID: ${actionId}`];
      for (const [k, v] of Object.entries(action)) {
        // Strict CRLF injection prevention
        const safeKey = String(k).replace(/[\r\n:]/g, '');
        const safeVal = String(v).replace(/[\r\n]/g, '');
        lines.push(`${safeKey}: ${safeVal}`);
      }
      const payload = lines.join('\r\n') + '\r\n\r\n';

      const timer = setTimeout(() => {
        this.pendingActions.delete(actionId);
        reject(new Error(`AMI Action ${action.Action} timed out`));
      }, 10000);

      this.pendingActions.set(actionId, { resolve, reject, timer });
      this.socket.write(payload);
    });
  }

  async reloadModule(module: 'pjsip' | 'dialplan' | 'queues'): Promise<boolean> {
    if (!this.isConnected()) return false;
    const cmdMap = {
      pjsip: 'module reload res_pjsip.so',
      dialplan: 'dialplan reload',
      queues: 'queue reload all',
    };
    const res = await this.sendAction({ Action: 'Command', Command: cmdMap[module] });
    return res.Response === 'Success' || res.Response === 'Follows';
  }

  async queuePause(interfaceName: string, paused: boolean, queue?: string, reason?: string) {
    const action: Record<string, string> = {
      Action: 'QueuePause',
      Interface: interfaceName,
      Paused: paused ? 'true' : 'false',
    };
    if (queue) action.Queue = queue;
    if (reason) action.Reason = reason;
    return this.sendAction(action);
  }

  async originate(params: {
    channel: string;
    exten: string;
    context: string;
    callerId: string;
    variables?: Record<string, string>;
  }) {
    const action: Record<string, string> = {
      Action: 'Originate',
      Channel: params.channel,
      Exten: params.exten,
      Context: params.context,
      Priority: '1',
      CallerID: params.callerId,
      Async: 'true',
    };
    if (params.variables) {
      action.Variable = Object.entries(params.variables)
        .map(([k, v]) => `${k}=${v}`)
        .join(',');
    }
    return this.sendAction(action);
  }

  async redirect(channel: string, exten: string, context = 'augnexis-internal') {
    return this.sendAction({
      Action: 'Redirect',
      Channel: channel,
      Exten: exten,
      Context: context,
      Priority: '1',
    });
  }

  async atxfer(channel: string, exten: string, context = 'augnexis-internal') {
    return this.sendAction({
      Action: 'Atxfer',
      Channel: channel,
      Exten: exten,
      Context: context,
    });
  }

  async hangup(channel: string) {
    return this.sendAction({
      Action: 'Hangup',
      Channel: channel,
    });
  }
}
