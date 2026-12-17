import { studios } from '../../../prisma/data/studios';
import { parseBusiness } from './business-seed.dto';

const luz = studios[0]!;

it('accepts a split workday and matching hours on different days', () => {
  expect(parseBusiness(luz).weeklyHours).toHaveLength(10);
});

it('rejects overlapping shifts even when their order is reversed', () => {
  const weeklyHours = [
    { isoWeekday: 1, opensMinute: 600, closesMinute: 660 },
    { isoWeekday: 1, opensMinute: 540, closesMinute: 615 },
  ];
  expect(() => parseBusiness({ ...luz, weeklyHours })).toThrow('Overlapping opening hours');
});

it('rejects a service whose duration is not on the 15 minute grid', () => {
  const services = [{ ...luz.services[0], durationMinutes: 20 }];
  expect(() => parseBusiness({ ...luz, services })).toThrow('Invalid duration step');
});

it('forbids unexpected nested fields', () => {
  const services = [{ ...luz.services[0], price: 99 }];
  expect(() => parseBusiness({ ...luz, services })).toThrow('Invalid business fields');
});
