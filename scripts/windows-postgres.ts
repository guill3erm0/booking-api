import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client } from 'pg';

const bin = resolve('node_modules/@embedded-postgres/windows-x64/native/bin');
const data = resolve('.local/postgres');

function run(tool: 'pg_ctl' | 'initdb', args: string[]) {
  execFileSync(resolve(bin, tool + '.exe'), ['-D', data, ...args], {
    windowsHide: true,
    timeout: 60000,
    stdio: args.includes('start') ? 'ignore' : 'inherit',
  });
}

function initCluster(password: string) {
  mkdirSync('.local', { recursive: true });
  const file = resolve('.local/init.pw');
  writeFileSync(file, password + '\n', { flag: 'wx' });
  try {
    run('initdb', [
      '-U',
      'booking',
      '--auth=scram-sha-256',
      '--pwfile',
      file,
      '--encoding=UTF8',
      '--locale=C',
    ]);
  } finally {
    rmSync(file);
  }
}

async function ensureBookingDatabase(password: string) {
  const client = new Client({
    host: '127.0.0.1',
    port: 55432,
    user: 'booking',
    password,
    database: 'postgres',
    connectionTimeoutMillis: 5000,
  });
  await client.connect();
  try {
    const result = await client.query("SELECT 1 FROM pg_database WHERE datname = 'booking'");
    if (!result.rowCount) await client.query('CREATE DATABASE booking');
  } finally {
    await client.end();
  }
}

export async function startWindowsPostgres(password: string) {
  if (!existsSync(resolve(data, 'PG_VERSION'))) initCluster(password);
  if (!existsSync(resolve(data, 'postmaster.pid'))) {
    run('pg_ctl', [
      '-w',
      '-t',
      '30',
      '-l',
      resolve('.local/postgres.log'),
      '-o',
      '-h 127.0.0.1 -p 55432 -c timezone=UTC',
      'start',
    ]);
  }
  await ensureBookingDatabase(password);
}

export function stopWindowsPostgres() {
  if (existsSync(resolve(data, 'postmaster.pid'))) run('pg_ctl', ['-m', 'fast', '-w', 'stop']);
}
