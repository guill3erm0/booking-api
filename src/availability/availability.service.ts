import { Injectable } from '@nestjs/common';
import { apiError } from '../api-error';
import { Database } from '../database/database.module';
import { listAvailability } from './availability';
import { resolveBookingSlot } from './booking-slot';
import {
  AvailabilityError,
  buildBookingDay,
  localDayBounds,
  type CalendarContext,
} from './calendar';
import { Clock } from './clock';
import type { AvailabilityQueryDto } from './dto/availability-query.dto';

function calendarResult<T>(calculate: () => T): T {
  try {
    return calculate();
  } catch (error) {
    if (error instanceof AvailabilityError) throw apiError(error.code);
    throw error;
  }
}

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async list(slug: string, query: AvailabilityQueryDto) {
    const context = await this.context({ slug }, query.serviceId);
    const day = calendarResult(() => buildBookingDay(context, query.date));
    const occupied = await this.db.client.appointment.findMany({
      where: {
        businessId: day.businessId,
        status: { in: ['PENDING', 'CONFIRMED'] },
        startsAt: { lt: day.bounds.endsAt },
        endsAt: { gt: day.bounds.startsAt },
      },
      select: { businessId: true, status: true, startsAt: true, endsAt: true },
    });
    return listAvailability(day, occupied);
  }

  async resolveSlot(businessId: string, serviceId: string, startsAt: string) {
    const context = await this.context({ id: businessId }, serviceId);
    return calendarResult(() => resolveBookingSlot(context, startsAt));
  }

  async agendaBounds(businessId: string, date: string) {
    const business = await this.db.client.business.findUnique({
      where: { id: businessId },
      select: { timeZone: true },
    });
    if (!business) throw apiError('NOT_FOUND');
    // Historical agendas use the same local midnights without the booking window.
    return calendarResult(() => localDayBounds(date, business.timeZone));
  }

  private async context(
    where: { slug: string } | { id: string },
    serviceId: string,
  ): Promise<CalendarContext> {
    const business = await this.db.client.business.findUnique({
      where,
      select: {
        id: true,
        timeZone: true,
        weeklyHours: true,
        services: {
          where: { id: serviceId },
          select: { businessId: true, durationMinutes: true },
        },
      },
    });
    if (!business) throw apiError('NOT_FOUND');
    return {
      business,
      service: business.services[0] ?? null,
      weeklyHours: business.weeklyHours,
      now: this.clock.now(),
    };
  }
}
