import { Injectable } from '@nestjs/common';
import { apiError } from '../api-error';
import { Database } from '../database/database.module';

@Injectable()
export class Businesses {
  constructor(private readonly db: Database) {}

  async idForSlug(slug: string): Promise<string> {
    const business = await this.db.client.business.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (!business) throw apiError('NOT_FOUND');
    return business.id;
  }

  directory() {
    return this.db.client.business.findMany({
      select: { slug: true, name: true, timeZone: true },
      orderBy: { slug: 'asc' },
    });
  }

  async services(slug: string) {
    const businessId = await this.idForSlug(slug);
    return this.db.client.service.findMany({
      where: { businessId },
      select: { id: true, name: true, durationMinutes: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }
}
