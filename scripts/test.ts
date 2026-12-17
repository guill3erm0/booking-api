import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { requiredEnv } from '../src/database/environment';

function run(file: string, args: string[], databaseUrl: string) {
  execFileSync(process.execPath, [resolve('node_modules', file), ...args], {
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      TEST_DATABASE_URL: databaseUrl,
      SEED_PASSWORD: randomBytes(24).toString('hex'),
      JWT_SECRET: randomBytes(32).toString('hex'),
    },
  });
}

async function testInIsolatedDatabase() {
  const url = new URL(requiredEnv('DATABASE_URL'));
  if (!['localhost', '127.0.0.1'].includes(url.hostname))
    throw new Error('Tests require local PostgreSQL');
  const admin = new Client({ connectionString: url.toString(), connectionTimeoutMillis: 5000 });
  const name = 'booking_test_' + randomBytes(10).toString('hex');
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    try {
      url.pathname = '/' + name;
      run('prisma/build/index.js', ['migrate', 'deploy'], url.toString());
      run('jest/bin/jest.js', ['--runInBand', ...process.argv.slice(2)], url.toString());
    } finally {
      await admin.query(`DROP DATABASE "${name}"`);
    }
  } finally {
    await admin.end();
  }
}

void testInIsolatedDatabase().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Tests failed');
  process.exitCode = 1;
});
