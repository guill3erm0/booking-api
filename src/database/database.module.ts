import { Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import { createDatabase } from './client';

@Injectable()
export class Database implements OnModuleDestroy {
  readonly client = createDatabase();

  async onModuleDestroy() {
    await this.client.$disconnect();
  }
}

@Module({ providers: [Database], exports: [Database] })
export class DatabaseModule {}
