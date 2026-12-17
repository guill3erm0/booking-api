import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import { apiError } from '../api-error';
import { Database } from '../database/database.module';
import type { Role } from '../generated/prisma/client';
import { PUBLIC, ROLES, type Principal } from './access';

type RequestContext = {
  headers: { authorization?: string };
  params: { slug?: string };
  user?: Principal;
};

@Injectable()
export class BusinessAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest<RequestContext>();
    const principal = await this.verifyBearer(request.headers.authorization);
    await this.checkMembership(principal, request.params.slug);
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES, targets);
    if (roles && !roles.includes(principal.role)) throw apiError('FORBIDDEN');

    request.user = principal;
    return true;
  }

  private async verifyBearer(header?: string): Promise<Principal> {
    const token = /^Bearer ([^\s]+)$/i.exec(header ?? '')?.[1];
    if (!token) throw apiError('UNAUTHORIZED');

    let claims: Record<string, unknown>;
    try {
      claims = await this.jwt.verifyAsync<Record<string, unknown>>(token);
    } catch {
      throw apiError('UNAUTHORIZED');
    }
    const { sub, businessId, role, exp } = claims;
    if (
      typeof sub !== 'string' ||
      !isUUID(sub) ||
      typeof businessId !== 'string' ||
      !isUUID(businessId) ||
      (role !== 'CUSTOMER' && role !== 'ADMIN') ||
      !Number.isSafeInteger(exp)
    )
      throw apiError('UNAUTHORIZED');

    return { id: sub, businessId, role };
  }

  private async checkMembership(principal: Principal, slug?: string) {
    const { businessId, id, role } = principal;
    const user = await this.db.client.user.findUnique({
      where: { businessId_id: { businessId, id } },
      select: { role: true, business: { select: { slug: true } } },
    });
    if (!user || user.role !== role) throw apiError('UNAUTHORIZED');
    if (user.business.slug !== slug) throw apiError('NOT_FOUND');
  }
}
