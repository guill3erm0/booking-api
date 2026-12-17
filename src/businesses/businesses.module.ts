import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { BusinessesController } from './businesses.controller';
import { Businesses } from './businesses.service';

@Module({
  imports: [DatabaseModule],
  controllers: [BusinessesController],
  providers: [Businesses],
  exports: [Businesses],
})
export class BusinessesModule {}
