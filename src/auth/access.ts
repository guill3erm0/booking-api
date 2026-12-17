import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '../generated/prisma/client';

export type Principal = Readonly<{ id: string; businessId: string; role: Role }>;

export const PUBLIC = Symbol('public');
export const ROLES = Symbol('roles');
export const Public = () => SetMetadata(PUBLIC, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<{ user: Principal }>().user,
);
