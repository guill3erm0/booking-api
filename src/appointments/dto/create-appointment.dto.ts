import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID } from 'class-validator';
import { portrait } from '../../openapi/examples';

export class CreateAppointmentDto {
  @ApiProperty({ format: 'uuid', example: portrait.serviceId })
  @IsUUID()
  serviceId!: string;

  @ApiProperty({
    format: 'date-time',
    example: portrait.startsAt,
    description: 'Use a listed UTC start or an ISO timestamp with an explicit offset.',
  })
  @IsString()
  startsAt!: string;
}
