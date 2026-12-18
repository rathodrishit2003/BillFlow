import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_GUARD } from '@nestjs/core';
import { ApiKey } from './entities/api-key.entity';
import { BrowserSession } from './entities/browser-session.entity';
import { AuthService } from './auth.service';
import { BrowserSessionService } from './browser-session.service';
import { ApiKeyUsageTracker } from './api-key-usage-tracker.service';
import { ChatScopeService } from './chat-scope.service';
import { ActiveKeyIndex } from './active-key-index';
import { AuthController } from './auth.controller';
import { AuthValidateController } from './auth-validate.controller';
import { BrowserSessionController } from './browser-session.controller';
import { ApiKeyGuard } from './guards/api-key.guard';
import { ProxyAwareThrottlerGuard } from '../../common/security/proxy-aware-throttler.guard';
import { UserAccount } from './entities/user-account.entity';
import { UserAccountService } from './user-account.service';
import { UserAccountController } from './user-account.controller';
import { Session } from '../session/entities/session.entity';
import { BusinessProfile } from '../invoice/entities/business-profile.entity';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([ApiKey, BrowserSession, UserAccount], 'main'),
    TypeOrmModule.forFeature([Session, BusinessProfile], 'data'),
  ],
  controllers: [AuthController, AuthValidateController, BrowserSessionController, UserAccountController],
  providers: [
    AuthService,
    BrowserSessionService,
    UserAccountService,
    ApiKeyUsageTracker,
    ChatScopeService,
    ActiveKeyIndex,
    {
      provide: APP_GUARD,
      useClass: ProxyAwareThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ApiKeyGuard,
    },
  ],
  exports: [AuthService, BrowserSessionService, ChatScopeService, ActiveKeyIndex],
})
export class AuthModule {}
