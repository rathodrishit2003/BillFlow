import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { UserAccountService } from './user-account.service';
import {
  AccountLoginDto,
  BootstrapAccountDto,
  ChangeAccountPasswordDto,
  CreateOwnSessionDto,
  CreateUserAccountDto,
  RegisterAccountDto,
} from './dto/user-account.dto';
import { SessionResponseDto } from '../session/dto';
import {
  Capability,
  CapabilityAgnostic,
  CurrentApiKey,
  Public,
  RequireRole,
  RequireUnscopedKey,
} from './decorators/auth.decorators';
import { ApiKey, ApiKeyRole } from './entities/api-key.entity';
import { ApiKeyCapability } from './api-key-permissions';
import { BrowserSessionService } from './browser-session.service';
import {
  assertBrowserCsrfSafe,
  extractBrowserSessionCookie,
  formatSessionSetCookie,
  isSecureCookieRequest,
} from './browser-session.util';
import { EngineFactory } from '../../engine/engine.factory';
import { resolveClientIp } from '../../common/utils/ip';
import { AuditService } from '../audit/audit.service';
import { AuditAction } from '../audit/entities/audit-log.entity';

@ApiTags('accounts')
@Controller('auth')
export class UserAccountController {
  constructor(
    private readonly accountService: UserAccountService,
    private readonly browserSessionService: BrowserSessionService,
    private readonly configService: ConfigService,
    private readonly engineFactory: EngineFactory,
    private readonly auditService: AuditService,
  ) {}

  private async issueAccountBrowserSession(
    account: { id: string; email: string; displayName: string; mustChangePassword: boolean },
    apiKey: ApiKey,
    req: Request,
    res: Response,
  ) {
    const trustedProxies = this.configService.get<string[]>('security.trustedProxies') ?? [];
    const { token, session, ttlMs } = await this.browserSessionService.createSession(apiKey);
    const secure = isSecureCookieRequest(
      req,
      trustedProxies,
      this.configService.get<boolean | undefined>('auth.dashboardSessionCookieSecure'),
    );
    res.setHeader('Set-Cookie', formatSessionSetCookie(token, Math.floor(ttlMs / 1000), secure));
    res.setHeader('Cache-Control', 'no-store');
    await this.auditService.logInfo(AuditAction.BROWSER_SESSION_CREATED, {
      apiKey,
      ipAddress: resolveClientIp(req, trustedProxies),
      userAgent: req.headers['user-agent'],
      method: req.method,
      path: req.path,
      metadata: { browserSessionId: session.id, accountId: account.id, email: account.email },
    });
    return {
      valid: true,
      role: apiKey.role,
      engineType: this.engineFactory.getCurrentEngine(),
      scoped: (apiKey.allowedSessions?.length ?? 0) > 0,
      deniedPermissions: apiKey.deniedPermissions ?? [],
      apiKeyId: apiKey.id,
      email: account.email,
      displayName: account.displayName,
      mustChangePassword: account.mustChangePassword,
    };
  }

  @Post('account-session')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with an email and password' })
  async login(@Body() dto: AccountLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const trustedProxies = this.configService.get<string[]>('security.trustedProxies') ?? [];
    assertBrowserCsrfSafe(req, trustedProxies);
    const priorToken = extractBrowserSessionCookie(req.headers.cookie);
    if (priorToken) await this.browserSessionService.revokeByToken(priorToken);
    const { account, apiKey } = await this.accountService.authenticate(dto.email, dto.password);
    return this.issueAccountBrowserSession(account, apiKey, req, res);
  }

  @Post('register')
  @Public()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new self-service user account with an isolated workspace & session' })
  async register(@Body() dto: RegisterAccountDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const trustedProxies = this.configService.get<string[]>('security.trustedProxies') ?? [];
    assertBrowserCsrfSafe(req, trustedProxies);
    const priorToken = extractBrowserSessionCookie(req.headers.cookie);
    if (priorToken) await this.browserSessionService.revokeByToken(priorToken);
    const { account, apiKey } = await this.accountService.register(dto);
    return this.issueAccountBrowserSession(account, apiKey, req, res);
  }

  @Post('account-sessions')
  @Capability(ApiKeyCapability.SESSIONS_CREATE)
  @RequireRole(ApiKeyRole.OPERATOR)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a personal WhatsApp session owned by the signed-in account' })
  async createOwnSession(
    @Body() dto: CreateOwnSessionDto,
    @CurrentApiKey() apiKey?: ApiKey,
  ): Promise<SessionResponseDto> {
    if (!apiKey) throw new UnauthorizedException('An authenticated account is required');
    const session = await this.accountService.createOwnSession(apiKey, dto.name);
    await this.auditService.logInfo(AuditAction.SESSION_CREATED, {
      sessionId: session.id,
      sessionName: session.name,
      apiKey,
    });
    return SessionResponseDto.fromEntity(session, false);
  }

  @Post('account-bootstrap')
  @Capability(ApiKeyCapability.APIKEYS_MANAGE)
  @RequireRole(ApiKeyRole.ADMIN)
  @RequireUnscopedKey()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Link an email/password login to the current administrator API key' })
  async bootstrapAdmin(@Body() dto: BootstrapAccountDto, @CurrentApiKey() apiKey?: ApiKey) {
    if (!apiKey) throw new UnauthorizedException('Administrator API key is required');
    const account = await this.accountService.bootstrapAdmin(apiKey, {
      email: dto.email,
      displayName: dto.displayName,
      password: dto.newPassword,
    });
    return { id: account.id, email: account.email, displayName: account.displayName };
  }

  @Get('accounts')
  @Capability(ApiKeyCapability.APIKEYS_MANAGE)
  @RequireRole(ApiKeyRole.ADMIN)
  @RequireUnscopedKey()
  @ApiOperation({ summary: 'List provisioned user accounts and assigned sessions' })
  list() {
    return this.accountService.list();
  }

  @Post('accounts')
  @Capability(ApiKeyCapability.APIKEYS_MANAGE)
  @RequireRole(ApiKeyRole.ADMIN)
  @RequireUnscopedKey()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a user account with an exclusive set of WhatsApp sessions' })
  async create(@Body() dto: CreateUserAccountDto) {
    const { account, temporaryPassword } = await this.accountService.create(dto);
    return {
      id: account.id,
      email: account.email,
      displayName: account.displayName,
      sessionIds: dto.sessionIds,
      temporaryPassword,
      mustChangePassword: true,
    };
  }

  @Post('change-password')
  @CapabilityAgnostic()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Set a new password for the signed-in email account' })
  async changePassword(@Body() dto: ChangeAccountPasswordDto, @CurrentApiKey() apiKey?: ApiKey): Promise<void> {
    if (!apiKey) throw new UnauthorizedException('A signed-in account is required');
    await this.accountService.changePassword(apiKey.id, dto.newPassword);
  }
}
