import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { errors } from '../api-error';

type ErrorCode = keyof typeof errors;

export function ApiErrors(...codes: ErrorCode[]) {
  const groups = Map.groupBy(codes, (code) => errors[code][0]);
  const responses = Array.from(groups, ([status, keys]) =>
    ApiResponse({
      status,
      description: keys.join(' or '),
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['code', 'message'],
            properties: { code: { type: 'string', enum: keys }, message: { type: 'string' } },
          },
          examples: Object.fromEntries(
            keys.map((code) => [code, { value: { code, message: errors[code][1] } }]),
          ),
        },
      },
    }),
  );
  return applyDecorators(...responses);
}
