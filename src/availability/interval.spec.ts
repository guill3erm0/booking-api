import { overlaps } from './interval';

function range(start: string, end: string) {
  return {
    startsAt: new Date(`2027-01-11T${start}:00Z`),
    endsAt: new Date(`2027-01-11T${end}:00Z`),
  };
}

describe('overlaps', () => {
  const portrait = range('09:00', '09:45');

  it.each([
    ['08:00', '08:30', false],
    ['08:30', '09:00', false],
    ['09:45', '10:15', false],
    ['08:45', '09:15', true],
    ['09:30', '10:00', true],
    ['09:00', '09:45', true],
    ['09:15', '09:30', true],
    ['08:45', '10:00', true],
  ] as const)('compares [09:00, 09:45) with [%s, %s)', (start, end, expected) => {
    const other = range(start, end);
    expect(overlaps(portrait, other)).toBe(expected);
    expect(overlaps(other, portrait)).toBe(expected);
  });
});
