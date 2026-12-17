import { setTimeout as pause } from 'node:timers/promises';
import {
  tryCreateAppointment,
  type NewAppointment,
} from '../src/appointments/appointment.repository';
import type { Prisma, PrismaClient } from '../src/generated/prisma/client';

async function sessionId(tx: Prisma.TransactionClient) {
  const [session] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
  if (!session) throw new Error('No PostgreSQL session');
  return session.pid;
}

async function observeBlock(tx: Prisma.TransactionClient, pidA: number, pidB: number) {
  const limit = Date.now() + 5000;
  while (Date.now() < limit) {
    const [row] = await tx.$queryRaw<{ waiting: boolean }[]>`
      SELECT ${pidA}::integer = ANY(pg_blocking_pids(${pidB}::integer)) AS waiting`;
    if (row?.waiting) return;
    await pause(20);
  }
  throw Error('B never waited for A');
}

export async function compete(
  db: PrismaClient,
  first: NewAppointment,
  second: NewAppointment,
  decision: 'commit' | 'rollback',
) {
  return withBlockedWriter(
    db,
    async (tx) => {
      expect(await tryCreateAppointment(tx, first)).not.toBeNull();
    },
    async (tx) => {
      expect(await tx.appointment.count({ where: { businessId: second.businessId } })).toBe(0);
      return tryCreateAppointment(tx, second);
    },
    decision,
  );
}

export async function withBlockedWriter<T>(
  db: PrismaClient,
  first: (tx: Prisma.TransactionClient) => Promise<void>,
  second: (tx: Prisma.TransactionClient) => Promise<T>,
  decision: 'commit' | 'rollback' = 'commit',
): Promise<T> {
  const ready = Promise.withResolvers<number>();
  const rollback = new Error('Deliberate rollback');
  let pending: Promise<T> | undefined;
  try {
    await db.$transaction(async (txA) => {
      const pidA = await sessionId(txA);
      await first(txA);
      pending = db.$transaction(async (txB) => {
        const pidB = await sessionId(txB);
        ready.resolve(pidB);
        return second(txB);
      });
      // A must finish before B can resolve. Only wait for evidence of the block.
      pending.catch((error) => ready.reject(error));
      const pidB = await ready.promise;
      expect(pidB).not.toBe(pidA);
      await observeBlock(txA, pidA, pidB);
      if (decision === 'rollback') throw rollback;
    });
  } catch (error) {
    if (error !== rollback) {
      await pending?.catch(() => undefined);
      throw error;
    }
  }
  if (!pending) throw new Error('B did not start');
  return pending;
}
