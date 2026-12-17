import { studios } from '../../prisma/data/studios';
import { listAvailability } from './availability';
import { resolveBookingSlot } from './booking-slot';
import { buildBookingDay } from './calendar';

const luz = studios[0]!;
const context = {
  business: { id: luz.slug, timeZone: luz.timeZone },
  service: { businessId: luz.slug, durationMinutes: 45 },
  weeklyHours: luz.weeklyHours.map((hours) => ({ businessId: luz.slug, ...hours })),
  now: new Date('2027-01-11T08:30:00Z'),
};

describe('resolveBookingSlot', () => {
  it.each([
    ['2027-01-11T12:15:00+01:00', '2027-01-11T11:15:00Z', '2027-01-11T12:00:00Z'],
    ['2027-01-11T16:00:00+01:00', '2027-01-11T15:00:00Z', '2027-01-11T15:45:00Z'],
    ['2027-01-11T09:00:00Z', '2027-01-11T09:00:00Z', '2027-01-11T09:45:00Z'],
    ['2027-01-11T04:00:00-05:00', '2027-01-11T09:00:00Z', '2027-01-11T09:45:00Z'],
  ])('derives the end in Madrid for %s', (input, start, end) => {
    expect(resolveBookingSlot(context, input)).toEqual({
      startsAt: new Date(start),
      endsAt: new Date(end),
    });
  });

  it('uses the business date even when the input offset gives a different date', () => {
    expect(resolveBookingSlot(context, '2027-01-10T23:00:00-10:00').startsAt).toEqual(
      new Date('2027-01-11T09:00:00Z'),
    );
  });

  it.each([
    '2027-01-11T10:00:00',
    '2027-01-11',
    '2027-02-29T10:00:00Z',
    '2027-01-11T25:00:00Z',
    'bad-date',
  ])('rejects ambiguous or invalid input %s', (value) =>
    expect(() => resolveBookingSlot(context, value)).toThrow('INVALID_INPUT'),
  );

  it.each(['2027-01-11T08:15:00Z', '2027-01-11T08:30:00Z', '2027-02-10T09:00:00Z'])(
    'rejects %s outside the future booking window',
    (value) => expect(() => resolveBookingSlot(context, value)).toThrow('OUTSIDE_BOOKING_WINDOW'),
  );

  it.each([
    '2027-01-11T12:30:00+01:00',
    '2027-01-11T15:45:00+01:00',
    '2027-01-11T10:07:00+01:00',
    '2027-01-11T10:00:01+01:00',
    '2027-01-11T10:00:00.001+01:00',
    '2027-01-11T10:00:00.000001+01:00',
    '2027-01-11T18:30:00+01:00',
    '2027-01-17T10:00:00+01:00',
  ])('rejects invalid starts without rounding %s', (value) =>
    expect(() => resolveBookingSlot(context, value)).toThrow('INVALID_SLOT'),
  );

  it('validates format before service, then service before window', () => {
    const missing = { ...context, service: null };
    expect(() => resolveBookingSlot(missing, 'bad')).toThrow('INVALID_INPUT');
    expect(() => resolveBookingSlot(missing, '2020-01-01T10:00:00Z')).toThrow('NOT_FOUND');
  });

  it.each([
    ['2027-01-11', '2027-01-11T09:00:00Z'],
    ['2027-07-12', '2027-07-12T08:00:00Z'],
  ])('round-trips every listed slot on %s and maps 10:00 Madrid to UTC', (date, tenInMadrid) => {
    const calendar = { ...context, now: new Date(date + 'T00:00:00Z') };
    const { slots } = listAvailability(buildBookingDay(calendar, date), []);
    expect(slots[4]?.startsAt).toBe(new Date(tenInMadrid).toISOString());
    for (const slot of slots) {
      expect(resolveBookingSlot(calendar, slot.startsAt)).toEqual({
        startsAt: new Date(slot.startsAt),
        endsAt: new Date(slot.endsAt),
      });
    }
  });
});
