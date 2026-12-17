import { Body, Controller, Header, HttpCode, Param, Post } from '@nestjs/common';
import { BusinessPathDto } from '../businesses/dto/business-path.dto';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './dto/credentials.dto';

@Controller('businesses/:slug/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  register(@Param() path: BusinessPathDto, @Body() input: RegisterDto) {
    return this.auth.register(path.slug, input);
  }

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  login(@Param() path: BusinessPathDto, @Body() input: LoginDto) {
    return this.auth.login(path.slug, input);
  }
}
