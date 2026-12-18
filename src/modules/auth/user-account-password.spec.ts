import { hashAccountPassword, verifyAccountPassword } from './user-account-password';

describe('account password hashing', () => {
  it('verifies the original password without storing it in the encoded hash', async () => {
    const password = 'correct-horse-battery-staple';
    const encoded = await hashAccountPassword(password);

    expect(encoded).toMatch(/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    expect(encoded).not.toContain(password);
    await expect(verifyAccountPassword(password, encoded)).resolves.toBe(true);
    await expect(verifyAccountPassword('wrong-password', encoded)).resolves.toBe(false);
  });

  it('rejects malformed or unsupported password hashes', async () => {
    await expect(verifyAccountPassword('password', 'plain-text')).resolves.toBe(false);
    await expect(verifyAccountPassword('password', 'scrypt$00$00')).resolves.toBe(false);
  });
});
