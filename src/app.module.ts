import { Module } from '@nestjs/common';
import { AppointmentsModule } from './appointments/appointments.module';
import { AuthModule } from './auth/auth.module';
import { AvailabilityModule } from './availability/availability.module';

@Module({ imports: [AuthModule, AvailabilityModule, AppointmentsModule] })
export class AppModule {}
