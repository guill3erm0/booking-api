import { HttpException } from '@nestjs/common';

export const errors = {
  INVALID_INPUT: [400, 'Invalid request.'],
  OUTSIDE_BOOKING_WINDOW: [400, 'Choose a future time within the 30-day booking window.'],
  INVALID_SLOT: [400, 'Choose a valid start within opening hours.'],
  UNAUTHORIZED: [401, 'Authentication failed.'],
  FORBIDDEN: [403, 'Access denied.'],
  NOT_FOUND: [404, 'Resource not found.'],
  EMAIL_IN_USE: [409, 'Email already in use for this business.'],
  SLOT_TAKEN: [409, 'That time is no longer available.'],
  INVALID_TRANSITION: [409, 'This appointment cannot change to the requested status.'],
} as const;

export function apiError(code: keyof typeof errors): HttpException {
  const [status, message] = errors[code];
  return new HttpException({ code, message }, status);
}
