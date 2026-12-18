import { startBookingApp, type BookingApp } from './booking-app';
import { loadRequests } from './fixtures';

let app: BookingApp;
let bookings: Awaited<ReturnType<typeof loadRequests>>;
let ana: string;
let bruno: string;

const route = '/luz/appointments';
const localTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Madrid',
  hour: '2-digit',
  minute: '2-digit',
});

beforeAll(async () => {
  app = await startBookingApp();
  bookings = await loadRequests(app.db);
  ana = await app.login('ana');
  bruno = await app.login('bruno');
});

afterEach(async () => {
  await app.db.appointment.deleteMany();
});

afterAll(async () => {
  await app?.close();
});

type SlotRequest = { serviceId: string; startsAt: string };
type Response = Awaited<ReturnType<BookingApp['request']>>;

function describePost(name: string, slot: SlotRequest, result: Response) {
  const { status, code } = result.body as { status?: string; code?: string };
  const time = localTime.format(new Date(slot.startsAt));
  return `POST  ${name.padEnd(6)} ${time}    ${result.status} ${status ?? code}`;
}

async function isAvailable({ serviceId, startsAt }: SlotRequest) {
  const result = await app.request(`/luz/availability?serviceId=${serviceId}&date=2027-01-11`);
  expect(result.status).toBe(200);
  const { slots } = result.body as { slots: { startsAt: string }[] };
  return slots.some((slot) => slot.startsAt === startsAt);
}

it.each(['same start', 'partial overlap'])(
  'keeps one row after concurrent POSTs with %s and frees both starts on cancellation',
  async (scenario) => {
    const first = {
      serviceId: bookings.ana.serviceId,
      startsAt: bookings.ana.startsAt.toISOString(),
    };
    const second = {
      serviceId: bookings.bruno.serviceId,
      startsAt: scenario === 'same start' ? first.startsAt : bookings.bruno.startsAt.toISOString(),
    };
    const availability = () => Promise.all([isAvailable(first), isAvailable(second)]);
    expect(await availability()).toEqual([true, true]);

    const results = await Promise.all([
      app.request(route, ana, first),
      app.request(route, bruno, second),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)?.body).toEqual({
      code: 'SLOT_TAKEN',
      message: 'That time is no longer available.',
    });

    const rows = await app.db.appointment.findMany();
    expect(rows).toHaveLength(1);
    const saved = rows[0]!;
    const anaWon = results[0].status === 201;
    expect(saved.customerId).toBe(anaWon ? bookings.ana.customerId : bookings.bruno.customerId);
    expect(saved.status).toBe('PENDING');
    expect(results.find((r) => r.status === 201)?.body).toMatchObject({
      id: saved.id,
      status: 'PENDING',
    });
    expect(await availability()).toEqual([false, false]);

    const cancelled = await app.request(
      `${route}/${saved.id}/status`,
      anaWon ? ana : bruno,
      { status: 'CANCELLED' },
      'PATCH',
    );
    expect(cancelled).toMatchObject({ status: 200, body: { id: saved.id, status: 'CANCELLED' } });
    expect(await availability()).toEqual([true, true]);
    expect(await app.db.appointment.findMany()).toEqual([{ ...saved, status: 'CANCELLED' }]);

    if (process.env.npm_lifecycle_event === 'demo') {
      process.stdout.write(
        [
          '',
          `Luz · ${scenario} · Europe/Madrid`,
          'GET   availability  Both starts available',
          describePost('Ana', first, results[0]),
          describePost('Bruno', second, results[1]),
          `DB    appointments  ${rows.length} ${saved.status} booking`,
          `PATCH cancellation  ${cancelled.status} · Both starts available again`,
          '',
        ].join('\n'),
      );
    }
  },
);
