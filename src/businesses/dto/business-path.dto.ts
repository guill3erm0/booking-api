import { Matches } from 'class-validator';

export class BusinessPathDto {
  @Matches(/^[a-z][a-z0-9-]*$/)
  slug!: string;
}
