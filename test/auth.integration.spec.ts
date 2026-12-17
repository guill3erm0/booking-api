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
import { AccessProbeController } from './access-probe.controller';
import { testDatabaseUrl } from './fixtures';

const db = createDatabase(testDatabaseUrl());
const seedPassword = requiredEnv('SEED_PASSWORD');
const password = randomBytes(24).toString('hex');
let app: INestApplication;
let baseUrl: string;

beforeAll(async () => {
  await seedStudios(db, seedPassword);
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [AccessProbeController],
  }).compile();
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

async function probe(slug: string, route: string, authorization?: string) {
  const response = await fetch(`${baseUrl}/${slug}/probe/${route}`, {
    headers: authorization ? { authorization } : {},
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

async function bearer(slug: string, email: string, secret = seedPassword) {
  const result = await post(slug, 'login', { email, password: secret });
  expect(result.status).toBe(200);
  return 'Bearer ' + String(result.body.accessToken);
}

describe('authorization', () => {
  let ana: string;
  let admin: string;
  beforeAll(async () => {
    ana = await bearer('luz', 'ana@example.test');
    admin = await bearer('norte', 'admin@example.test');
  });

  it('protects routes by default and exposes only the verified principal', async () => {
    const user = await db.user.findFirstOrThrow({
      where: { business: { slug: 'luz' }, emailNormalized: 'ana@example.test' },
    });
    expect(await probe('luz', 'identity', ana)).toEqual({
      status: 200,
      body: { id: user.id, businessId: user.businessId, role: 'CUSTOMER' },
    });
  });

  it.each([undefined, 'Basic abc', 'Bearer not-a-token', 'Bearer a b'])(
    'rejects missing and malformed authorization headers %#',
    async (header) => {
      expect(await probe('luz', 'identity', header)).toMatchObject({
        status: 401,
        body: { code: 'UNAUTHORIZED' },
      });
    },
  );

  it('allows the requested role and forbids the other one in the same business', async () => {
    expect((await probe('luz', 'customer', ana)).status).toBe(200);
    expect((await probe('norte', 'admin', admin)).status).toBe(200);
    expect(await probe('luz', 'admin', ana)).toMatchObject({
      status: 403,
      body: { code: 'FORBIDDEN' },
    });
    expect(await probe('norte', 'customer', admin)).toMatchObject({
      status: 403,
      body: { code: 'FORBIDDEN' },
    });
  });

  it('checks the business before the role, including for admins', async () => {
    const missing = await probe('missing', 'admin', admin);
    expect(missing).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } });
    expect(await probe('luz', 'admin', admin)).toEqual(missing);
    expect(await probe('norte', 'admin', ana)).toEqual(missing);
    expect(await probe('norte', 'identity', ana)).toEqual(missing);
  });

  it('rejects invalid signatures, scope, algorithm, lifetime and claims', async () => {
    const user = await db.user.findFirstOrThrow({
      where: { business: { slug: 'luz' }, emailNormalized: 'ana@example.test' },
    });
    const jwt = new JwtService({ secret: process.env.JWT_SECRET });
    const payload = {
      sub: user.id,
      businessId: user.businessId,
      role: user.role,
      iss: 'booking-api',
      aud: 'booking-api',
    };
    const tokens = [
      jwt.sign(payload, { expiresIn: -1 }),
      jwt.sign(payload),
      jwt.sign(payload, { algorithm: 'HS384', expiresIn: 60 }),
      jwt.sign(payload, { secret: randomBytes(32), expiresIn: 60 }),
      jwt.sign({ ...payload, aud: 'different' }, { expiresIn: 60 }),
      jwt.sign({ ...payload, iss: 'different' }, { expiresIn: 60 }),
      jwt.sign({ ...payload, sub: 'invalid' }, { expiresIn: 60 }),
      jwt.sign({ ...payload, role: 'ADMIN' }, { expiresIn: 60 }),
    ];
    for (const token of tokens) {
      expect(await probe('luz', 'identity', 'Bearer ' + token)).toMatchObject({
        status: 401,
        body: { code: 'UNAUTHORIZED' },
      });
    }
  });

  it('rejects a token when the account role changes or the account disappears', async () => {
    const email = 'revoked@auth.test';
    const result = await post('luz', 'register', { email, password });
    const token = await bearer('luz', email, password);
    const user = await db.user.findFirstOrThrow({ where: { id: String(result.body.id) } });
    const where = { businessId_id: { businessId: user.businessId, id: user.id } };
    await db.user.update({ where, data: { role: 'ADMIN' } });
    expect((await probe('luz', 'identity', token)).status).toBe(401);
    const newToken = await bearer('luz', email, password);
    await db.user.delete({ where });
    expect((await probe('luz', 'identity', newToken)).status).toBe(401);
  });
});
