import type { Appointment, AppointmentStatus, Prisma } from '../generated/prisma/client';

export type NewAppointment = Pick<
  Appointment,
  'businessId' | 'customerId' | 'serviceId' | 'startsAt' | 'endsAt'
>;

export async function tryCreateAppointment(
  db: Prisma.TransactionClient,
  appointment: NewAppointment,
): Promise<Appointment | null> {
  const { businessId, customerId, serviceId, startsAt, endsAt } = appointment;
  const rows = await db.$queryRaw<Appointment[]>`
    INSERT INTO appointments (business_id, customer_id, service_id, starts_at, ends_at)
    VALUES (${businessId}::uuid, ${customerId}::uuid, ${serviceId}::uuid,
            ${startsAt}::timestamptz, ${endsAt}::timestamptz)
    ON CONFLICT ON CONSTRAINT appointments_no_overlap DO NOTHING
    RETURNING id, business_id AS "businessId", customer_id AS "customerId",
              service_id AS "serviceId", starts_at AS "startsAt", ends_at AS "endsAt",
              status::text AS status, created_at AS "createdAt"
  `;
  return rows[0] ?? null;
}

type AppointmentTarget = { id: string; businessId: string; customerId?: string };

const allowedSources: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDING: [],
  CONFIRMED: ['PENDING'],
  CANCELLED: ['PENDING', 'CONFIRMED'],
};

export async function tryChangeStatus(
  db: Prisma.TransactionClient,
  target: AppointmentTarget,
  status: AppointmentStatus,
  now: Date,
): Promise<Appointment | null> {
  // The unique ID limits this to one row. PostgreSQL rechecks the predicates after a lock wait.
  const [updated] = await db.appointment.updateManyAndReturn({
    where: { ...target, status: { in: allowedSources[status] }, startsAt: { gt: now } },
    data: { status },
  });
  return updated ?? null;
}
