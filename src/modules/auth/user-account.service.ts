import { ConflictException, Injectable, NotFoundException, Optional, UnauthorizedException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import * as crypto from 'crypto';
import { DataSource, In, IsNull, Repository } from 'typeorm';
import { Session, SessionStatus } from '../session/entities/session.entity';
import { BusinessProfile } from '../invoice/entities/business-profile.entity';
import { ApiKey, ApiKeyRole } from './entities/api-key.entity';
import { UserAccount } from './entities/user-account.entity';
import { AuthService } from './auth.service';
import { CreateUserAccountDto, RegisterAccountDto } from './dto/user-account.dto';
import { ApiKeyCapability } from './api-key-permissions';
import { generateTemporaryPassword, hashAccountPassword, verifyAccountPassword } from './user-account-password';

const DUMMY_HASH = `scrypt$${'00'.repeat(16)}$${'00'.repeat(64)}`;
const DEFAULT_OPERATOR_DENIED_PERMISSIONS: ApiKeyCapability[] = [
  ApiKeyCapability.AUDIT_READ,
  ApiKeyCapability.STATS_READ,
  ApiKeyCapability.SETTINGS_READ,
  ApiKeyCapability.INFRA_READ,
  ApiKeyCapability.INFRA_WRITE,
  ApiKeyCapability.PLUGINS_READ,
  ApiKeyCapability.PLUGINS_WRITE,
  ApiKeyCapability.APIKEYS_MANAGE,
  ApiKeyCapability.INTEGRATIONS_MANAGE,
];

@Injectable()
export class UserAccountService {
  constructor(
    @InjectRepository(UserAccount, 'main')
    private readonly accountRepo: Repository<UserAccount>,
    @InjectRepository(ApiKey, 'main')
    private readonly apiKeyRepo: Repository<ApiKey>,
    @InjectRepository(Session, 'data')
    private readonly sessionRepo: Repository<Session>,
    private readonly authService: AuthService,
    @Optional()
    @InjectRepository(BusinessProfile, 'data')
    private readonly profileRepo?: Repository<BusinessProfile>,
    @Optional()
    @InjectDataSource('data')
    private readonly dataSource?: DataSource,
  ) {}

  async isSessionOwnedByAnotherKey(sessionId: string, callerApiKeyId: string): Promise<boolean> {
    const session = await this.sessionRepo.findOne({
      where: { id: sessionId },
      select: { id: true, ownerApiKeyId: true },
    });
    return Boolean(session?.ownerApiKeyId && session.ownerApiKeyId !== callerApiKeyId);
  }

  async authenticate(email: string, password: string): Promise<{ account: UserAccount; apiKey: ApiKey }> {
    const normalizedEmail = email.trim().toLowerCase();
    const account = await this.accountRepo.findOne({ where: { email: normalizedEmail } });
    const passwordMatches = await verifyAccountPassword(password, account?.passwordHash ?? DUMMY_HASH);
    if (!account || !account.isActive || !passwordMatches) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const apiKey = await this.authService.validateApiKeyById(account.apiKeyId);
    return { account, apiKey };
  }

  async getByApiKeyId(apiKeyId: string): Promise<UserAccount | null> {
    return this.accountRepo.findOne({ where: { apiKeyId, isActive: true } });
  }

  async list(): Promise<
    Array<
      Pick<UserAccount, 'id' | 'email' | 'displayName' | 'isActive' | 'mustChangePassword' | 'createdAt'> & {
        sessionIds: string[];
        businessName: string | null;
        businessPhone: string | null;
        taxId: string | null;
        whatsappStatus: 'connected' | 'disconnected' | 'not_setup';
        invoicesCount: number;
        customersCount: number;
        productsCount: number;
      }
    >
  > {
    const accounts = await this.accountRepo.find({ order: { createdAt: 'DESC' } });
    const apiKeyIds = accounts.map(account => account.apiKeyId);
    const keys = accounts.length ? await this.apiKeyRepo.find({ where: { id: In(apiKeyIds) } }) : [];
    const sessionsByKey = new Map(keys.map(key => [key.id, key.allowedSessions ?? []]));

    const profiles =
      accounts.length && this.profileRepo
        ? await this.profileRepo.find({ where: { ownerApiKeyId: In(apiKeyIds) } }).catch(() => [])
        : [];
    const profileByKey = new Map(profiles.map(p => [p.ownerApiKeyId, p]));

    const ownedSessions = accounts.length
      ? await this.sessionRepo
          .find({
            where: { ownerApiKeyId: In(apiKeyIds) },
            select: { id: true, ownerApiKeyId: true, status: true },
          })
          .catch(() => [])
      : [];
    const waStatusByKey = new Map<string, 'connected' | 'disconnected' | 'not_setup'>();
    for (const s of ownedSessions) {
      if (!s.ownerApiKeyId) continue;
      const prev = waStatusByKey.get(s.ownerApiKeyId);
      if (s.status === SessionStatus.READY) {
        waStatusByKey.set(s.ownerApiKeyId, 'connected');
      } else if (prev !== 'connected') {
        waStatusByKey.set(s.ownerApiKeyId, 'disconnected');
      }
    }

    const countByTable = async (table: string): Promise<Map<string, number>> => {
      const map = new Map<string, number>();
      if (!this.dataSource || apiKeyIds.length === 0) return map;
      try {
        const rows = (await this.dataSource.query(
          `SELECT ownerApiKeyId, COUNT(*) as cnt FROM ${table} GROUP BY ownerApiKeyId`,
        )) as Array<{ ownerApiKeyId: string; cnt: number | string }>;
        for (const r of rows) {
          if (r.ownerApiKeyId) map.set(r.ownerApiKeyId, Number(r.cnt) || 0);
        }
      } catch {
        // Ignore if table not initialized yet
      }
      return map;
    };

    const [invoiceCounts, customerCounts, productCounts] = await Promise.all([
      countByTable('invoice_invoices'),
      countByTable('invoice_customers'),
      countByTable('invoice_products'),
    ]);

    return accounts.map(({ id, email, displayName, isActive, mustChangePassword, createdAt, apiKeyId }) => {
      const prof = profileByKey.get(apiKeyId);
      return {
        id,
        email,
        displayName,
        isActive,
        mustChangePassword,
        createdAt,
        sessionIds: sessionsByKey.get(apiKeyId) ?? [],
        businessName: prof?.name ?? null,
        businessPhone: prof?.phone ?? null,
        taxId: prof?.taxId ?? null,
        whatsappStatus: waStatusByKey.get(apiKeyId) ?? 'not_setup',
        invoicesCount: invoiceCounts.get(apiKeyId) ?? 0,
        customersCount: customerCounts.get(apiKeyId) ?? 0,
        productsCount: productCounts.get(apiKeyId) ?? 0,
      };
    });
  }

  async create(dto: CreateUserAccountDto): Promise<{ account: UserAccount; temporaryPassword: string }> {
    const email = dto.email.trim().toLowerCase();
    if (await this.accountRepo.findOne({ where: { email } })) {
      throw new ConflictException('An account already exists for this email');
    }

    const sessions = await this.sessionRepo.find({ where: { id: In(dto.sessionIds) } });
    if (sessions.length !== dto.sessionIds.length) {
      throw new NotFoundException('One or more selected WhatsApp sessions do not exist');
    }

    const duplicate = sessions.find(session => session.ownerApiKeyId !== null);
    if (duplicate) {
      throw new ConflictException(`WhatsApp session ${duplicate.id} is already assigned to another account`);
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashAccountPassword(temporaryPassword);
    const { apiKey } = await this.authService.createApiKey({
      name: `Account: ${email}`,
      role: ApiKeyRole.OPERATOR,
      allowedSessions: dto.sessionIds,
      deniedPermissions: DEFAULT_OPERATOR_DENIED_PERMISSIONS,
    });

    try {
      const account = this.accountRepo.create({
        email,
        displayName: dto.displayName.trim(),
        passwordHash,
        apiKeyId: apiKey.id,
        isActive: true,
        mustChangePassword: true,
      });
      const saved = await this.accountRepo.save(account, { transaction: false });
      const assignment = await this.sessionRepo.update(
        { id: In(dto.sessionIds), ownerApiKeyId: IsNull() },
        { ownerApiKeyId: apiKey.id },
      );
      if (assignment.affected !== dto.sessionIds.length) {
        throw new ConflictException('One or more selected WhatsApp sessions were assigned concurrently');
      }
      return { account: saved, temporaryPassword };
    } catch (error) {
      await this.sessionRepo.update({ id: In(dto.sessionIds), ownerApiKeyId: apiKey.id }, { ownerApiKeyId: null });
      await this.accountRepo.delete({ apiKeyId: apiKey.id });
      await this.authService.delete(apiKey.id);
      throw error;
    }
  }

  async bootstrapAdmin(
    apiKey: ApiKey,
    dto: { email: string; displayName: string; password: string },
  ): Promise<UserAccount> {
    if (apiKey.role !== ApiKeyRole.ADMIN || apiKey.allowedSessions?.length || apiKey.allowedChats?.length) {
      throw new UnauthorizedException('An unrestricted admin API key is required');
    }
    const email = dto.email.trim().toLowerCase();
    if (await this.accountRepo.findOne({ where: { email } })) {
      throw new ConflictException('An account already exists for this email');
    }
    if (await this.accountRepo.findOne({ where: { apiKeyId: apiKey.id } })) {
      throw new ConflictException('This administrator API key is already linked to an account');
    }
    const account = this.accountRepo.create({
      email,
      displayName: dto.displayName.trim(),
      passwordHash: await hashAccountPassword(dto.password),
      apiKeyId: apiKey.id,
      isActive: true,
      mustChangePassword: false,
    });
    return this.accountRepo.save(account, { transaction: false });
  }

  async changePassword(apiKeyId: string, newPassword: string): Promise<void> {
    const account = await this.accountRepo.findOne({ where: { apiKeyId, isActive: true } });
    if (!account) throw new NotFoundException('No email login is linked to this account');
    account.passwordHash = await hashAccountPassword(newPassword);
    account.mustChangePassword = false;
    await this.accountRepo.save(account, { transaction: false });
  }

  /**
   * Public self-signup: provisions a dedicated scoped OPERATOR key, UserAccount,
   * and an isolated starter WhatsApp session so the user can immediately connect
   * QR-Scan or Meta Cloud API without seeing any other user's data.
   */
  async register(dto: RegisterAccountDto): Promise<{ account: UserAccount; apiKey: ApiKey }> {
    const email = dto.email.trim().toLowerCase();
    if (await this.accountRepo.findOne({ where: { email } })) {
      throw new ConflictException('An account already exists for this email');
    }

    const passwordHash = await hashAccountPassword(dto.password);
    const pendingMarker = `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const { apiKey } = await this.authService.createApiKey({
      name: `Account: ${email}`,
      role: ApiKeyRole.OPERATOR,
      allowedSessions: [pendingMarker],
      deniedPermissions: DEFAULT_OPERATOR_DENIED_PERMISSIONS,
    });

    let createdSessionId: string | null = null;
    try {
      const account = this.accountRepo.create({
        email,
        displayName: dto.displayName.trim(),
        passwordHash,
        apiKeyId: apiKey.id,
        isActive: true,
        mustChangePassword: false,
      });
      const savedAccount = await this.accountRepo.save(account, { transaction: false });

      const baseSlug = email.split('@')[0].replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 24) || 'user';
      const sessionName = `${baseSlug}-${apiKey.id.slice(0, 6)}`;
      const starterSession = this.sessionRepo.create({
        name: sessionName,
        status: SessionStatus.CREATED,
        config: {},
        ownerApiKeyId: apiKey.id,
      });
      const savedSession = await this.sessionRepo.save(starterSession, { transaction: false });
      createdSessionId = savedSession.id;

      const updatedKey = await this.authService.update(apiKey.id, {
        allowedSessions: [savedSession.id],
      });

      if (this.profileRepo) {
        const cleanBizPhone = (dto.businessPhone || '').replace(/[^0-9]/g, '') || null;
        const bizProfile = this.profileRepo.create({
          ownerApiKeyId: apiKey.id,
          name: (dto.businessName || dto.displayName).trim(),
          phone: cleanBizPhone,
          email,
          address: dto.businessAddress?.trim() || null,
          taxId: dto.taxId?.trim() || null,
          currency: '₹',
          invoicePrefix: 'INV-',
          nextInvoiceNumber: 1001,
          nextQuotationNumber: 1001,
          terms: 'Payment is due within 7 days. Thank you for your business!',
          autoReplyBotEnabled: true,
          incomingWebhookSecret: `bf_wh_${crypto.randomBytes(12).toString('hex')}`,
          metaVerifyToken: `bf_meta_${crypto.randomBytes(10).toString('hex')}`,
          whatsappProvider: 'qr_session',
          notifyOwnerOnEvents: false,
        });
        await this.profileRepo.save(bizProfile, { transaction: false });
      }

      return { account: savedAccount, apiKey: updatedKey };
    } catch (error) {
      if (this.profileRepo) {
        await this.profileRepo.delete({ ownerApiKeyId: apiKey.id }).catch(() => undefined);
      }
      if (createdSessionId) {
        await this.sessionRepo.delete({ id: createdSessionId }).catch(() => undefined);
      }
      await this.accountRepo.delete({ apiKeyId: apiKey.id }).catch(() => undefined);
      await this.authService.delete(apiKey.id).catch(() => undefined);
      throw error;
    }
  }

  /** Allows a signed-in UserAccount to create an additional WhatsApp session scoped to itself. */
  async createOwnSession(apiKey: ApiKey, rawName: string): Promise<Session> {
    const account = await this.getByApiKeyId(apiKey.id);
    if (!account) {
      throw new UnauthorizedException('An active email account is required to create a personal session');
    }
    const name = rawName.trim();
    const existing = await this.sessionRepo.findOne({ where: { name } });
    if (existing) {
      throw new ConflictException(`Session "${name}" already exists`);
    }

    const created = this.sessionRepo.create({
      name,
      status: SessionStatus.CREATED,
      config: {},
      ownerApiKeyId: apiKey.id,
    });
    const saved = await this.sessionRepo.save(created, { transaction: false });

    const currentAllowed = (apiKey.allowedSessions ?? []).filter(id => !id.startsWith('pending-'));
    if (apiKey.role !== ApiKeyRole.ADMIN || currentAllowed.length > 0) {
      await this.authService.update(apiKey.id, {
        allowedSessions: [...currentAllowed, saved.id],
      });
    }
    return saved;
  }
}
