import { randomBytes } from 'node:crypto';
import { verify } from '@node-rs/argon2';
import { Client } from 'pg';
import { seedStudios } from '../prisma/seed-studios';
import { appointmentScope } from '../src/appointments/appointment-scope';
import {
  tryChangeStatus,
  tryCreateAppointment,
  type NewAppointment,
} from '../src/appointments/appointment.repository';
import { createDatabase } from '../src/database/client';
import { requiredEnv } from '../src/database/environment';
import { loadRequests, testDatabaseUrl } from './fixtures';
import { compete, withBlockedWriter } from './race';

const url = testDatabaseUrl();
const db = createDatabase(url);
const sql = new Client({ connectionString: url });
const password = requiredEnv('SEED_PASSWORD');
let bookings: Awaited<ReturnType<typeof loadRequests>>;

beforeAll(async () => {
  await sql.connect();
  await seedStudios(db, password);
  bookings = await loadRequests(db);
});

afterEach(async () => {
  await db.appointment.deleteMany();
});

afterAll(async () => {
  await db.$disconnect();
  await sql.end();
});

function insertDirectly(row: NewAppointment) {
  return sql.query(
    `INSERT INTO appointments (business_id, customer_id, service_id, starts_at, ends_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [row.businessId, row.customerId, row.serviceId, row.startsAt, row.endsAt],
  );
}

it('seeds both calendars twice without resetting credentials or touching history', async () => {
  const snapshot = () => db.user.findMany({ orderBy: [{ businessId: 'asc' }, { id: 'asc' }] });
  const users = await snapshot();
  await insertDirectly(bookings.ana);
  await seedStudios(db, randomBytes(24).toString('hex'));
  expect(await snapshot()).toEqual(users);
  expect(users).toHaveLength(6);
  expect(new Set(users.map((u) => u.passwordHash)).size).toBe(6);
  for (const user of users) {
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verify(user.passwordHash, password)).toBe(true);
  }
  expect(await db.business.count()).toBe(2);
  expect(await db.service.count()).toBe(4);
  expect(await db.weeklyHours.count()).toBe(15);
  expect(await db.appointment.count()).toBe(1);
});

it.each(['customerId', 'serviceId'] as const)(
  'rejects a foreign %s at the database boundary',
  async (field) => {
    const { ana, other } = bookings;
    await expect(insertDirectly({ ...ana, [field]: other[field] })).rejects.toMatchObject({
      code: '23503',
    });
  },
);

it('allows a shared email across businesses but rejects a duplicate in Luz', async () => {
  expect(await db.user.count({ where: { emailNormalized: 'ana@example.test' } })).toBe(2);
  await expect(
    sql.query(
      `INSERT INTO users (business_id, email_normalized, password_hash)
     SELECT business_id, email_normalized, password_hash FROM users WHERE id = $1`,
      [bookings.ana.customerId],
    ),
  ).rejects.toMatchObject({ code: '23505', constraint: 'users_business_id_email_normalized_key' });
});

it.each([0, 20, 135])('rejects service duration %i', async (minutes) => {
  await expect(
    sql.query(
      "INSERT INTO services (business_id, name, duration_minutes) VALUES ($1, 'Invalid', $2)",
      [bookings.ana.businessId, minutes],
    ),
  ).rejects.toMatchObject({ code: '23514', constraint: 'services_valid_duration' });
});

it.each([
  [8, 540, 600],
  [6, 550, 600],
  [6, 540, 540],
  [6, -15, 600],
  [6, 540, 1455],
])('rejects weekday %i with invalid hours %i to %i', async (day, start, end) => {
  await expect(
    sql.query('INSERT INTO weekly_hours VALUES ($1,$2,$3,$4)', [
      bookings.ana.businessId,
      day,
      start,
      end,
    ]),
  ).rejects.toMatchObject({ code: '23514' });
});

it('does not turn a zero-length interval into a booking conflict', async () => {
  const { ana } = bookings;
  const empty = { ...ana, endsAt: ana.startsAt };
  await expect(insertDirectly(empty)).rejects.toMatchObject({ code: '23514' });
  await expect(tryCreateAppointment(db, empty)).rejects.toMatchObject({ code: 'P2010' });
});

it('protects the business across services while allowing another studio and adjacent slots', async () => {
  const { ana, bruno, adjacent, other } = bookings;
  expect(await tryCreateAppointment(db, ana)).toMatchObject({ ...ana, status: 'PENDING' });
  expect(await tryCreateAppointment(db, ana)).toBeNull();
  expect(await tryCreateAppointment(db, bruno)).toBeNull();
  await expect(insertDirectly(bruno)).rejects.toMatchObject({
    code: '23P01',
    constraint: 'appointments_no_overlap',
  });
  expect(await tryCreateAppointment(db, adjacent)).toMatchObject(adjacent);
  expect(await tryCreateAppointment(db, other)).toMatchObject(other);
});

it('keeps confirmed slots occupied and releases cancelled slots without losing history', async () => {
  const { ana, bruno } = bookings;
  const { id } = await db.appointment.create({ data: { ...ana, status: 'CONFIRMED' } });
  expect(await tryCreateAppointment(db, bruno)).toBeNull();
  await db.appointment.update({ where: { id }, data: { status: 'CANCELLED' } });
  expect(await tryCreateAppointment(db, bruno)).toMatchObject(bruno);
  expect(await db.appointment.count()).toBe(2);
});

it.each(['commit', 'rollback'] as const)(
  'observes a blocked writer and a single winner after A %s',
  async (decision) => {
    const { ana, bruno } = bookings;
    const resultB = await compete(db, ana, bruno, decision);
    if (decision === 'commit') expect(resultB).toBeNull();
    else expect(resultB).toMatchObject(bruno);
    const winner = decision === 'commit' ? ana : bruno;
    expect(await db.appointment.findMany()).toMatchObject([{ ...winner, status: 'PENDING' }]);
  },
);

describe('status update', () => {
  const now = new Date('2027-01-08T08:00:00Z');

  it.each([
    ['CONFIRMED', 'CANCELLED'],
    ['CANCELLED', 'CONFIRMED'],
  ] as const)('rechecks the row after %s blocks %s', async (first, second) => {
    const { id, businessId, customerId } = await db.appointment.create({ data: bookings.ana });
    const admin = { id, businessId };
    const owner = { id, businessId, customerId };
    const result = await withBlockedWriter(
      db,
      async (tx) => {
        const scope = first === 'CONFIRMED' ? admin : owner;
        expect(await tryChangeStatus(tx, scope, first, now)).toMatchObject({ id, status: first });
      },
      (tx) => tryChangeStatus(tx, second === 'CONFIRMED' ? admin : owner, second, now),
    );

    if (second === 'CONFIRMED') expect(result).toBeNull();
    else expect(result).toMatchObject({ id, status: 'CANCELLED' });
    expect(await db.appointment.findMany()).toMatchObject([{ id, status: 'CANCELLED' }]);
  });

  it('requires the correct studio, owner and a strictly future start in the write', async () => {
    const { ana, bruno, other } = bookings;
    const { id } = await db.appointment.create({ data: ana });
    const owner = { id, businessId: ana.businessId, customerId: ana.customerId };
    for (const scope of [
      { id, businessId: other.businessId },
      { ...owner, customerId: bruno.customerId },
    ]) {
      expect(await tryChangeStatus(db, scope, 'CANCELLED', now)).toBeNull();
    }
    expect(await tryChangeStatus(db, owner, 'CANCELLED', ana.startsAt)).toBeNull();
    const before = new Date(ana.startsAt.getTime() - 1);
    expect(await tryChangeStatus(db, owner, 'CANCELLED', before)).toMatchObject({
      id,
      status: 'CANCELLED',
    });
  });
});

describe('appointment scope', () => {
  it('only shows a customer their own bookings across services', async () => {
    const { ana, adjacent, other } = bookings;
    await db.appointment.createMany({ data: [ana, adjacent, other] });
    const where = appointmentScope({
      id: ana.customerId,
      businessId: ana.businessId,
      role: 'CUSTOMER',
    });
    const visible = await db.appointment.findMany({ where });
    expect(visible).toMatchObject([ana]);
  });

  it('limits an administrator to their business', async () => {
    const { ana, adjacent, other } = bookings;
    await db.appointment.createMany({ data: [ana, adjacent, other] });
    const admin = await db.user.findFirstOrThrow({
      where: { role: 'ADMIN', businessId: ana.businessId },
    });
    const visible = await db.appointment.findMany({
      where: appointmentScope(admin),
      orderBy: { startsAt: 'asc' },
    });
    expect(visible).toMatchObject([ana, adjacent]);
  });

  it('cannot modify a different owner or business even with the exact id', async () => {
    const { ana, adjacent, other } = bookings;
    const target = await db.appointment.create({ data: ana });
    const bruno = {
      id: adjacent.customerId,
      businessId: adjacent.businessId,
      role: 'CUSTOMER',
    } as const;
    const admin = await db.user.findFirstOrThrow({
      where: { role: 'ADMIN', businessId: other.businessId },
    });
    for (const actor of [bruno, admin]) {
      const result = await db.appointment.updateMany({
        where: { id: target.id, ...appointmentScope(actor) },
        data: { status: 'CANCELLED' },
      });
      expect(result.count).toBe(0);
    }
    expect(await db.appointment.findUnique({ where: { id: target.id } })).toMatchObject({
      status: 'PENDING',
    });
  });
});
