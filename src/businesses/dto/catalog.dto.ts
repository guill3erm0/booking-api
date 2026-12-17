import { ApiProperty } from '@nestjs/swagger';
import { portrait } from '../../openapi/examples';

export class BusinessDto {
  @ApiProperty({ example: 'luz' })
  slug!: string;

  @ApiProperty({ example: 'Estudio Luz' })
  name!: string;

  @ApiProperty({ example: 'Europe/Madrid' })
  timeZone!: string;
}

export class ServiceDto {
  @ApiProperty({ format: 'uuid', example: portrait.serviceId })
  id!: string;

  @ApiProperty({ example: 'Retrato' })
  name!: string;

  @ApiProperty({ type: 'integer', example: 45 })
  durationMinutes!: number;
}
