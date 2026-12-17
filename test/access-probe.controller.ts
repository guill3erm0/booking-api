import { Controller, Get } from '@nestjs/common';
import { CurrentUser, Roles, type Principal } from '../src/auth/access';

// Mounted only by the Nest testing module.
@Controller('businesses/:slug/probe')
export class AccessProbeController {
  @Get('identity')
  identity(@CurrentUser() user: Principal) {
    return user;
  }

  @Roles('ADMIN')
  @Get('admin')
  admin() {
    return { allowed: true };
  }

  @Roles('CUSTOMER')
  @Get('customer')
  customer() {
    return { allowed: true };
  }
}
