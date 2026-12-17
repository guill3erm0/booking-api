import 'dotenv/config';
import { createDatabase } from '../src/database/client';
import { requiredEnv } from '../src/database/environment';
import { seedStudios } from './seed-studios';

async function main() {
  const db = createDatabase();
  try {
    await seedStudios(db, requiredEnv('SEED_PASSWORD'));
    const businesses = await db.business.findMany({
      where: { slug: { in: ['luz', 'norte'] } },
      select: {
        slug: true,
        _count: { select: { users: true, services: true, weeklyHours: true } },
      },
      orderBy: { slug: 'asc' },
    });
    for (const { slug, _count } of businesses) console.log(slug, _count);
  } finally {
    await db.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Seed failed');
  process.exitCode = 1;
});
