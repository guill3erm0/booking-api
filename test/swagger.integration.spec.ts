import { startBookingApp, type BookingApp } from './booking-app';

let app: BookingApp;
beforeAll(async () => {
  app = await startBookingApp();
});

afterAll(async () => {
  await app?.close();
});

describe('Swagger', () => {
  it('serves the UI and assets locally', async () => {
    const response = await fetch(app.url + '/docs');
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('swagger-ui-bundle.js');
    for (const asset of ['swagger-ui.css', 'swagger-ui-bundle.js', 'swagger-ui-init.js']) {
      const file = await fetch(app.url + '/docs/' + asset);
      expect(file.status).toBe(200);
      await file.body?.cancel();
    }
  });
});
