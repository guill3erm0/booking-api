import { Temporal } from '@js-temporal/polyfill';
import { AvailabilityError, buildBookingDay, type CalendarContext } from './calendar';
import type { Interval } from './interval';

const ISO_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::[0-5]\d(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2})$/;

function parseStart(value: string) {
  if (!ISO_WITH_OFFSET.test(value)) throw new AvailabilityError('INVALID_INPUT');
  try {
    return Temporal.Instant.from(value);
  } catch {
    throw new AvailabilityError('INVALID_INPUT');
  }
}

// Only check the calendar here. PostgreSQL decides whether the slot is still free.
export function resolveBookingSlot(context: CalendarContext, startsAt: string): Interval {
  const requested = parseStart(startsAt);
  const local = requested.toZonedDateTimeISO(context.business.timeZone);
  const day = buildBookingDay(context, local.toPlainDate().toString());
  const now = Temporal.Instant.fromEpochMilliseconds(context.now.getTime());
  if (Temporal.Instant.compare(requested, now) <= 0) {
    throw new AvailabilityError('OUTSIDE_BOOKING_WINDOW');
  }

  // Reject sub-millisecond input before converting to the database's precision.
  if (local.microsecond || local.nanosecond) throw new AvailabilityError('INVALID_SLOT');
  const slot = day.candidates.find(
    (candidate) => candidate.startsAt.getTime() === requested.epochMilliseconds,
  );
  if (!slot) throw new AvailabilityError('INVALID_SLOT');
  return slot;
}
