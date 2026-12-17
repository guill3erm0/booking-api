import { ApiProperty } from '@nestjs/swagger';
import { SlotDto } from '../../availability/dto/availability.dto';
import { AppointmentStatus } from '../../generated/prisma/client';
import { portrait } from '../../openapi/examples';

export class AppointmentDto extends SlotDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid', example: portrait.serviceId })
  serviceId!: string;

  @ApiProperty({ enum: AppointmentStatus, example: 'PENDING' })
  status!: AppointmentStatus;
}

export class AgendaEntryDto extends AppointmentDto {
  @ApiProperty({ format: 'uuid' })
  customerId!: string;
}
