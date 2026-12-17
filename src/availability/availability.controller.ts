import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { Public } from '../auth/access';
import { BusinessPathDto } from '../businesses/dto/business-path.dto';
import { AvailabilityService } from './availability.service';
import { AvailabilityQueryDto } from './dto/availability-query.dto';

@Controller('businesses/:slug/availability')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Param() path: BusinessPathDto, @Query() query: AvailabilityQueryDto) {
    return this.availability.list(path.slug, query);
  }
}
