import { HttpException } from '@nestjs/common';

const errors = {
  INVALID_INPUT: [400, 'Invalid request.'],
  UNAUTHORIZED: [401, 'Authentication failed.'],
  FORBIDDEN: [403, 'Access denied.'],
  NOT_FOUND: [404, 'Resource not found.'],
  EMAIL_IN_USE: [409, 'Email already in use for this business.'],
} as const;

export function apiError(code: keyof typeof errors): HttpException {
  const [status, message] = errors[code];
  return new HttpException({ code, message }, status);
}
