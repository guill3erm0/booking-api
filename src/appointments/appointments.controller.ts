import { Body, Controller, Get, Header, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type Principal } from '../auth/access';
import { LocalDateQueryDto } from '../availability/dto/availability-query.dto';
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

  @Get('me')
  @Roles('CUSTOMER')
  @Header('Cache-Control', 'no-store')
  mine(@CurrentUser() actor: Principal) {
    return this.appointments.mine(actor);
  }

  @Get()
  @Roles('ADMIN')
  @Header('Cache-Control', 'no-store')
  agenda(@CurrentUser() actor: Principal, @Query() query: LocalDateQueryDto) {
    return this.appointments.agenda(actor, query.date);
  }
}
