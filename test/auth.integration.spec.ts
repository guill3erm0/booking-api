import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { verify } from '@node-rs/argon2';
import { seedStudios } from '../prisma/seed-studios';
import { AppModule } from '../src/app.module';
import { createDatabase } from '../src/database/client';
import { requiredEnv } from '../src/database/environment';
import { configureHttp } from '../src/http';
import { testDatabaseUrl } from './fixtures';

const db = createDatabase(testDatabaseUrl());
const seedPassword = requiredEnv('SEED_PASSWORD');
const password = randomBytes(24).toString('hex');
let app: INestApplication;
let baseUrl: string;

beforeAll(async () => {
  await seedStudios(db, seedPassword);
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configureHttp(app);
  await app.listen(0, '127.0.0.1');
  baseUrl = (await app.getUrl()) + '/v1/businesses';
});

afterAll(async () => {
  await app?.close();
  await db.user.deleteMany({ where: { emailNormalized: { endsWith: '@auth.test' } } });
  await db.$disconnect();
});

async function post(slug: string, action: 'register' | 'login', body: unknown) {
  const response = await fetch(`${baseUrl}/${slug}/auth/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe('registration', () => {
  it('creates only a customer and returns only the id and normalized email', async () => {
    const result = await post('luz', 'register', { email: '  Ana@Auth.TEST ', password });
    expect(result.status).toBe(201);
    expect(result.body).toEqual({ id: expect.any(String), email: 'ana@auth.test' });
    const user = await db.user.findFirstOrThrow({
      where: { business: { slug: 'luz' }, emailNormalized: 'ana@auth.test' },
    });
    expect(user.id).toBe(result.body.id);
    expect(user.role).toBe('CUSTOMER');
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verify(user.passwordHash, password)).toBe(true);
  });

  it('lets the database arbitrate a race for a normalized email within one business', async () => {
    const results = await Promise.all(
      ['same@auth.test', ' SAME@AUTH.TEST '].map((email) =>
        post('luz', 'register', { email, password }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)?.body).toMatchObject({ code: 'EMAIL_IN_USE' });
    expect((await post('norte', 'register', { email: 'same@auth.test', password })).status).toBe(
      201,
    );
  });

  it.each([
    { email: 'invalid', password },
    { email: 'x@auth.test', password: 'short' },
    { email: 'x@auth.test', password: 'x'.repeat(129) },
    { email: 123, password },
    { email: 'x@auth.test', password: 123 },
    { email: 'x@auth.test', password, role: 'ADMIN' },
    { email: 'x@auth.test', password, businessId: 'norte' },
    { email: 'x@auth.test', password, customerId: 'other' },
  ])('rejects invalid input and caller-supplied privileges %#', async (body) => {
    const result = await post('luz', 'register', body);
    expect(result).toMatchObject({
      status: 400,
      body: { code: 'INVALID_INPUT', message: expect.any(String) },
    });
    expect(JSON.stringify(result.body)).not.toContain(password);
  });

  it('does not create a missing business', async () => {
    const result = await post('missing', 'register', { email: 'none@auth.test', password });
    expect(result).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } });
  });
});
