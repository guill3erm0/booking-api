import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BusinessAccessGuard } from './business-access.guard';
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
  providers: [AuthService, { provide: APP_GUARD, useClass: BusinessAccessGuard }],
})
export class AuthModule {}
