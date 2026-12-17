import { Controller, Get, Param } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/access';
import { ApiErrors } from '../openapi/api-errors';
import { Businesses } from './businesses.service';
import { BusinessPathDto } from './dto/business-path.dto';
import { BusinessDto, ServiceDto } from './dto/catalog.dto';

@ApiTags('Catalog')
@Public()
@Controller('businesses')
export class BusinessesController {
  constructor(private readonly businesses: Businesses) {}

  @Get()
  @ApiOperation({ summary: 'List studios and their time zones' })
  @ApiOkResponse({ type: [BusinessDto] })
  directory() {
    return this.businesses.directory();
  }

  @Get(':slug/services')
  @ApiOperation({ summary: 'List services and durations at this studio' })
  @ApiOkResponse({ type: [ServiceDto] })
  @ApiErrors('INVALID_INPUT', 'NOT_FOUND')
  services(@Param() path: BusinessPathDto) {
    return this.businesses.services(path.slug);
  }
}
