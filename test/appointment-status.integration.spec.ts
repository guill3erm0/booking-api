import { randomUUID } from 'node:crypto';
import type { AppointmentStatus } from '../src/generated/prisma/client';
import { startBookingApp, type BookingApp } from './booking-app';
import { loadRequests } from './fixtures';

let app: BookingApp;
let bookings: Awaited<ReturnType<typeof loadRequests>>;
let ana: string;
let bruno: string;
let admin: string;
let norteAdmin: string;

beforeAll(async () => {
  app = await startBookingApp();
  bookings = await loadRequests(app.db);
  ana = await app.login('ana');
  bruno = await app.login('bruno');
  admin = await app.login('admin');
  norteAdmin = await app.login('admin', 'norte');
});

afterEach(async () => {
  await app.db.appointment.deleteMany();
});

afterAll(async () => {
  await app?.close();
});

function book(status: AppointmentStatus = 'PENDING') {
  return app.db.appointment.create({ data: { ...bookings.ana, status } });
}

function patch(id: string, token: string | undefined, body: unknown, slug = 'luz') {
  return app.request(`/${slug}/appointments/${id}/status`, token, body, 'PATCH');
}

const notFound = { status: 404, body: { code: 'NOT_FOUND' } };
const invalidInput = { status: 400, body: { code: 'INVALID_INPUT' } };
const conflict = { status: 409, body: { code: 'INVALID_TRANSITION' } };

describe('concurrent PATCH requests', () => {
  it('always ends cancelled when the admin confirms and the owner cancels', async () => {
    const { id } = await book();
    const confirm = () => patch(id, admin, { status: 'CONFIRMED' });
    const [confirmation, cancellation] = await Promise.all([
      confirm(),
      patch(id, ana, { status: 'CANCELLED' }),
    ]);

    expect(cancellation).toMatchObject({ status: 200, body: { id, status: 'CANCELLED' } });
    if (confirmation.status === 200)
      expect(confirmation.body).toMatchObject({ id, status: 'CONFIRMED' });
    else expect(confirmation).toMatchObject(conflict);
    expect(await confirm()).toMatchObject(conflict);
    expect(await app.db.appointment.findMany()).toMatchObject([{ id, status: 'CANCELLED' }]);
  });

  it.each(['CONFIRMED', 'CANCELLED'] as const)(
    'applies two simultaneous requests for %s just once',
    async (status) => {
      const { id } = await book();
      const results = await Promise.all([
        patch(id, admin, { status }),
        patch(id, admin, { status }),
      ]);
      expect(results).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ status: 200, body: expect.objectContaining({ id, status }) }),
          expect.objectContaining({
            status: 409,
            body: expect.objectContaining({ code: 'INVALID_TRANSITION' }),
          }),
        ]),
      );
      expect(await app.db.appointment.findMany()).toMatchObject([{ id, status }]);
    },
  );
});

describe('appointment status', () => {
  it.each([
    ['admin', 'PENDING', 'CONFIRMED'],
    ['admin', 'PENDING', 'CANCELLED'],
    ['admin', 'CONFIRMED', 'CANCELLED'],
    ['owner', 'PENDING', 'CANCELLED'],
    ['owner', 'CONFIRMED', 'CANCELLED'],
  ] as const)(
    'lets the %s change %s to %s and returns only public booking fields',
    async (role, from, status) => {
      const row = await book(from);
      const token = role === 'admin' ? admin : ana;
      expect(await patch(row.id, token, { status })).toEqual({
        status: 200,
        body: {
          id: row.id,
          serviceId: row.serviceId,
          startsAt: row.startsAt.toISOString(),
          endsAt: row.endsAt.toISOString(),
          status,
        },
      });
      expect(await app.db.appointment.findMany()).toEqual([{ ...row, status }]);
    },
  );

  it('rejects anonymous changes and customer confirmation before writing', async () => {
    const row = await book();
    expect(await patch(row.id, undefined, { status: 'CANCELLED' })).toMatchObject({
      status: 401,
      body: { code: 'UNAUTHORIZED' },
    });
    expect(await patch(row.id, ana, { status: 'CONFIRMED' })).toMatchObject({
      status: 403,
      body: { code: 'FORBIDDEN' },
    });
    expect(await app.db.appointment.findMany()).toEqual([row]);
  });

  it.each(['PENDING', 'CANCELLED'] as const)(
    'hides a %s appointment from another owner and another studio',
    async (status) => {
      const row = await book(status);
      const cancel = { status: 'CANCELLED' };
      expect(await patch(row.id, bruno, cancel)).toMatchObject(notFound);
      expect(await patch(row.id, norteAdmin, cancel)).toMatchObject(notFound);
      expect(await patch(row.id, norteAdmin, { status: 'CONFIRMED' }, 'norte')).toMatchObject(
        notFound,
      );
      expect(await patch(randomUUID(), admin, cancel)).toMatchObject(notFound);
      expect(await app.db.appointment.findMany()).toEqual([row]);
    },
  );

  it.each([
    ['PENDING', 'PENDING'],
    ['CONFIRMED', 'CONFIRMED'],
    ['CONFIRMED', 'PENDING'],
    ['CANCELLED', 'CONFIRMED'],
    ['CANCELLED', 'CANCELLED'],
    ['CANCELLED', 'PENDING'],
  ] as const)('refuses %s to %s without rewriting history', async (from, status) => {
    const row = await book(from);
    expect(await patch(row.id, admin, { status })).toMatchObject(conflict);
    expect(await app.db.appointment.findMany()).toEqual([row]);
  });

  it.each(['2027-01-08T08:00:00Z', '2027-01-08T07:59:59Z', '2026-03-10T09:00:00Z'])(
    'freezes appointments starting at %s',
    async (date) => {
      const startsAt = new Date(date);
      const endsAt = new Date(startsAt.getTime() + 45 * 60000);
      const row = await app.db.appointment.create({ data: { ...bookings.ana, startsAt, endsAt } });
      expect(await patch(row.id, admin, { status: 'CONFIRMED' })).toMatchObject(conflict);
      expect(await patch(row.id, ana, { status: 'CANCELLED' })).toMatchObject(conflict);
      expect(await app.db.appointment.findMany()).toEqual([row]);
    },
  );

  it('requires a UUID in the path', async () => {
    expect(await patch('invalid-id', admin, { status: 'CANCELLED' })).toMatchObject(invalidInput);
  });

  it.each([
    {},
    { status: null },
    { status: 'cancelled' },
    { status: 'FINISHED' },
    { status: ['CONFIRMED'] },
    { status: 'CANCELLED', customerId: randomUUID() },
    { status: 'CANCELLED', businessId: randomUUID() },
    { status: 'CONFIRMED', role: 'ADMIN' },
    { status: 'CANCELLED', startsAt: '2028-01-01T10:00:00Z' },
  ])('rejects invalid status or extra properties %j', async (body) => {
    const row = await book();
    expect(await patch(row.id, admin, body)).toMatchObject(invalidInput);
    expect(await app.db.appointment.findMany()).toEqual([row]);
  });
});
