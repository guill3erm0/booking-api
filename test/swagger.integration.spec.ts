import type { OpenAPIObject } from '@nestjs/swagger';
import { requiredEnv } from '../src/database/environment';
import { startBookingApp, type BookingApp } from './booking-app';

let app: BookingApp;
let document: OpenAPIObject;
const directory = '/v1/businesses';
const studio = directory + '/{slug}';
const appointments = studio + '/appointments';

beforeAll(async () => {
  app = await startBookingApp();
  const response = await fetch(app.url + '/docs-json');
  document = (await response.json()) as OpenAPIObject;
});

afterAll(async () => {
  await app?.close();
});

describe('Swagger', () => {
  it('serves the UI and assets locally', async () => {
    const response = await fetch(app.url + '/docs');
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('swagger-ui-bundle.js');
    for (const asset of ['swagger-ui.css', 'swagger-ui-bundle.js', 'swagger-ui-init.js']) {
      const file = await fetch(app.url + '/docs/' + asset);
      expect(file.status).toBe(200);
      await file.body?.cancel();
    }
  });

  it('documents only the v1 operations, with required business slugs and scoped Bearer auth', () => {
    expect(document.openapi).toMatch(/^3\./);
    expect(document.components?.securitySchemes?.bearer).toMatchObject({
      type: 'http',
      scheme: 'bearer',
    });
    const routes = [
      ['get', directory],
      ['post', studio + '/auth/register'],
      ['post', studio + '/auth/login'],
      ['get', studio + '/services'],
      ['get', studio + '/availability'],
      ['post', appointments],
      ['get', appointments + '/me'],
      ['get', appointments],
      ['patch', appointments + '/{id}/status'],
    ] as const;
    expect(Object.values(document.paths).flatMap((path) => Object.keys(path))).toHaveLength(
      routes.length,
    );
    for (const [method, path] of routes) {
      const operation = document.paths[path]?.[method];
      expect(operation).toBeDefined();
      if (path !== directory)
        expect(operation?.parameters).toContainEqual(
          expect.objectContaining({
            name: 'slug',
            in: 'path',
            required: true,
            schema: expect.objectContaining({ type: 'string' }),
          }),
        );
      expect(operation?.security ?? []).toEqual(
        path.startsWith(appointments) ? [{ bearer: [] }] : [],
      );
      const status = method === 'post' && !path.endsWith('/login') ? 201 : 200;
      expect(operation?.responses[status]).toMatchObject({
        content: { 'application/json': { schema: expect.any(Object) } },
      });
    }
  });

  it('documents the status PATCH, its UUID, input and transition errors', () => {
    const operation = document.paths[appointments + '/{id}/status']?.patch;
    expect(operation?.parameters).toContainEqual(
      expect.objectContaining({
        name: 'id',
        in: 'path',
        required: true,
        schema: expect.objectContaining({ type: 'string', format: 'uuid' }),
      }),
    );
    expect(operation?.requestBody).toMatchObject({
      required: true,
      content: { 'application/json': { schema: { $ref: '#/components/schemas/ChangeStatusDto' } } },
    });
    expect(document.components?.schemas?.ChangeStatusDto).toMatchObject({
      required: ['status'],
      properties: { status: { enum: expect.arrayContaining(['CONFIRMED', 'CANCELLED']) } },
    });
    expect(operation?.responses).toMatchObject({
      200: {
        content: {
          'application/json': { schema: { $ref: '#/components/schemas/AppointmentDto' } },
        },
      },
      400: expect.any(Object),
      401: expect.any(Object),
      403: expect.any(Object),
      404: expect.any(Object),
      409: {
        content: {
          'application/json': {
            examples: { INVALID_TRANSITION: { value: { code: 'INVALID_TRANSITION' } } },
          },
        },
      },
    });
  });

  it('describes query fields, write DTOs, permissions and the conflict payload', () => {
    const availability = document.paths[studio + '/availability']?.get;
    for (const name of ['date', 'serviceId']) {
      expect(availability?.parameters).toContainEqual(
        expect.objectContaining({ in: 'query', name, required: true }),
      );
    }
    const path = document.paths[appointments]!;
    expect(path.get?.parameters).toContainEqual(
      expect.objectContaining({ name: 'date', in: 'query', required: true }),
    );
    expect(path.post?.requestBody).toMatchObject({
      required: true,
      content: {
        'application/json': { schema: { $ref: '#/components/schemas/CreateAppointmentDto' } },
      },
    });
    expect(path.post?.responses).toMatchObject({
      400: expect.any(Object),
      401: expect.any(Object),
      403: expect.any(Object),
      404: expect.any(Object),
      409: {
        content: {
          'application/json': {
            examples: {
              SLOT_TAKEN: {
                value: { code: 'SLOT_TAKEN', message: 'That time is no longer available.' },
              },
            },
          },
        },
      },
    });
    const schemas = document.components?.schemas;
    for (const name of ['LoginDto', 'RegisterDto'])
      expect(schemas?.[name]).toMatchObject({
        required: expect.arrayContaining(['email', 'password']),
      });
    expect(schemas?.CreateAppointmentDto).toMatchObject({
      required: expect.arrayContaining(['startsAt', 'serviceId']),
    });
    expect(schemas?.AppointmentDto).toMatchObject({
      required: expect.arrayContaining(['id', 'serviceId', 'startsAt', 'endsAt', 'status']),
    });
    const json = JSON.stringify(document);
    for (const key of ['JWT_SECRET', 'SEED_PASSWORD', 'DATABASE_URL'] as const) {
      expect(json.includes(requiredEnv(key))).toBe(false);
    }
  });
});
