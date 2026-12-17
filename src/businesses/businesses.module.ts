import { Injectable, Module } from '@nestjs/common';
import { apiError } from '../api-error';
import { Database, DatabaseModule } from '../database/database.module';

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
}

@Module({ imports: [DatabaseModule], providers: [Businesses], exports: [Businesses] })
export class BusinessesModule {}
