import { Injectable } from '@nestjs/common';
import { apiError } from '../api-error';
import type { Principal } from '../auth/access';
import { AvailabilityService } from '../availability/availability.service';
import { Clock } from '../availability/clock';
import { Database } from '../database/database.module';
import type { Appointment, AppointmentStatus } from '../generated/prisma/client';
import { appointmentScope } from './appointment-scope';
import { tryChangeStatus, tryCreateAppointment } from './appointment.repository';
import type { CreateAppointmentDto } from './dto/create-appointment.dto';

const appointmentFields = {
  id: true,
  serviceId: true,
  startsAt: true,
  endsAt: true,
  status: true,
} as const;

function appointmentView({ id, serviceId, startsAt, endsAt, status }: Appointment) {
  return { id, serviceId, startsAt, endsAt, status };
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly db: Database,
    private readonly availability: AvailabilityService,
    private readonly clock: Clock,
  ) {}

  async create(actor: Principal, input: CreateAppointmentDto) {
    const { businessId, id: customerId } = actor;
    const slot = await this.availability.resolveSlot(businessId, input.serviceId, input.startsAt);

    // The exclusion constraint arbitrates concurrent requests in the insert itself.
    const appointment = await tryCreateAppointment(this.db.client, {
      businessId,
      customerId,
      serviceId: input.serviceId,
      ...slot,
    });
    if (!appointment) throw apiError('SLOT_TAKEN');

    return appointmentView(appointment);
  }

  async changeStatus(actor: Principal, id: string, status: AppointmentStatus) {
    if (status === 'CONFIRMED' && actor.role !== 'ADMIN') throw apiError('FORBIDDEN');

    const target = { id, ...appointmentScope(actor) };
    const updated = await tryChangeStatus(this.db.client, target, status, this.clock.now());
    if (updated) return appointmentView(updated);

    // Keep the same visibility rules when distinguishing an invalid transition from a missing row.
    const visible = await this.db.client.appointment.findFirst({
      where: target,
      select: { id: true },
    });
    throw apiError(visible ? 'INVALID_TRANSITION' : 'NOT_FOUND');
  }

  mine(actor: Principal) {
    return this.db.client.appointment.findMany({
      where: appointmentScope(actor),
      select: appointmentFields,
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
  }

  async agenda(actor: Principal, date: string) {
    const { startsAt, endsAt } = await this.availability.agendaBounds(actor.businessId, date);
    return this.db.client.appointment.findMany({
      where: { ...appointmentScope(actor), startsAt: { gte: startsAt, lt: endsAt } },
      select: { ...appointmentFields, customerId: true },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
  }
}
