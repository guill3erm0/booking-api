import type { JwtModuleOptions } from '@nestjs/jwt';

export const TOKEN_TTL_SECONDS = 15 * 60;

export function tokenOptions(secret: string): JwtModuleOptions {
  if (Buffer.byteLength(secret.trim()) < 32) throw Error('JWT_SECRET must be at least 32 bytes');
  const scope = { issuer: 'booking-api', audience: 'booking-api' };
  return {
    secret,
    signOptions: { ...scope, algorithm: 'HS256', expiresIn: TOKEN_TTL_SECONDS },
    verifyOptions: { ...scope, algorithms: ['HS256'], maxAge: TOKEN_TTL_SECONDS },
  };
}
