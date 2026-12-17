import { ApiProperty } from '@nestjs/swagger';
import { portrait } from '../../openapi/examples';

export class SlotDto {
  @ApiProperty({ format: 'date-time', example: portrait.startsAt })
  startsAt!: string;

  @ApiProperty({ format: 'date-time', example: portrait.endsAt })
  endsAt!: string;
}

export class AvailabilityDto {
  @ApiProperty({ format: 'date', example: portrait.date })
  date!: string;

  @ApiProperty({ example: 'Europe/Madrid' })
  timeZone!: string;

  @ApiProperty({ type: [SlotDto] })
  slots!: SlotDto[];
}
