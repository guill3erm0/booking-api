import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID } from 'class-validator';
import { portrait } from '../../openapi/examples';

export class LocalDateQueryDto {
  @ApiProperty({
    format: 'date',
    example: portrait.date,
    description: 'Local calendar date at the studio (YYYY-MM-DD).',
  })
  @IsString()
  date!: string;
}

export class AvailabilityQueryDto extends LocalDateQueryDto {
  @ApiProperty({ format: 'uuid', example: portrait.serviceId })
  @IsUUID()
  serviceId!: string;
}
