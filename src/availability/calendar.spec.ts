import { buildBookingDay } from './calendar';

const context = {
  business: { id: 'luz', timeZone: 'Europe/Madrid' },
  service: { businessId: 'luz', durationMinutes: 45 },
  // Hours are deliberately out of order. Only Monday belongs to Luz.
  weeklyHours: [
    { businessId: 'luz', isoWeekday: 1, opensMinute: 960, closesMinute: 1140 },
    { businessId: 'norte', isoWeekday: 7, opensMinute: 540, closesMinute: 840 },
    { businessId: 'luz', isoWeekday: 1, opensMinute: 540, closesMinute: 780 },
  ],
  now: new Date('2027-01-08T08:00:00Z'),
};

describe('booking day', () => {
  it('counts today and the next 29 local dates, even when UTC is still yesterday', () => {
    const madrid = { ...context, now: new Date('2027-01-10T23:10:00Z') };
    expect(buildBookingDay(madrid, '2027-01-11').date).toBe('2027-01-11');
    expect(buildBookingDay(madrid, '2027-02-09').date).toBe('2027-02-09');
    for (const date of ['2027-01-10', '2027-02-10']) {
      expect(() => buildBookingDay(madrid, date)).toThrow('OUTSIDE_BOOKING_WINDOW');
    }
  });

  it.each(['2027-02-29', '2027-01-32', '2027-1-8', '2027-01-11T00:00:00Z'])(
    'rejects malformed or impossible local date %s',
    (date) => expect(() => buildBookingDay(context, date)).toThrow('INVALID_INPUT'),
  );

  it.each([
    ['2027-03-28', '2027-03-27T23:00:00Z', '2027-03-28T22:00:00Z'],
    ['2027-10-31', '2027-10-30T22:00:00Z', '2027-10-31T23:00:00Z'],
  ])('uses the next local midnight for %s', (date, start, end) => {
    const day = buildBookingDay({ ...context, now: new Date(start) }, date);
    expect(day.bounds).toEqual({ startsAt: new Date(start), endsAt: new Date(end) });
  });

  it('rejects a missing service or one from a different business', () => {
    for (const service of [null, { ...context.service, businessId: 'norte' }]) {
      expect(() => buildBookingDay({ ...context, service }, '2027-01-11')).toThrow('NOT_FOUND');
    }
  });

  it('returns no candidates on a closed day even when another studio is open', () => {
    expect(buildBookingDay(context, '2027-01-10').candidates).toEqual([]);
  });

  it('keeps 15-minute steps inside each shift in chronological order', () => {
    const { candidates } = buildBookingDay(context, '2027-01-11');
    const starts = candidates.map((slot) => slot.startsAt.toISOString().slice(11, 16));
    expect(starts).toEqual([
      '08:00',
      '08:15',
      '08:30',
      '08:45',
      '09:00',
      '09:15',
      '09:30',
      '09:45',
      '10:00',
      '10:15',
      '10:30',
      '10:45',
      '11:00',
      '11:15',
      '15:00',
      '15:15',
      '15:30',
      '15:45',
      '16:00',
      '16:15',
      '16:30',
      '16:45',
      '17:00',
      '17:15',
    ]);
    expect(candidates.at(-1)?.endsAt).toEqual(new Date('2027-01-11T18:00:00Z'));
    expect(context.weeklyHours[0]?.opensMinute).toBe(960);
  });

  it('excludes earlier starts and the exact instant supplied as now', () => {
    const now = new Date('2027-01-11T09:00:00Z');
    expect(buildBookingDay({ ...context, now }, '2027-01-11').candidates[0]?.startsAt).toEqual(
      new Date('2027-01-11T09:15:00Z'),
    );
  });

  it('changes the UTC offset in summer while preserving Madrid opening hours', () => {
    const now = new Date('2027-07-10T00:00:00Z');
    expect(buildBookingDay({ ...context, now }, '2027-07-12').candidates[0]).toEqual({
      startsAt: new Date('2027-07-12T07:00:00Z'),
      endsAt: new Date('2027-07-12T07:45:00Z'),
    });
  });
});
