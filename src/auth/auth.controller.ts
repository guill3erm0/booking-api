import { Body, Controller, Header, HttpCode, Param, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BusinessPathDto } from '../businesses/dto/business-path.dto';
import { ApiErrors } from '../openapi/api-errors';
import { CustomerDto, TokenDto } from './dto/auth-response.dto';
import { AuthService } from './auth.service';
import { Public } from './access';
import { LoginDto, RegisterDto } from './dto/credentials.dto';

@ApiTags('Authentication')
@Controller('businesses/:slug/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a customer at this studio' })
  @ApiCreatedResponse({ type: CustomerDto })
  @ApiErrors('INVALID_INPUT', 'NOT_FOUND', 'EMAIL_IN_USE')
  register(@Param() path: BusinessPathDto, @Body() input: RegisterDto) {
    return this.auth.register(path.slug, input);
  }

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Sign in and get a Bearer token' })
  @ApiOkResponse({ type: TokenDto })
  @ApiErrors('INVALID_INPUT', 'UNAUTHORIZED', 'NOT_FOUND')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  login(@Param() path: BusinessPathDto, @Body() input: LoginDto) {
    return this.auth.login(path.slug, input);
  }
}
