import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/access';
import { BusinessPathDto } from '../businesses/dto/business-path.dto';
import { ApiErrors } from '../openapi/api-errors';
import { AvailabilityService } from './availability.service';
import { AvailabilityDto } from './dto/availability.dto';
import { AvailabilityQueryDto } from './dto/availability-query.dto';

@ApiTags('Availability')
@Controller('businesses/:slug/availability')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Find free UTC slots for a local day',
    description:
      'Choose today or one of the next 29 studio dates. Availability can change until the booking is saved.',
  })
  @ApiOkResponse({ type: AvailabilityDto })
  @ApiErrors('INVALID_INPUT', 'OUTSIDE_BOOKING_WINDOW', 'NOT_FOUND')
  @Header('Cache-Control', 'no-store')
  list(@Param() path: BusinessPathDto, @Query() query: AvailabilityQueryDto) {
    return this.availability.list(path.slug, query);
  }
}
