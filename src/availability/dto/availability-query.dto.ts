import { IsString, IsUUID } from 'class-validator';

export class LocalDateQueryDto {
  @IsString()
  date!: string;
}

export class AvailabilityQueryDto extends LocalDateQueryDto {
  @IsUUID()
  serviceId!: string;
}
