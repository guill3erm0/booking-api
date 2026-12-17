import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { requiredEnv } from '../database/environment';
import { tokenOptions } from './token';
import { BusinessesModule } from '../businesses/businesses.module';
import { DatabaseModule } from '../database/database.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [
    DatabaseModule,
    BusinessesModule,
    JwtModule.registerAsync({ useFactory: () => tokenOptions(requiredEnv('JWT_SECRET')) }),
  ],
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}
