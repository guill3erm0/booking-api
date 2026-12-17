import type { BusinessSeedDto } from '../../src/businesses/dto/business-seed.dto';

function weekdays(...intervals: [number, number][]) {
  return [1, 2, 3, 4, 5].flatMap((isoWeekday) =>
    intervals.map(([openHour, closeHour]) => ({
      isoWeekday,
      opensMinute: openHour * 60,
      closesMinute: closeHour * 60,
    })),
  );
}

export const studios = [
  {
    slug: 'luz',
    name: 'Estudio Luz',
    timeZone: 'Europe/Madrid',
    services: [
      { id: 'c0a3de59-8134-45ca-8270-e3b7c889def9', name: 'Retrato', durationMinutes: 45 },
      { id: 'c0a3de59-8134-45ca-8270-e3b7c889def8', name: 'Sesión rápida', durationMinutes: 30 },
    ],
    weeklyHours: weekdays([9, 13], [16, 19]),
  },
  {
    slug: 'norte',
    name: 'Estudio Norte',
    timeZone: 'Europe/Madrid',
    services: [
      { id: '2ca70f23-125e-427b-8b5a-8d0f2285c98d', name: 'Retrato familiar', durationMinutes: 60 },
      { id: '7c179981-e53a-424f-aa9e-d67dc9408a37', name: 'Foto de perfil', durationMinutes: 30 },
    ],
    weeklyHours: weekdays([9, 14]),
  },
] satisfies BusinessSeedDto[];
