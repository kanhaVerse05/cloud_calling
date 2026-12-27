import { Injectable, BadRequestException } from '@nestjs/common';
import { IvrNodeType } from '@prisma/client';

export interface IvrNodeInput {
  nodeKey: string;
  type: IvrNodeType;
  label: string;
  config: Record<string, any>;
}

export interface IvrEdgeInput {
  edgeKey: string;
  sourceNode: string;
  targetNode: string;
  sourceHandle?: string | null;
  label?: string | null;
}

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const SAFE_PATH_REGEX = /^[a-zA-Z0-9_/-]{1,128}$/;
const SAFE_EXTEN_REGEX = /^[0-9]{2,15}$/;

/**
 * Controlled, injection-safe IVR Dialplan Compiler.
 * Converts validated React Flow graphs into deterministic Asterisk dialplan contexts.
 * NEVER allows raw Asterisk syntax, shell commands (`System()`), or arbitrary expressions.
 */
@Injectable()
export class IvrCompilerService {
  private sanitizeIdentifier(val: string, fallback: string): string {
    if (!val || !SAFE_ID_REGEX.test(val)) {
      return fallback;
    }
    return val;
  }

  private sanitizeSoundPath(val: string | undefined, fallback = 'custom/augnexis-welcome'): string {
    if (!val || !SAFE_PATH_REGEX.test(val) || val.includes('..')) {
      return fallback;
    }
    return val;
  }

  private sanitizeExtension(val: string | undefined): string {
    if (!val || !SAFE_EXTEN_REGEX.test(val)) {
      throw new BadRequestException(`Invalid extension number: ${val}`);
    }
    return val;
  }

  compile(params: {
    companySlug: string;
    extensionNumber: string;
    timeoutSec: number;
    maxRetries: number;
    recordingEnabled: boolean;
    recordingAnnounce: boolean;
    nodes: IvrNodeInput[];
    edges: IvrEdgeInput[];
  }): string {
    const slug = this.sanitizeIdentifier(params.companySlug, 'augnexis');
    const exten = this.sanitizeExtension(params.extensionNumber);
    const timeoutSec = Math.min(Math.max(Number(params.timeoutSec) || 10, 3), 60);
    const maxRetries = Math.min(Math.max(Number(params.maxRetries) || 3, 1), 10);

    const nodeMap = new Map(params.nodes.map((n) => [n.nodeKey, n]));
    const edgesBySource = new Map<string, IvrEdgeInput[]>();
    for (const e of params.edges) {
      const list = edgesBySource.get(e.sourceNode) || [];
      list.push(e);
      edgesBySource.set(e.sourceNode, list);
    }

    const contextName = `ivr-${slug}-${exten}`;
    const lines: string[] = [
      `; ==================================================`,
      `; Compiled by Augnexis IvrCompilerService`,
      `; Context: ${contextName} (Ext: ${exten})`,
      `; ==================================================`,
      `[${contextName}]`,
      `exten => s,1,NoOp(Augnexis IVR ${contextName} UniqueID=\${UNIQUEID} Caller=\${CALLERID(num)})`,
      ` same => n,Answer()`,
      ` same => n,Set(IVR_RETRIES=0)`,
      ` same => n,Set(CDR(accountcode)=${slug})`,
    ];

    if (params.recordingEnabled) {
      lines.push(` same => n,Set(REC_FILE=${slug}/\${STRFTIME(\${EPOCH},,%Y/%m/%d)}/\${UNIQUEID}.wav)`);
      if (params.recordingAnnounce) {
        lines.push(` same => n,Playback(custom/augnexis-recording-notice)`);
      }
      lines.push(` same => n,MixMonitor(\${REC_FILE},b)`);
    }

    // Locate welcome audio & keypad menu node
    const welcomeNode = params.nodes.find(
      (n) => n.type === IvrNodeType.PLAY_WELCOME || n.type === IvrNodeType.AUDIO_PLAYBACK,
    );
    const keypadNode = params.nodes.find(
      (n) =>
        n.type === IvrNodeType.KEYPAD_INPUT ||
        n.type === IvrNodeType.DEPARTMENT_SELECTION ||
        n.type === IvrNodeType.LANGUAGE_SELECTION,
    );

    const welcomeSound = this.sanitizeSoundPath(
      welcomeNode?.config?.soundPath,
      'custom/augnexis-welcome',
    );

    // Optional Business Hours / Holiday gate
    const bhNode = params.nodes.find((n) => n.type === IvrNodeType.BUSINESS_HOURS);
    if (bhNode?.config?.timeRange) {
      // Validated HH:MM-HH:MM format
      const range = String(bhNode.config.timeRange);
      if (/^\d{2}:\d{2}-\d{2}:\d{2}$/.test(range)) {
        lines.push(` same => n,GotoIfTime(${range},mon-sat,*,*?menu:afterhours)`);
        lines.push(` same => n(afterhours),Playback(custom/augnexis-after-hours)`);
        lines.push(` same => n,Hangup()`);
      }
    }

    lines.push(` same => n(menu),Set(TIMEOUT(digit)=5)`);
    lines.push(` same => n,Set(TIMEOUT(response)=${timeoutSec})`);
    lines.push(` same => n,Background(${welcomeSound})`);
    lines.push(` same => n,WaitExten(${timeoutSec})`);
    lines.push('');

    // Compile digit branches from keypad node
    const handledDigits = new Set<string>();
    if (keypadNode) {
      const outgoing = edgesBySource.get(keypadNode.nodeKey) || [];
      for (const edge of outgoing) {
        const digit = (edge.sourceHandle || '').replace(/^digit-/, '').trim();
        if (!/^[0-9]$/.test(digit) || handledDigits.has(digit)) continue;
        handledDigits.add(digit);

        const target = nodeMap.get(edge.targetNode);
        if (!target) continue;

        lines.push(`exten => ${digit},1,NoOp(IVR Digit ${digit} -> ${this.sanitizeIdentifier(target.nodeKey, 'target')})`);
        lines.push(
          ` same => n,UserEvent(AugnexisIvrSelect,Uniqueid: \${UNIQUEID},Linkedid: \${CHANNEL(linkedid)},Digit: ${digit},Target: ${this.sanitizeIdentifier(target.nodeKey, 'target')})`,
        );

        switch (target.type) {
          case IvrNodeType.CALL_QUEUE: {
            const qName = this.sanitizeIdentifier(target.config?.queueName, `q-${slug}-support`);
            const maxWait = Math.min(Math.max(Number(target.config?.maxWaitTime) || 300, 15), 3600);
            lines.push(` same => n,Queue(${qName},tT,,,${maxWait})`);
            lines.push(` same => n,Playback(vm-nobodyavail)`);
            lines.push(` same => n,Hangup()`);
            break;
          }
          case IvrNodeType.AGENT_EXTENSION: {
            const agentExt = this.sanitizeExtension(target.config?.extension || '101');
            lines.push(` same => n,Dial(PJSIP/${agentExt},30,tT)`);
            lines.push(` same => n,Hangup()`);
            break;
          }
          case IvrNodeType.AUDIO_PLAYBACK: {
            const audio = this.sanitizeSoundPath(target.config?.soundPath, 'custom/augnexis-welcome');
            lines.push(` same => n,Playback(${audio})`);
            lines.push(` same => n,Hangup()`);
            break;
          }
          case IvrNodeType.VOICEMAIL: {
            const mailbox = this.sanitizeExtension(target.config?.mailbox || '101');
            lines.push(` same => n,VoiceMail(${mailbox}@default,u)`);
            lines.push(` same => n,Hangup()`);
            break;
          }
          case IvrNodeType.REPEAT_MENU: {
            lines.push(` same => n,Goto(s,menu)`);
            break;
          }
          default: {
            lines.push(` same => n,Playback(vm-goodbye)`);
            lines.push(` same => n,Hangup()`);
          }
        }
        lines.push('');
      }
    }

    // Standard Invalid Input (i) and Timeout (t) handlers
    lines.push(`exten => i,1,NoOp(IVR Invalid Input)`);
    lines.push(` same => n,Set(IVR_RETRIES=\$[\${IVR_RETRIES} + 1])`);
    lines.push(` same => n,GotoIf(\$[\${IVR_RETRIES} >= ${maxRetries}]?disconnect)`);
    lines.push(` same => n,Playback(pbx-invalid)`);
    lines.push(` same => n,Goto(s,menu)`);
    lines.push(` same => n(disconnect),Playback(vm-goodbye)`);
    lines.push(` same => n,Hangup()`);
    lines.push('');

    lines.push(`exten => t,1,NoOp(IVR No Input Timeout)`);
    lines.push(` same => n,Set(IVR_RETRIES=\$[\${IVR_RETRIES} + 1])`);
    lines.push(` same => n,GotoIf(\$[\${IVR_RETRIES} >= ${maxRetries}]?disconnect)`);
    lines.push(` same => n,Goto(s,menu)`);
    lines.push(` same => n(disconnect),Playback(vm-goodbye)`);
    lines.push(` same => n,Hangup()`);
    lines.push('');

    return lines.join('\n');
  }
}
