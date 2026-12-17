import { Body, Controller, Post } from '@nestjs/common';
import { CurrentUser, Roles, type Principal } from '../auth/access';
import { AppointmentsService } from './appointments.service';
import { CreateAppointmentDto } from './dto/create-appointment.dto';

@Controller('businesses/:slug/appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Post()
  @Roles('CUSTOMER')
  create(@CurrentUser() actor: Principal, @Body() input: CreateAppointmentDto) {
    return this.appointments.create(actor, input);
  }
}
