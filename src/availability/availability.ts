import type { BookingDay } from './calendar';
import { overlaps, type Interval } from './interval';

type CalendarAppointment = Interval & {
  businessId: string;
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED';
};

export function listAvailability(day: BookingDay, appointments: readonly CalendarAppointment[]) {
  // All services use the same photographer.
  const occupied = appointments.filter(
    (appointment) =>
      appointment.businessId === day.businessId &&
      (appointment.status === 'PENDING' || appointment.status === 'CONFIRMED') &&
      overlaps(day.bounds, appointment),
  );

  const slots = day.candidates
    .filter((slot) => !occupied.some((appointment) => overlaps(slot, appointment)))
    .map((slot) => ({
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
    }));

  return { date: day.date, timeZone: day.timeZone, slots };
}
