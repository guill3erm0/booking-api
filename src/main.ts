import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureHttp } from './http';
import { configureSwagger } from './openapi/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureHttp(app);
  configureSwagger(app);
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 3000), '127.0.0.1');
}

void bootstrap();
