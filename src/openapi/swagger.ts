import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function configureSwagger(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Booking API')
    .setVersion('1.0')
    .setDescription(
      'Try Luz or Norte. Pick a service and a free start, then log in and paste the access token into Authorize. Submit the same booking twice to see 201 and 409.',
    )
    .addBearerAuth()
    .build();

  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config), {
    customSiteTitle: 'Booking API · Local docs',
    raw: ['json'],
    swaggerOptions: { validatorUrl: null, persistAuthorization: false },
  });
}
