import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RoleName } from '@prisma/client';
import { ROLES_KEY, AuthUser } from './decorators';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RoleName[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }
    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (!user) {
      throw new ForbiddenException('Authentication required');
    }
    if (user.role === RoleName.SUPER_ADMIN) {
      return true;
    }
    if (!requiredRoles.includes(user.role)) {
      throw new ForbiddenException(`Requires one of roles: ${requiredRoles.join(', ')}`);
    }
    return true;
  }
}

@Injectable()
export class TenantIsolationGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const user: AuthUser | undefined = req.user;
    if (!user) return true;

    const requestedCompanyId =
      req.headers['x-company-id'] || req.query?.companyId || req.body?.companyId;

    if (
      requestedCompanyId &&
      user.role !== RoleName.SUPER_ADMIN &&
      requestedCompanyId !== user.companyId
    ) {
      throw new ForbiddenException('Cross-tenant resource access denied');
    }

    req.tenantCompanyId =
      user.role === RoleName.SUPER_ADMIN && requestedCompanyId
        ? String(requestedCompanyId)
        : user.companyId;
    return true;
  }
}
