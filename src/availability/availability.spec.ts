import { studios } from '../../prisma/data/studios';
import { listAvailability } from './availability';
import { buildBookingDay } from './calendar';

const luz = studios[0]!;
const context = {
  business: { id: luz.slug, timeZone: luz.timeZone },
  service: { businessId: luz.slug, durationMinutes: 30 },
  weeklyHours: luz.weeklyHours.map((hours) => ({ businessId: luz.slug, ...hours })),
  now: new Date('2027-01-08T08:00:00Z'),
};
const monday = buildBookingDay(context, '2027-01-11');
const portrait = {
  businessId: 'luz',
  serviceId: 'portrait',
  customerId: 'ana',
  status: 'PENDING' as const,
  startsAt: new Date('2027-01-11T10:00:00+01:00'),
  endsAt: new Date('2027-01-11T10:45:00+01:00'),
};

describe('listAvailability', () => {
  it.each(['PENDING', 'CONFIRMED'] as const)('blocks every service for a %s portrait', (status) => {
    const result = listAvailability(monday, [{ ...portrait, status }]);
    // Madrid times 09:30 and 10:45 touch the portrait without overlapping it.
    expect(result.slots).toHaveLength(22);
    expect(result.slots.slice(2, 4)).toEqual([
      { startsAt: '2027-01-11T08:30:00.000Z', endsAt: '2027-01-11T09:00:00.000Z' },
      { startsAt: '2027-01-11T09:45:00.000Z', endsAt: '2027-01-11T10:15:00.000Z' },
    ]);
  });

  it('ignores cancelled appointments and other businesses without leaking customer details', () => {
    const slots = monday.candidates.map((slot) => ({
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
    }));
    expect(slots).toHaveLength(26);
    expect(
      listAvailability(monday, [
        { ...portrait, status: 'CANCELLED' },
        { ...portrait, businessId: 'norte' },
      ]),
    ).toEqual({ date: '2027-01-11', timeZone: 'Europe/Madrid', slots });
  });

  it('counts appointments that started before the day or finish after it', () => {
    const previousNight = {
      ...portrait,
      startsAt: new Date('2027-01-10T20:00:00Z'),
      endsAt: new Date('2027-01-11T08:15:00Z'),
    };
    const nextMorning = {
      ...portrait,
      startsAt: new Date('2027-01-11T09:00:00Z'),
      endsAt: new Date('2027-01-12T08:00:00Z'),
    };
    const result = listAvailability(monday, [nextMorning, previousNight]);
    expect(result.slots.map((slot) => slot.startsAt)).toEqual([
      '2027-01-11T08:15:00.000Z',
      '2027-01-11T08:30:00.000Z',
    ]);
  });

  it('returns an empty list for a fully occupied day without changing later queries', () => {
    expect(listAvailability(monday, [{ ...portrait, ...monday.bounds }]).slots).toEqual([]);
    expect(listAvailability(monday, []).slots).toHaveLength(26);
  });

  it('returns a closed Sunday with its local date and business time zone', () => {
    const sunday = buildBookingDay(context, '2027-01-10');
    expect(listAvailability(sunday, [])).toEqual({
      date: '2027-01-10',
      timeZone: 'Europe/Madrid',
      slots: [],
    });
  });
});
