import { IsString, IsUUID } from 'class-validator';

export class CreateAppointmentDto {
  @IsUUID()
  serviceId!: string;

  @IsString()
  startsAt!: string;
}
