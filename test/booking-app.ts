import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { seedStudios } from '../prisma/seed-studios';
import { AppModule } from '../src/app.module';
import { Clock } from '../src/availability/clock';
import { createDatabase } from '../src/database/client';
import { requiredEnv } from '../src/database/environment';
import { configureHttp } from '../src/http';
import { configureSwagger } from '../src/openapi/swagger';
import { testDatabaseUrl } from './fixtures';

export async function startBookingApp() {
  const db = createDatabase(testDatabaseUrl());
  await seedStudios(db, requiredEnv('SEED_PASSWORD'));
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Clock)
    .useValue({ now: () => new Date('2027-01-08T08:00:00Z') })
    .compile();
  const app = module.createNestApplication();
  configureHttp(app);
  configureSwagger(app);
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();

  async function request(
    path: string,
    token?: string,
    body?: unknown,
    method: 'GET' | 'POST' | 'PATCH' = body === undefined ? 'GET' : 'POST',
  ) {
    const response = await fetch(url + '/v1/businesses' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: 'Bearer ' + token }),
      },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as unknown };
  }

  async function login(account: string, slug = 'luz') {
    const result = await request(`/${slug}/auth/login`, undefined, {
      email: account + '@example.test',
      password: requiredEnv('SEED_PASSWORD'),
    });
    expect(result.status).toBe(200);
    return (result.body as { accessToken: string }).accessToken;
  }

  async function close() {
    await app.close();
    await db.$disconnect();
  }

  return { db, request, login, close, url };
}

export type BookingApp = Awaited<ReturnType<typeof startBookingApp>>;
