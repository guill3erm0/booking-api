import { requiredEnv } from '../src/database/environment';
import { startBookingApp, type BookingApp } from './booking-app';
import { loadRequests } from './fixtures';

let app: BookingApp;
let bookings: Awaited<ReturnType<typeof loadRequests>>;
let ana: string;
let bruno: string;
let admin: string;
let norte: string;

const route = '/luz/appointments';
const start = '2027-01-11T09:00:00.000Z';

async function login(account: string, slug = 'luz') {
  const result = await app.request(`/${slug}/auth/login`, undefined, {
    email: account + '@example.test',
    password: requiredEnv('SEED_PASSWORD'),
  });
  expect(result.status).toBe(200);
  return (result.body as { accessToken: string }).accessToken;
}

beforeAll(async () => {
  app = await startBookingApp();
  bookings = await loadRequests(app.db);
  ana = await login('ana');
  bruno = await login('bruno');
  admin = await login('admin');
  norte = await login('ana', 'norte');
});

afterEach(async () => {
  await app.db.appointment.deleteMany();
});

afterAll(async () => {
  await app?.close();
});

function portrait(startsAt = start) {
  return { serviceId: bookings.ana.serviceId, startsAt };
}

describe('create appointment', () => {
  it('accepts a listed start, derives the end and owner, and removes the slot', async () => {
    const availability = `/luz/availability?serviceId=${bookings.ana.serviceId}&date=2027-01-11`;
    const before = await app.request(availability);
    const { startsAt } = (before.body as { slots: { startsAt: string }[] }).slots[4]!;
    expect(startsAt).toBe(start);
    const result = await app.request(route, ana, portrait(startsAt));
    expect(result).toEqual({
      status: 201,
      body: {
        id: expect.any(String),
        ...portrait(),
        endsAt: '2027-01-11T09:45:00.000Z',
        status: 'PENDING',
      },
    });
    expect(await app.db.appointment.findFirstOrThrow()).toMatchObject(bookings.ana);
    const after = await app.request(availability);
    expect((after.body as { slots: unknown[] }).slots).not.toContainEqual(
      expect.objectContaining({ startsAt }),
    );
  });

  it('normalizes offsets, accepts adjacency and lets Norte use the same time', async () => {
    const response = await app.request(route, ana, portrait('2027-01-11T10:00:00+01:00'));
    expect(response).toMatchObject({ status: 201, body: { startsAt: start } });
    const { adjacent, other } = bookings;
    expect(
      (
        await app.request(route, bruno, {
          serviceId: adjacent.serviceId,
          startsAt: adjacent.startsAt,
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await app.request('/norte/appointments', norte, {
          serviceId: other.serviceId,
          startsAt: start,
        })
      ).status,
    ).toBe(201);
    expect(await app.db.appointment.count()).toBe(3);
  });

  it.each([start, '2027-01-11T09:30:00Z'])(
    'keeps one row after concurrent POSTs when Bruno starts at %s',
    async (startsAt) => {
      const results = await Promise.all([
        app.request(route, ana, portrait()),
        app.request(route, bruno, { serviceId: bookings.bruno.serviceId, startsAt }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(results.find((r) => r.status === 409)?.body).toEqual({
        code: 'SLOT_TAKEN',
        message: 'That time is no longer available.',
      });
      const rows = await app.db.appointment.findMany();
      expect(rows).toHaveLength(1);
      expect(results.find((r) => r.status === 201)?.body).toMatchObject({
        id: rows[0]!.id,
        status: 'PENDING',
      });
    },
  );

  it('requires a customer in this studio and a matching service', async () => {
    for (const [token, status, code] of [
      [undefined, 401, 'UNAUTHORIZED'],
      [admin, 403, 'FORBIDDEN'],
      [norte, 404, 'NOT_FOUND'],
    ] as const) {
      expect(await app.request(route, token, portrait())).toMatchObject({ status, body: { code } });
    }
    const foreign = { serviceId: bookings.other.serviceId };
    expect(await app.request(route, ana, { ...foreign, startsAt: 'invalid' })).toMatchObject({
      status: 400,
      body: { code: 'INVALID_INPUT' },
    });
    expect(
      await app.request(route, ana, { ...foreign, startsAt: '2020-01-01T10:00:00Z' }),
    ).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } });
    expect(await app.db.appointment.count()).toBe(0);
  });

  it.each([
    { endsAt: start },
    { customerId: 'other' },
    { businessId: 'norte' },
    { role: 'ADMIN' },
    { status: 'CONFIRMED' },
    { serviceId: 'invalid' },
    { startsAt: null },
    { startsAt: '2027-01-11T10:00:00' },
    { startsAt: '2027-02-29T10:00:00Z' },
  ])('rejects invalid or server-owned fields %j', async (fields) => {
    expect(await app.request(route, ana, { ...portrait(), ...fields })).toMatchObject({
      status: 400,
      body: { code: 'INVALID_INPUT' },
    });
    expect(await app.db.appointment.count()).toBe(0);
  });

  it.each([
    ['2027-01-08T08:00:00Z', 'OUTSIDE_BOOKING_WINDOW'],
    ['2027-02-07T09:00:00Z', 'OUTSIDE_BOOKING_WINDOW'],
    ['2027-01-11T09:07:00Z', 'INVALID_SLOT'],
    ['2027-01-11T11:30:00Z', 'INVALID_SLOT'],
    ['2027-01-10T09:00:00Z', 'INVALID_SLOT'],
  ])('checks the calendar before occupancy for %s', async (value, code) => {
    await app.db.appointment.create({ data: bookings.ana });
    expect(await app.request(route, ana, portrait(value))).toMatchObject({
      status: 400,
      body: { code },
    });
    expect(await app.db.appointment.count()).toBe(1);
  });
});

describe('appointment lists', () => {
  const mine = route + '/me';
  const agenda = route + '?date=2027-01-11';

  it('returns empty arrays for an empty history or day', async () => {
    expect(await app.request(mine, ana)).toEqual({ status: 200, body: [] });
    expect(await app.request(agenda, admin)).toEqual({ status: 200, body: [] });
  });

  it('includes cancellations in chronological order and isolates owners and studios', async () => {
    const { ana: portrait, adjacent, other } = bookings;
    const later = await app.db.appointment.create({
      data: { ...adjacent, customerId: portrait.customerId, status: 'CANCELLED' },
    });
    const first = await app.db.appointment.create({ data: { ...portrait, status: 'CONFIRMED' } });
    const second = await app.db.appointment.create({ data: adjacent });
    await app.db.appointment.create({ data: other });

    const confirmed = {
      id: first.id,
      serviceId: portrait.serviceId,
      startsAt: start,
      endsAt: '2027-01-11T09:45:00.000Z',
      status: 'CONFIRMED',
    };
    const pending = {
      id: second.id,
      serviceId: adjacent.serviceId,
      startsAt: adjacent.startsAt.toISOString(),
      endsAt: adjacent.endsAt.toISOString(),
      status: 'PENDING',
    };
    const cancelled = { ...pending, id: later.id, status: 'CANCELLED' };
    expect(await app.request(mine, ana)).toEqual({ status: 200, body: [confirmed, cancelled] });
    expect(await app.request(mine, bruno)).toEqual({ status: 200, body: [pending] });

    const sameStart = [
      { ...pending, customerId: adjacent.customerId },
      { ...cancelled, customerId: portrait.customerId },
    ].sort((a, b) => a.id.localeCompare(b.id));
    expect(await app.request(agenda, admin)).toEqual({
      status: 200,
      body: [{ ...confirmed, customerId: portrait.customerId }, ...sameStart],
    });
  });

  it.each([
    ['2026-03-29', '2026-03-28T23:00:00Z', '2026-03-29T22:00:00Z'],
    ['2026-10-25', '2026-10-24T22:00:00Z', '2026-10-25T23:00:00Z'],
  ])('selects starts between local midnights on historical date %s', async (date, begin, end) => {
    // Insert boundary fixtures directly so business hours do not hide timezone mistakes.
    const times = [
      Date.parse(begin) - 60000,
      Date.parse(begin),
      Date.parse(end) - 60000,
      Date.parse(end),
    ];
    await app.db.appointment.createMany({
      data: times.map((time) => ({
        ...bookings.ana,
        startsAt: new Date(time),
        endsAt: new Date(time + 60000),
      })),
    });
    const response = await app.request(route + '?date=' + date, admin);
    expect(response.status).toBe(200);
    expect((response.body as { startsAt: string }[]).map((row) => row.startsAt)).toEqual(
      times.slice(1, 3).map((time) => new Date(time).toISOString()),
    );
  });

  it.each(['', '?date=2027-02-29', '?date=2027-01-11T00:00:00Z', '?date=2027-01-11&customerId=x'])(
    'requires one valid local date, got "%s"',
    async (query) => {
      expect(await app.request(route + query, admin)).toMatchObject({
        status: 400,
        body: { code: 'INVALID_INPUT' },
      });
    },
  );

  it('checks membership and role before returning even an empty list', async () => {
    const norteAdmin = await login('admin', 'norte');
    for (const [path, token, status, code] of [
      [mine, undefined, 401, 'UNAUTHORIZED'],
      [agenda, undefined, 401, 'UNAUTHORIZED'],
      [mine, admin, 403, 'FORBIDDEN'],
      [agenda, ana, 403, 'FORBIDDEN'],
      [mine, norte, 404, 'NOT_FOUND'],
      [agenda, norteAdmin, 404, 'NOT_FOUND'],
    ] as const) {
      expect(await app.request(path, token)).toMatchObject({ status, body: { code } });
    }
  });
});
