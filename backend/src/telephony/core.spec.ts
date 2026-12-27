import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IvrNodeType, RoleName } from '@prisma/client';
import { IvrCompilerService } from './ivr-compiler.service';
import { CryptoService } from '../common/crypto.service';
import { TenantIsolationGuard } from '../common/guards';
import { TelephonyController } from './telephony.controller';

describe('Augnexis Core Telephony & Security Unit Tests', () => {
  it('compiles a valid React Flow IVR into Asterisk dialplan with Ring All queue dispatch', () => {
    const compiler = new IvrCompilerService();
    const dialplan = compiler.compile({
      companySlug: 'augnexis',
      extensionNumber: '1000',
      timeoutSec: 10,
      maxRetries: 3,
      recordingEnabled: true,
      recordingAnnounce: true,
      nodes: [
        { nodeKey: 'n1', type: IvrNodeType.PLAY_WELCOME, label: 'Welcome', config: { soundPath: 'custom/augnexis-welcome' } },
        { nodeKey: 'n2', type: IvrNodeType.KEYPAD_INPUT, label: 'Menu', config: {} },
        { nodeKey: 'n3', type: IvrNodeType.CALL_QUEUE, label: 'Support', config: { queueName: 'q-augnexis-support' } },
      ],
      edges: [
        { edgeKey: 'e1', sourceNode: 'n2', targetNode: 'n3', sourceHandle: '1' },
      ],
    });

    expect(dialplan).toContain('[ivr-augnexis-1000]');
    expect(dialplan).toContain('MixMonitor(');
    expect(dialplan).toContain('Background(custom/augnexis-welcome)');
    expect(dialplan).toContain('exten => 1,1,');
    expect(dialplan).toContain('Queue(q-augnexis-support,tT,,,300)');
    expect(dialplan).toContain('exten => i,1,');
    expect(dialplan).toContain('exten => t,1,');
  });

  it('sanitizes malicious soundPath / queueName inputs and prevents Asterisk injection', () => {
    const compiler = new IvrCompilerService();
    const dialplan = compiler.compile({
      companySlug: 'augnexis;System(id)',
      extensionNumber: '1000',
      timeoutSec: 10,
      maxRetries: 3,
      recordingEnabled: false,
      recordingAnnounce: false,
      nodes: [
        { nodeKey: 'n1', type: IvrNodeType.PLAY_WELCOME, label: 'W', config: { soundPath: '../../../etc/passwd\nSystem(whoami)' } },
        { nodeKey: 'n2', type: IvrNodeType.KEYPAD_INPUT, label: 'M', config: {} },
        { nodeKey: 'n3', type: IvrNodeType.CALL_QUEUE, label: 'Q', config: { queueName: 'q)\nsame => n,System(rm -rf /)' } },
      ],
      edges: [{ edgeKey: 'e1', sourceNode: 'n2', targetNode: 'n3', sourceHandle: '1' }],
    });

    expect(dialplan).not.toContain('System(');
    expect(dialplan).not.toContain('/etc/passwd');
    expect(dialplan).toContain('[ivr-augnexis-1000]');
    expect(dialplan).toContain('Background(custom/augnexis-welcome)');
    expect(dialplan).toContain('Queue(q-augnexis-support,tT,,,300)');
  });

  it('encrypts and decrypts SIP secrets with AES-256-GCM', () => {
    const config = { get: (_k: string, d: string) => d } as unknown as ConfigService;
    const crypto = new CryptoService(config);
    const secret = 'SuperSecretTrunkPass!99';
    const enc = crypto.encrypt(secret);
    expect(enc).not.toContain(secret);
    expect(crypto.decrypt(enc)).toBe(secret);
  });

  it('blocks cross-tenant access in TenantIsolationGuard', () => {
    const guard = new TenantIsolationGuard();
    const makeCtx = (role: RoleName, userCompanyId: string, headerCompanyId: string) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({
            user: { role, companyId: userCompanyId },
            headers: { 'x-company-id': headerCompanyId },
            query: {},
            body: {},
          }),
        }),
      }) as any;

    expect(() => guard.canActivate(makeCtx(RoleName.COMPANY_ADMIN, 'comp-A', 'comp-B'))).toThrow(
      ForbiddenException,
    );
    expect(guard.canActivate(makeCtx(RoleName.COMPANY_ADMIN, 'comp-A', 'comp-A'))).toBe(true);
    expect(guard.canActivate(makeCtx(RoleName.SUPER_ADMIN, 'comp-A', 'comp-B'))).toBe(true);
  });

  it('blocks unauthorized external PSTN and international outbound calls in Mode 1', async () => {
    const mockPrisma = {
      company: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'comp-1',
          telephonyMode: 'INTERNAL_TESTING',
          outboundEnabled: false,
          allowInternational: false,
          allowPremiumRate: false,
          maxConcurrentCalls: 50,
        }),
      },
      call: { count: jest.fn().mockResolvedValue(0) },
    } as any;

    const controller = new TelephonyController(
      { originate: jest.fn() } as any,
      {} as any,
      {} as any,
      {} as any,
      mockPrisma,
    );

    const user = { companyId: 'comp-1', employeeId: 'EMP101' } as any;
    await expect(
      controller.originateCall(user, { fromExtension: '101', destination: '9876543210' }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      controller.originateCall(user, { fromExtension: '101', destination: '+14155551234' }),
    ).rejects.toThrow(ForbiddenException);
  });
});
