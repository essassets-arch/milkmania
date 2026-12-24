import { decryptField, encryptField } from './field-crypto.util';
import {
  buildOtpAuthUri,
  generateBackupCodes,
  generateTotpCode,
  generateTotpSecret,
  hashBackupCode,
  verifyTotpCode,
} from './totp.util';

describe('AES-256-GCM field crypto & RFC 6238 TOTP MFA utilities', () => {
  it('encrypts and decrypts secrets with AES-256-GCM and rejects tampered ciphertext or wrong keys', () => {
    const key = 'test_master_encryption_key_32_chars_min';
    const secret = 'JBSWY3DPEHPK3PXP';
    const enc = encryptField(secret, key);

    expect(enc.startsWith('v1:')).toBe(true);
    expect(enc).not.toContain(secret);
    expect(decryptField(enc, key)).toBe(secret);

    // Wrong key must fail authentication tag check
    expect(() => decryptField(enc, 'wrong_key_value_must_fail_decryption')).toThrow();

    // Tampered ciphertext must fail authentication tag check
    const parts = enc.split(':');
    const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:AAAA${parts[3]!.slice(4)}`;
    expect(() => decryptField(tampered, key)).toThrow();
  });

  it('generates valid RFC 6238 TOTP codes, accepts ±30s drift, and rejects stale/invalid codes', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);

    const nowMs = 1766560000_000;
    const code = generateTotpCode(secret, nowMs);
    expect(code).toMatch(/^\d{6}$/);

    expect(verifyTotpCode(secret, code, 1, nowMs)).toBe(true);
    expect(verifyTotpCode(secret, code, 1, nowMs + 30_000)).toBe(true);
    expect(verifyTotpCode(secret, code, 1, nowMs - 30_000)).toBe(true);
    expect(verifyTotpCode(secret, code, 1, nowMs + 120_000)).toBe(false);
    expect(verifyTotpCode(secret, '000000', 0, nowMs)).toBe(code === '000000');

    const uri = buildOtpAuthUri({
      issuer: 'Organic HILLS',
      accountName: 'admin@organichills.in',
      secret,
    });
    expect(uri).toContain('otpauth://totp/');
    expect(uri).toContain(`secret=${secret}`);
  });

  it('generates formatted single-use backup codes and hashes them deterministically', () => {
    const codes = generateBackupCodes(8);
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    for (const c of codes) {
      expect(c).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    }
    const h1 = hashBackupCode(codes[0]!, 'secret');
    const h2 = hashBackupCode(codes[0]!.toLowerCase().replace('-', ''), 'secret');
    expect(h1).toBe(h2);
  });
});
