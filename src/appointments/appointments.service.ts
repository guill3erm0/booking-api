import { Injectable } from '@nestjs/common';
import { apiError } from '../api-error';
import type { Principal } from '../auth/access';
import { AvailabilityService } from '../availability/availability.service';
import { Database } from '../database/database.module';
import { appointmentScope } from './appointment-scope';
import { tryCreateAppointment } from './appointment.repository';
import type { CreateAppointmentDto } from './dto/create-appointment.dto';

const appointmentFields = {
  id: true,
  serviceId: true,
  startsAt: true,
  endsAt: true,
  status: true,
} as const;

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly db: Database,
    private readonly availability: AvailabilityService,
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

    const { id, serviceId, startsAt, endsAt, status } = appointment;
    return { id, serviceId, startsAt, endsAt, status };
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
