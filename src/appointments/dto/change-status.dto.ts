import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { AppointmentStatus } from '../../generated/prisma/client';

export class ChangeStatusDto {
  @ApiProperty({
    enum: AppointmentStatus,
    example: 'CANCELLED',
    description:
      'Choose CONFIRMED or CANCELLED. PENDING is the initial state and cannot be restored.',
  })
  @IsEnum(AppointmentStatus)
  status!: AppointmentStatus;
}
