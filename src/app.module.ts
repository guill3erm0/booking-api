import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { AvailabilityModule } from './availability/availability.module';

@Module({ imports: [AuthModule, AvailabilityModule] })
export class AppModule {}
