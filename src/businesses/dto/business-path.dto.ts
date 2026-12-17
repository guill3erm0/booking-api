import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';

export class BusinessPathDto {
  @ApiProperty({ example: 'luz', description: 'Studio slug from the public directory.' })
  @Matches(/^[a-z][a-z0-9-]*$/)
  slug!: string;
}
