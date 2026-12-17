import { studios } from '../prisma/data/studios';
import { startBookingApp, type BookingApp } from './booking-app';

let app: BookingApp;

beforeAll(async () => {
  app = await startBookingApp();
});

afterAll(async () => {
  await app?.close();
});

describe('public catalog', () => {
  it('lists only public business fields in slug order', async () => {
    expect(await app.request('')).toEqual({
      status: 200,
      body: studios.map(({ slug, name, timeZone }) => ({ slug, name, timeZone })),
    });
  });

  it.each(studios)('lists only the services of $slug', async ({ slug, services }) => {
    const response = await app.request('/' + slug + '/services');
    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(services.length);
    expect(response.body).toEqual(expect.arrayContaining(services));
  });

  it('distinguishes malformed slugs from unknown studios', async () => {
    expect(await app.request('/Luz/services')).toMatchObject({
      status: 400,
      body: { code: 'INVALID_INPUT' },
    });
    expect(await app.request('/unknown/services')).toMatchObject({
      status: 404,
      body: { code: 'NOT_FOUND' },
    });
  });

  it('does not expose a route to create a service', async () => {
    const result = await app.request('/luz/services', undefined, {
      name: 'new',
      durationMinutes: 45,
    });
    expect(result.status).toBe(404);
  });
});
