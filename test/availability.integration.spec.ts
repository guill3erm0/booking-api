import { startBookingApp, type BookingApp } from './booking-app';
import { loadRequests } from './fixtures';

let app: BookingApp;
let bookings: Awaited<ReturnType<typeof loadRequests>>;

beforeAll(async () => {
  app = await startBookingApp();
  bookings = await loadRequests(app.db);
});

afterEach(async () => {
  await app.db.appointment.deleteMany();
});

afterAll(async () => {
  await app?.close();
});

function slots(serviceId: string, date = '2027-01-11', slug = 'luz') {
  return app.request(`/${slug}/availability?serviceId=${serviceId}&date=${date}`);
}

describe('public availability', () => {
  it.each(['PENDING', 'CONFIRMED'] as const)(
    'removes a %s portrait across services and returns only UTC slots',
    async (status) => {
      const { ana, bruno, other } = bookings;
      await app.db.appointment.create({ data: { ...ana, status } });
      const response = await slots(bruno.serviceId);
      expect(response).toEqual({
        status: 200,
        body: { date: '2027-01-11', timeZone: 'Europe/Madrid', slots: expect.any(Array) },
      });
      const body = response.body as { slots: unknown[] };
      expect(body.slots).toHaveLength(22);
      expect(body.slots.slice(2, 4)).toEqual([
        { startsAt: '2027-01-11T08:30:00.000Z', endsAt: '2027-01-11T09:00:00.000Z' },
        { startsAt: '2027-01-11T09:45:00.000Z', endsAt: '2027-01-11T10:15:00.000Z' },
      ]);
      const norte = await slots(other.serviceId, '2027-01-11', 'norte');
      expect(norte.body).toMatchObject({
        slots: expect.arrayContaining([
          { startsAt: '2027-01-11T09:00:00.000Z', endsAt: '2027-01-11T10:00:00.000Z' },
        ]),
      });
    },
  );

  it('ignores a cancellation and an active appointment at the other studio', async () => {
    const { ana, bruno, other } = bookings;
    await app.db.appointment.createMany({ data: [{ ...ana, status: 'CANCELLED' }, other] });
    const result = await slots(bruno.serviceId);
    expect(result.status).toBe(200);
    expect((result.body as { slots: unknown[] }).slots).toHaveLength(26);
  });

  it('returns an empty Sunday and excludes the current instant on Friday', async () => {
    const { serviceId } = bookings.ana;
    expect(await slots(serviceId, '2027-01-10')).toEqual({
      status: 200,
      body: { date: '2027-01-10', timeZone: 'Europe/Madrid', slots: [] },
    });
    const today = await slots(serviceId, '2027-01-08');
    expect((today.body as { slots: unknown[] }).slots[0]).toEqual({
      startsAt: '2027-01-08T08:15:00.000Z',
      endsAt: '2027-01-08T09:00:00.000Z',
    });
  });

  it('hides foreign services and unknown businesses', async () => {
    expect(await slots(bookings.other.serviceId)).toMatchObject({
      status: 404,
      body: { code: 'NOT_FOUND' },
    });
    expect(await slots(bookings.ana.serviceId, '2027-01-11', 'missing')).toMatchObject({
      status: 404,
      body: { code: 'NOT_FOUND' },
    });
  });

  it.each(['2027-01-07', '2027-02-07'])('rejects %s outside the 30 local days', async (date) => {
    expect(await slots(bookings.ana.serviceId, date)).toMatchObject({
      status: 400,
      body: { code: 'OUTSIDE_BOOKING_WINDOW' },
    });
  });

  it.each([
    '',
    'date=2027-01-11',
    'serviceId=bad&date=2027-01-11',
    'serviceId=ID&date=2027-02-29',
    'serviceId=ID&date=2027-01-11&customerId=x',
    'serviceId=ID&date=2027-01-11&date=2027-01-12',
  ])('rejects invalid query "%s"', async (query) => {
    expect(
      await app.request('/luz/availability?' + query.replace('ID', bookings.ana.serviceId)),
    ).toMatchObject({ status: 400, body: { code: 'INVALID_INPUT' } });
  });
});
