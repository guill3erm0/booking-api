import type { PrismaClient } from '../src/generated/prisma/client';

export function testDatabaseUrl(): string {
  const value = process.env.TEST_DATABASE_URL;
  if (!value || !/^\/booking_test_[0-9a-f]{20}$/.test(new URL(value).pathname)) {
    throw Error('Run npm test to create an isolated PostgreSQL database');
  }
  return value;
}

function time(clock: string) {
  return new Date(`2027-01-11T${clock}:00+01:00`);
}

export async function loadRequests(db: PrismaClient) {
  const luz = await db.business.findUniqueOrThrow({ where: { slug: 'luz' } });
  const norte = await db.business.findUniqueOrThrow({ where: { slug: 'norte' } });
  async function request(
    businessId: string,
    customer: string,
    durationMinutes: number,
    clock: string,
  ) {
    const user = await db.user.findFirstOrThrow({
      where: { businessId, emailNormalized: customer + '@example.test' },
    });
    const service = await db.service.findFirstOrThrow({ where: { businessId, durationMinutes } });
    const startsAt = time(clock);
    const endsAt = new Date(startsAt.getTime() + durationMinutes * 60000);
    return { businessId, customerId: user.id, serviceId: service.id, startsAt, endsAt };
  }
  return {
    ana: await request(luz.id, 'ana', 45, '10:00'),
    bruno: await request(luz.id, 'bruno', 30, '10:30'),
    adjacent: await request(luz.id, 'bruno', 30, '10:45'),
    other: await request(norte.id, 'ana', 60, '10:00'),
  };
}
