import { requiredEnv } from '../src/database/environment';
import { startBookingApp, type BookingApp } from './booking-app';

let app: BookingApp;
const account = 'booking-flow';
const email = account + '@example.test';
const appointments = '/luz/appointments';

beforeAll(async () => {
  app = await startBookingApp();
});

afterAll(async () => {
  if (!app) return;
  await app.db.appointment.deleteMany();
  await app.db.user.deleteMany({ where: { emailNormalized: email } });
  await app.close();
});

async function freeStarts(serviceId: string) {
  const result = await app.request(`/luz/availability?serviceId=${serviceId}&date=2027-01-11`);
  expect(result.status).toBe(200);
  return (result.body as { slots: { startsAt: string }[] }).slots.map((slot) => slot.startsAt);
}

it('booking lifecycle: register, log in, book, confirm, cancel and rebook the released slot', async () => {
  const registration = await app.request('/luz/auth/register', undefined, {
    email,
    password: requiredEnv('SEED_PASSWORD'),
  });
  expect(registration.status).toBe(201);
  const owner = await app.login(account);
  const admin = await app.login('admin');
  const bruno = await app.login('bruno');

  const services = await app.request('/luz/services');
  expect(services.status).toBe(200);
  const portrait = (services.body as { id: string; durationMinutes: number }[]).find(
    (service) => service.durationMinutes === 45,
  )!;
  const serviceId = portrait.id;
  const startsAt = (await freeStarts(serviceId))[0]!;
  const request = { serviceId, startsAt };
  const first = await app.request(appointments, owner, request);
  expect(first).toMatchObject({ status: 201, body: { ...request, status: 'PENDING' } });
  const { id } = first.body as { id: string };
  const path = `${appointments}/${id}/status`;
  expect(await freeStarts(serviceId)).not.toContain(startsAt);

  const confirmed = await app.request(path, admin, { status: 'CONFIRMED' }, 'PATCH');
  expect(confirmed).toMatchObject({ status: 200, body: { id, status: 'CONFIRMED' } });
  expect(await freeStarts(serviceId)).not.toContain(startsAt);
  expect(await app.request(appointments, bruno, request)).toMatchObject({
    status: 409,
    body: { code: 'SLOT_TAKEN' },
  });

  const cancelled = await app.request(path, owner, { status: 'CANCELLED' }, 'PATCH');
  expect(cancelled).toMatchObject({ status: 200, body: { id, status: 'CANCELLED' } });
  expect(await freeStarts(serviceId)).toContain(startsAt);
  const second = await app.request(appointments, bruno, request);
  expect(second).toMatchObject({ status: 201, body: { ...request, status: 'PENDING' } });
  expect(await freeStarts(serviceId)).not.toContain(startsAt);

  expect(await app.request(path, admin, { status: 'CONFIRMED' }, 'PATCH')).toMatchObject({
    status: 409,
    body: { code: 'INVALID_TRANSITION' },
  });
  expect((await app.request(appointments + '/me', owner)).body).toEqual([cancelled.body]);
  expect((await app.request(appointments + '/me', bruno)).body).toEqual([second.body]);
  const agenda = await app.request(appointments + '?date=2027-01-11', admin);
  expect(agenda.body).toHaveLength(2);
  expect(agenda.body).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id, status: 'CANCELLED' }),
      expect.objectContaining({ id: (second.body as { id: string }).id, status: 'PENDING' }),
    ]),
  );
});
