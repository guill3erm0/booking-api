import { ApiProperty } from '@nestjs/swagger';
import { TOKEN_TTL_SECONDS } from '../token';

export class CustomerDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'email', example: 'demo@example.test' })
  email!: string;
}

export class TokenDto {
  @ApiProperty({ description: 'Paste this value into Authorize without the Bearer prefix.' })
  accessToken!: string;

  @ApiProperty({ type: 'integer', description: 'Lifetime in seconds.', example: TOKEN_TTL_SECONDS })
  expiresIn!: number;
}
