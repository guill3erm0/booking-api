import { Injectable } from '@nestjs/common';
import { apiError } from '../api-error';
import { Businesses } from '../businesses/businesses.module';
import { Database } from '../database/database.module';
import { Prisma } from '../generated/prisma/client';
import type { RegisterDto } from './dto/credentials.dto';
import { hashPassword } from './password';

@Injectable()
export class AuthService {
  constructor(
    private readonly db: Database,
    private readonly businesses: Businesses,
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
}
