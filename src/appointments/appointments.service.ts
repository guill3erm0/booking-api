import { Injectable } from '@nestjs/common';
import { apiError } from '../api-error';
import type { Principal } from '../auth/access';
import { AvailabilityService } from '../availability/availability.service';
import { Database } from '../database/database.module';
import { tryCreateAppointment } from './appointment.repository';
import type { CreateAppointmentDto } from './dto/create-appointment.dto';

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
}
