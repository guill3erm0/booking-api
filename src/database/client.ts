import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { requiredEnv } from './environment';

export function createDatabase(url = requiredEnv('DATABASE_URL')) {
  const adapter = new PrismaPg({ connectionString: url, connectionTimeoutMillis: 5000 });
  return new PrismaClient({ adapter, transactionOptions: { timeout: 15000 } });
}
