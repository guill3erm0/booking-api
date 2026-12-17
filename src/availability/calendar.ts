import { Temporal } from '@js-temporal/polyfill';
import type { Interval } from './interval';

const BOOKING_DAYS = 30;
const MINUTE_MS = 60_000;
const STEP_MS = 15 * MINUTE_MS;

type WeeklyHours = {
  businessId: string;
  isoWeekday: number;
  opensMinute: number;
  closesMinute: number;
};

export type CalendarContext = {
  business: { id: string; timeZone: string };
  service: { businessId: string; durationMinutes: number } | null;
  weeklyHours: readonly WeeklyHours[];
  now: Date;
};

export type BookingDay = {
  businessId: string;
  date: string;
  timeZone: string;
  bounds: Interval;
  candidates: readonly Interval[];
};

export class AvailabilityError extends Error {
  constructor(
    readonly code: 'INVALID_INPUT' | 'NOT_FOUND' | 'OUTSIDE_BOOKING_WINDOW' | 'INVALID_SLOT',
  ) {
    super(code);
    this.name = 'AvailabilityError';
  }
}

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new AvailabilityError('INVALID_INPUT');
  try {
    return Temporal.PlainDate.from(value);
  } catch {
    throw new AvailabilityError('INVALID_INPUT');
  }
}

function dayBounds(day: Temporal.PlainDate, timeZone: string): Interval {
  // Local midnight can be 23 or 25 hours away from the next one.
  return {
    startsAt: new Date(day.toZonedDateTime(timeZone).epochMilliseconds),
    endsAt: new Date(day.add({ days: 1 }).toZonedDateTime(timeZone).epochMilliseconds),
  };
}

export function localDayBounds(date: string, timeZone: string): Interval {
  return dayBounds(parseDate(date), timeZone);
}

function shiftSlots(open: number, close: number, duration: number, now: number): Interval[] {
  const slots: Interval[] = [];
  for (let start = open; start + duration <= close; start += STEP_MS) {
    if (start > now) slots.push({ startsAt: new Date(start), endsAt: new Date(start + duration) });
  }
  return slots;
}

export function buildBookingDay(context: CalendarContext, date: string): BookingDay {
  const { business, service, weeklyHours, now } = context;
  const { id: businessId, timeZone } = business;
  const day = parseDate(date);
  if (!service || service.businessId !== businessId) throw new AvailabilityError('NOT_FOUND');

  const today = Temporal.Instant.fromEpochMilliseconds(now.getTime())
    .toZonedDateTimeISO(timeZone)
    .toPlainDate();
  const daysAhead = today.until(day).days;
  if (daysAhead < 0 || daysAhead >= BOOKING_DAYS)
    throw new AvailabilityError('OUTSIDE_BOOKING_WINDOW');

  const atMinute = (minutes: number) =>
    day.toPlainDateTime().add({ minutes }).toZonedDateTime(timeZone).epochMilliseconds;
  const duration = service.durationMinutes * MINUTE_MS;
  const candidates = weeklyHours
    .filter((hours) => hours.businessId === businessId && hours.isoWeekday === day.dayOfWeek)
    .toSorted((a, b) => a.opensMinute - b.opensMinute)
    .flatMap((hours) =>
      shiftSlots(
        atMinute(hours.opensMinute),
        atMinute(hours.closesMinute),
        duration,
        now.getTime(),
      ),
    );

  return { businessId, date, timeZone, bounds: dayBounds(day, timeZone), candidates };
}
