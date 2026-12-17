import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AvailabilityController } from './availability.controller';
import { AvailabilityService } from './availability.service';
import { Clock } from './clock';

@Module({
  imports: [DatabaseModule],
  controllers: [AvailabilityController],
  providers: [AvailabilityService, Clock],
  exports: [AvailabilityService, Clock],
})
export class AvailabilityModule {}
