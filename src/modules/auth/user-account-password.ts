import { randomBytes, scrypt, timingSafeEqual } from 'crypto';

const HASH_BYTES = 64;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, HASH_BYTES, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashAccountPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await derive(password, salt);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export async function verifyAccountPassword(password: string, encoded: string): Promise<boolean> {
  const [algorithm, saltHex, hashHex, extra] = encoded.split('$');
  if (algorithm !== 'scrypt' || !saltHex || !hashHex || extra !== undefined || !/^[a-f0-9]{32}$/i.test(saltHex)) {
    return false;
  }
  if (!/^[a-f0-9]{128}$/i.test(hashHex)) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await derive(password, Buffer.from(saltHex, 'hex'));
  return timingSafeEqual(actual, expected);
}

export function generateTemporaryPassword(): string {
  return randomBytes(24).toString('base64url');
}
