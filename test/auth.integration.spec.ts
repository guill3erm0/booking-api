import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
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

describe('login', () => {
  it.each([
    ['ana', 'CUSTOMER'],
    ['admin', 'ADMIN'],
  ])('signs an expiring business token for %s', async (name, role) => {
    const email = name + '@example.test';
    const result = await post('luz', 'login', {
      email: ' ' + email.toUpperCase() + ' ',
      password: seedPassword,
    });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ accessToken: expect.any(String), expiresIn: 900 });
    const user = await db.user.findFirstOrThrow({
      where: { emailNormalized: email, business: { slug: 'luz' } },
    });
    const jwt = new JwtService({ secret: process.env.JWT_SECRET });
    const claims = jwt.verify(String(result.body.accessToken), {
      algorithms: ['HS256'],
      issuer: 'booking-api',
      audience: 'booking-api',
    });
    expect(claims).toEqual({
      sub: user.id,
      businessId: user.businessId,
      role,
      iat: expect.any(Number),
      exp: expect.any(Number),
      iss: 'booking-api',
      aud: 'booking-api',
    });
    expect(claims.exp - claims.iat).toBe(result.body.expiresIn);
  });

  it('uses the same unauthorized response for unknown users and incorrect passwords', async () => {
    const wrong = await post('luz', 'login', { email: 'ana@example.test', password: 'wrong' });
    const missing = await post('luz', 'login', { email: 'missing@auth.test', password });
    expect(wrong).toMatchObject({ status: 401, body: { code: 'UNAUTHORIZED' } });
    expect(missing).toEqual(wrong);
  });

  it('authenticates independent passwords for the same email in two businesses', async () => {
    const email = 'scope@auth.test';
    const other = randomBytes(18).toString('hex');
    await post('luz', 'register', { email, password });
    await post('norte', 'register', { email, password: other });
    expect((await post('luz', 'login', { email, password })).status).toBe(200);
    expect((await post('norte', 'login', { email, password })).status).toBe(401);
    expect((await post('norte', 'login', { email, password: other })).status).toBe(200);
  });

  it('rejects credentials for an unknown business', async () => {
    expect(
      await post('missing', 'login', { email: 'ana@example.test', password: seedPassword }),
    ).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } });
  });

  it('rejects an injected role at login', async () => {
    expect(
      await post('luz', 'login', {
        email: 'ana@example.test',
        password: seedPassword,
        role: 'ADMIN',
      }),
    ).toMatchObject({ status: 400, body: { code: 'INVALID_INPUT' } });
  });
});
