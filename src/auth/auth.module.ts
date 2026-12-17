import { Module } from '@nestjs/common';
import { BusinessesModule } from '../businesses/businesses.module';
import { DatabaseModule } from '../database/database.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [DatabaseModule, BusinessesModule],
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}
