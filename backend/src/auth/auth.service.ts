import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';
import { authenticator } from 'otplib';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CryptoService } from '../common/crypto.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly cryptoService: CryptoService,
  ) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  async login(dto: {
    companySlug: string;
    identifier: string; // employeeId or email
    password: string;
    totpCode?: string;
    deviceName?: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const company = await this.prisma.company.findUnique({
      where: { slug: dto.companySlug.toLowerCase().trim() },
    });
    if (!company) {
      throw new UnauthorizedException('Invalid company or credentials');
    }
    if (company.status === 'SUSPENDED') {
      throw new ForbiddenException('Company account is suspended');
    }

    const user = await this.prisma.user.findFirst({
      where: {
        companyId: company.id,
        OR: [{ employeeId: dto.identifier.trim() }, { email: dto.identifier.toLowerCase().trim() }],
      },
      include: {
        role: true,
        agent: { include: { extension: { include: { sipEndpoint: true } }, department: true } },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials or inactive account');
    }

    const validPassword = await argon2.verify(user.passwordHash, dto.password);
    if (!validPassword) {
      await this.audit.log({
        companyId: company.id,
        userId: user.id,
        action: 'AUTH_LOGIN_FAILED',
        resource: 'User',
        resourceId: user.id,
        ipAddress: dto.ipAddress,
        userAgent: dto.userAgent,
      });
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.twoFactorEnabled) {
      if (!dto.totpCode) {
        return { requiresTwoFactor: true };
      }
      const isValidTotp = authenticator.verify({
        token: dto.totpCode,
        secret: user.twoFactorSecret || '',
      });
      if (!isValidTotp) {
        throw new UnauthorizedException('Invalid two-factor authentication code');
      }
    }

    const refreshToken = crypto.randomBytes(48).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const session = await this.prisma.agentSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: this.hashToken(refreshToken),
        deviceName: dto.deviceName || 'Web Browser',
        ipAddress: dto.ipAddress,
        userAgent: dto.userAgent,
        expiresAt,
      },
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const accessToken = this.jwt.sign(
      {
        sub: user.id,
        companyId: company.id,
        role: user.role.name,
        employeeId: user.employeeId,
        email: user.email,
        sid: session.id,
      },
      {
        secret: this.config.get<string>('JWT_ACCESS_SECRET', 'dev_access_secret'),
        expiresIn: '15m',
      },
    );

    await this.audit.log({
      companyId: company.id,
      userId: user.id,
      action: 'AUTH_LOGIN_SUCCESS',
      resource: 'AgentSession',
      resourceId: session.id,
      ipAddress: dto.ipAddress,
      userAgent: dto.userAgent,
    });

    return {
      accessToken,
      refreshToken,
      sessionId: session.id,
      user: {
        id: user.id,
        employeeId: user.employeeId,
        fullName: user.fullName,
        email: user.email,
        role: user.role.name,
        companyId: company.id,
        companyName: company.name,
        companySlug: company.slug,
        telephonyMode: company.telephonyMode,
        agentId: user.agent?.id ?? null,
        extensionNumber: user.agent?.extension?.number ?? null,
        departmentName: user.agent?.department?.name ?? null,
        twoFactorEnabled: user.twoFactorEnabled,
      },
    };
  }

  async refresh(refreshToken: string, ipAddress?: string) {
    const hash = this.hashToken(refreshToken);
    const session = await this.prisma.agentSession.findFirst({
      where: { refreshTokenHash: hash, isRevoked: false },
      include: { user: { include: { role: true, company: true } } },
    });

    if (!session || session.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // Rotate refresh token
    const newRefreshToken = crypto.randomBytes(48).toString('hex');
    await this.prisma.agentSession.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: this.hashToken(newRefreshToken),
        lastActiveAt: new Date(),
        ipAddress: ipAddress || session.ipAddress,
      },
    });

    const accessToken = this.jwt.sign(
      {
        sub: session.user.id,
        companyId: session.user.companyId,
        role: session.user.role.name,
        employeeId: session.user.employeeId,
        email: session.user.email,
        sid: session.id,
      },
      {
        secret: this.config.get<string>('JWT_ACCESS_SECRET', 'dev_access_secret'),
        expiresIn: '15m',
      },
    );

    return { accessToken, refreshToken: newRefreshToken };
  }

  async logout(sessionId: string, userId: string, companyId: string) {
    await this.prisma.agentSession.updateMany({
      where: { id: sessionId, userId },
      data: { isRevoked: true, endedAt: new Date() },
    });
    await this.audit.log({
      companyId,
      userId,
      action: 'AUTH_LOGOUT',
      resource: 'AgentSession',
      resourceId: sessionId,
    });
    return { success: true };
  }

  async getMySipCredentials(userId: string) {
    const agent = await this.prisma.agent.findUnique({
      where: { userId },
      include: {
        extension: { include: { sipEndpoint: true } },
        user: true,
      },
    });
    if (!agent?.extension?.sipEndpoint) {
      return { provisioned: false };
    }
    const ep = agent.extension.sipEndpoint;
    return {
      provisioned: true,
      extension: agent.extension.number,
      displayName: agent.user.fullName,
      username: ep.authUsername,
      password: this.cryptoService.decrypt(ep.authPasswordEnc),
      webrtcEnabled: ep.webrtcEnabled,
    };
  }

  async setupTwoFactor(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('User not found');
    const secret = authenticator.generateSecret();
    const otpauthUrl = authenticator.keyuri(user.email, 'Augnexis Cloud Connect', secret);
    await this.prisma.user.update({
      where: { id: userId },
      data: { twoFactorSecret: secret },
    });
    return { secret, otpauthUrl };
  }

  async enableTwoFactor(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.twoFactorSecret) throw new BadRequestException('2FA setup not initiated');
    const valid = authenticator.verify({ token: code, secret: user.twoFactorSecret });
    if (!valid) throw new BadRequestException('Invalid verification code');
    await this.prisma.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: true },
    });
    return { enabled: true };
  }

  async listSessions(userId: string) {
    return this.prisma.agentSession.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: {
        id: true,
        deviceName: true,
        ipAddress: true,
        userAgent: true,
        isRevoked: true,
        createdAt: true,
        lastActiveAt: true,
        expiresAt: true,
        endedAt: true,
      },
    });
  }

  async revokeSession(userId: string, sessionId: string) {
    await this.prisma.agentSession.updateMany({
      where: { id: sessionId, userId },
      data: { isRevoked: true, endedAt: new Date() },
    });
    return { revoked: true };
  }
}
