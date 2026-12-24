import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { getEnv } from '../config/env';

const PREFIX = 'v1';

function deriveAes256Key(overrideKey?: string): Buffer {
  const raw =
    overrideKey ??
    process.env.DATA_ENCRYPTION_KEY?.trim() ??
    getEnv().COOKIE_SECRET ??
    getEnv().JWT_ACCESS_SECRET;
  return createHash('sha256').update(`oh-field-crypto:${raw}`, 'utf8').digest();
}

export function encryptField(plaintext: string, overrideKey?: string): string {
  const key = deriveAes256Key(overrideKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptField(payload: string, overrideKey?: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error('Unsupported encrypted payload format.');
  }
  const key = deriveAes256Key(overrideKey);
  const iv = Buffer.from(parts[1]!, 'base64url');
  const tag = Buffer.from(parts[2]!, 'base64url');
  const ciphertext = Buffer.from(parts[3]!, 'base64url');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('Malformed encrypted payload parameters.');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
