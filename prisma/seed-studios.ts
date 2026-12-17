import { hash } from '@node-rs/argon2';
import { parseBusiness, type BusinessSeedDto } from '../src/businesses/dto/business-seed.dto';
import type { Prisma, PrismaClient } from '../src/generated/prisma/client';
import { studios } from './data/studios';

const accounts = [
  { emailNormalized: 'admin@example.test', role: 'ADMIN' },
  { emailNormalized: 'ana@example.test', role: 'CUSTOMER' },
  { emailNormalized: 'bruno@example.test', role: 'CUSTOMER' },
] as const;

async function buildAccounts(password: string) {
  if (password.length < 16) throw new Error('Use a seed password of at least 16 characters');
  return Promise.all(
    accounts.map(async (account) => ({
      ...account,
      passwordHash: await hash(password, {
        memoryCost: 19456,
        timeCost: 2,
        parallelism: 1,
      }),
    })),
  );
}

async function saveStudio(
  db: Prisma.TransactionClient,
  studio: BusinessSeedDto,
  users: Awaited<ReturnType<typeof buildAccounts>>,
) {
  const { services, weeklyHours, ...details } = studio;
  const { id: businessId } = await db.business.upsert({
    where: { slug: studio.slug },
    update: {},
    create: details,
  });
  await db.user.createMany({
    data: users.map((user) => ({ businessId, ...user })),
    skipDuplicates: true,
  });
  await db.service.createMany({
    data: services.map((service) => ({ businessId, ...service })),
    skipDuplicates: true,
  });
  await db.weeklyHours.createMany({
    data: weeklyHours.map((hours) => ({ businessId, ...hours })),
    skipDuplicates: true,
  });
}

export async function seedStudios(db: PrismaClient, password: string) {
  const validated = studios.map(parseBusiness);
  const prepared = await Promise.all(
    validated.map(async (studio) => ({
      studio,
      users: await buildAccounts(password),
    })),
  );
  await db.$transaction(async (tx) => {
    for (const { studio, users } of prepared) await saveStudio(tx, studio, users);
  });
}
