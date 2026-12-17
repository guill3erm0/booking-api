import { Body, Controller, Param, Post } from '@nestjs/common';
import { BusinessPathDto } from '../businesses/dto/business-path.dto';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/credentials.dto';

@Controller('businesses/:slug/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  register(@Param() path: BusinessPathDto, @Body() input: RegisterDto) {
    return this.auth.register(path.slug, input);
  }
}
