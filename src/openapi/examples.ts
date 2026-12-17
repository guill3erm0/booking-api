import { Temporal } from '@js-temporal/polyfill';

// Keep the example inside the booking window on every local startup.
const timeZone = 'Europe/Madrid';
const today = Temporal.Now.plainDateISO(timeZone);
const monday = today.add({ days: 8 - today.dayOfWeek });
const start = monday.toZonedDateTime({ timeZone, plainTime: '10:00' }).toInstant();

export const portrait = {
  serviceId: 'c0a3de59-8134-45ca-8270-e3b7c889def9',
  date: monday.toString(),
  startsAt: start.toString(),
  endsAt: start.add({ minutes: 45 }).toString(),
};
