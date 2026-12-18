import { ConflictException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { Session } from '../session/entities/session.entity';
import { ApiKey } from './entities/api-key.entity';
import { UserAccount } from './entities/user-account.entity';
import { AuthService } from './auth.service';
import { UserAccountService } from './user-account.service';

describe('UserAccountService', () => {
  it('rolls back provisioning when a selected session was claimed concurrently', async () => {
    const accountRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((value: UserAccount) => value),
      save: jest.fn((value: UserAccount) => Promise.resolve(value)),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const sessionRepo = {
      find: jest.fn().mockResolvedValue([{ id: 'session-1', ownerApiKeyId: null }]),
      update: jest.fn().mockResolvedValueOnce({ affected: 0 }).mockResolvedValueOnce({ affected: 0 }),
    };
    const authService = {
      createApiKey: jest.fn().mockResolvedValue({ apiKey: { id: 'account-key' } }),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    const service = new UserAccountService(
      accountRepo as unknown as Repository<UserAccount>,
      {} as Repository<ApiKey>,
      sessionRepo as unknown as Repository<Session>,
      authService as unknown as AuthService,
    );

    await expect(
      service.create({
        email: 'alex@example.com',
        displayName: 'Alex',
        sessionIds: ['session-1'],
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(sessionRepo.update).toHaveBeenCalledTimes(2);
    expect(sessionRepo.update).toHaveBeenLastCalledWith(expect.objectContaining({ ownerApiKeyId: 'account-key' }), {
      ownerApiKeyId: null,
    });
    expect(accountRepo.delete).toHaveBeenCalledWith({ apiKeyId: 'account-key' });
    expect(authService.delete).toHaveBeenCalledWith('account-key');
  });
});
