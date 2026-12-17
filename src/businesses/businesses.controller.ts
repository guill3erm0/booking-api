import { Controller, Get, Param } from '@nestjs/common';
import { Public } from '../auth/access';
import { Businesses } from './businesses.service';
import { BusinessPathDto } from './dto/business-path.dto';

@Public()
@Controller('businesses')
export class BusinessesController {
  constructor(private readonly businesses: Businesses) {}

  @Get()
  directory() {
    return this.businesses.directory();
  }

  @Get(':slug/services')
  services(@Param() path: BusinessPathDto) {
    return this.businesses.services(path.slug);
  }
}
