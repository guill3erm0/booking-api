import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { apiError } from './api-error';

export function configureHttp(app: INestApplication) {
  app.setGlobalPrefix('v1');
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      exceptionFactory: () => apiError('INVALID_INPUT'),
    }),
  );
}
