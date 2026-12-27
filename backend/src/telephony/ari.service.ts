import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class AriService {
  private readonly logger = new Logger(AriService.name);
  private readonly baseUrl: string;
  private readonly authHeader: string;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>('ASTERISK_HOST', '127.0.0.1');
    const port = this.config.get<number>('ARI_PORT', 8088);
    const user = this.config.get<string>('ARI_USERNAME', 'augnexis_ari');
    const pass = this.config.get<string>('ARI_PASSWORD', 'augnexis_ari_secret');
    this.baseUrl = `http://${host}:${port}/ari`;
    this.authHeader = 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
  }

  async ping(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${this.baseUrl}/asterisk/info`, {
        headers: { Authorization: this.authHeader },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      return res.ok;
    } catch {
      return false;
    }
  }

  async getActiveChannels(): Promise<any[]> {
    try {
      const res = await fetch(`${this.baseUrl}/channels`, {
        headers: { Authorization: this.authHeader },
      });
      if (!res.ok) return [];
      return (await res.json()) as any[];
    } catch (err) {
      this.logger.warn(`ARI getActiveChannels failed: ${(err as Error).message}`);
      return [];
    }
  }

  async setChannelHold(channelId: string, hold: boolean): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/channels/${encodeURIComponent(channelId)}/hold`, {
        method: hold ? 'POST' : 'DELETE',
        headers: { Authorization: this.authHeader },
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async sendDtmf(channelId: string, dtmf: string): Promise<boolean> {
    if (!/^[0-9*#A-D]+$/.test(dtmf)) {
      throw new Error('Invalid DTMF characters');
    }
    try {
      const res = await fetch(
        `${this.baseUrl}/channels/${encodeURIComponent(channelId)}/dtmf?dtmf=${encodeURIComponent(dtmf)}`,
        {
          method: 'POST',
          headers: { Authorization: this.authHeader },
        },
      );
      return res.ok;
    } catch {
      return false;
    }
  }
}
