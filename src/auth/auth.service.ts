import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { apiError } from '../api-error';
import { Businesses } from '../businesses/businesses.service';
import { Database } from '../database/database.module';
import { Prisma } from '../generated/prisma/client';
import type { LoginDto, RegisterDto } from './dto/credentials.dto';
import { hashPassword, verifyPassword } from './password';
import { TOKEN_TTL_SECONDS } from './token';

@Injectable()
export class AuthService {
  private readonly dummyHash = hashPassword(randomBytes(32).toString('hex'));

  constructor(
    private readonly db: Database,
    private readonly businesses: Businesses,
    private readonly jwt: JwtService,
  ) {}

  async register(slug: string, input: RegisterDto) {
    const businessId = await this.businesses.idForSlug(slug);
    const passwordHash = await hashPassword(input.password);
    try {
      const user = await this.db.client.user.create({
        data: { businessId, emailNormalized: input.email, passwordHash, role: 'CUSTOMER' },
        select: { id: true, emailNormalized: true },
      });
      return { id: user.id, email: user.emailNormalized };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw apiError('EMAIL_IN_USE');
      }
      throw error;
    }
  }

  async login(slug: string, input: LoginDto) {
    const businessId = await this.businesses.idForSlug(slug);
    const user = await this.db.client.user.findUnique({
      where: { businessId_emailNormalized: { businessId, emailNormalized: input.email } },
      select: { id: true, role: true, passwordHash: true },
    });
    // Keep an Argon2 verification on the unknown-email path as well.
    const matches = await verifyPassword(
      user?.passwordHash ?? (await this.dummyHash),
      input.password,
    );
    if (!user || !matches) throw apiError('UNAUTHORIZED');

    const accessToken = await this.jwt.signAsync({ sub: user.id, businessId, role: user.role });
    return { accessToken, expiresIn: TOKEN_TTL_SECONDS };
  }
}
