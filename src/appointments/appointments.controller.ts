import { Body, Controller, Get, Header, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser, Roles, type Principal } from '../auth/access';
import { LocalDateQueryDto } from '../availability/dto/availability-query.dto';
import { ApiErrors } from '../openapi/api-errors';
import { AppointmentsService } from './appointments.service';
import { AgendaEntryDto, AppointmentDto } from './dto/appointment.dto';
import { CreateAppointmentDto } from './dto/create-appointment.dto';

@ApiTags('Appointments')
@ApiBearerAuth()
@ApiParam({
  name: 'slug',
  type: String,
  example: 'luz',
  description: 'Studio linked to the signed-in account.',
})
@ApiErrors('UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND')
@Controller('businesses/:slug/appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Post()
  @Roles('CUSTOMER')
  @ApiOperation({
    summary: 'Customer · Book a pending appointment',
    description:
      'Send a service and a free start. An overlapping active booking returns 409, even for another service.',
  })
  @ApiCreatedResponse({ type: AppointmentDto })
  @ApiErrors('INVALID_INPUT', 'OUTSIDE_BOOKING_WINDOW', 'INVALID_SLOT', 'SLOT_TAKEN')
  create(@CurrentUser() actor: Principal, @Body() input: CreateAppointmentDto) {
    return this.appointments.create(actor, input);
  }

  @Get('me')
  @Roles('CUSTOMER')
  @ApiOperation({ summary: 'Customer · List my appointments, including cancellations' })
  @ApiOkResponse({ type: [AppointmentDto] })
  @Header('Cache-Control', 'no-store')
  mine(@CurrentUser() actor: Principal) {
    return this.appointments.mine(actor);
  }

  @Get()
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Admin · List the studio agenda for a local day',
    description: 'Includes every status and accepts historical dates.',
  })
  @ApiOkResponse({ type: [AgendaEntryDto] })
  @ApiErrors('INVALID_INPUT')
  @Header('Cache-Control', 'no-store')
  agenda(@CurrentUser() actor: Principal, @Query() query: LocalDateQueryDto) {
    return this.appointments.agenda(actor, query.date);
  }
}
