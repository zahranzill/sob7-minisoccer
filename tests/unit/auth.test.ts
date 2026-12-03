import { describe, it, expect, vi } from 'vitest';
import { normalizeIndonesianPhone, tryNormalizeIndonesianPhone } from '@/lib/phone';
import { sanitizeRedirectPath } from '@/lib/redirect';
import { sanitizeAuditPayload, writeAuditLog, type AuditExecutor } from '@/lib/audit';
import {
  generateTemporaryPassword,
  hashPassword,
  validatePasswordPolicy,
  verifyPassword,
} from '@/modules/auth/password';
import { MemoryLoginRateLimiter } from '@/modules/auth/rate-limit';

describe('Indonesian phone normalization (+62 E.164)', () => {
  it('normalizes 08..., 628..., and +628... formats into +628...', () => {
    expect(normalizeIndonesianPhone('081234567890')).toBe('+6281234567890');
    expect(normalizeIndonesianPhone('085222233444')).toBe('+6285222233444');
    expect(normalizeIndonesianPhone('62812-3456-7890')).toBe('+6281234567890');
    expect(normalizeIndonesianPhone('+62 812 3456 7890')).toBe('+6281234567890');
  });

  it('rejects invalid phone formats', () => {
    expect(tryNormalizeIndonesianPhone('0211234567')).toBeNull();
    expect(tryNormalizeIndonesianPhone('+14155551234')).toBeNull();
    expect(tryNormalizeIndonesianPhone('08123')).toBeNull();
    expect(() => normalizeIndonesianPhone('abc')).toThrow();
  });
});

describe('Argon2id hashing and password policy', () => {
  it('hashes and verifies passwords with Argon2id', async () => {
    const hash = await hashPassword('LapanganSob7!');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'LapanganSob7!')).toBe(true);
    expect(await verifyPassword(hash, 'SalahPassword1')).toBe(false);
  });

  it('enforces minimum length, complexity, non-commonality, and phone mismatch', () => {
    expect(validatePasswordPolicy('Abc123').valid).toBe(false);
    expect(validatePasswordPolicy('abcdefgh').valid).toBe(false);
    expect(validatePasswordPolicy('12345678').valid).toBe(false);
    expect(validatePasswordPolicy('password123').valid).toBe(false);
    expect(validatePasswordPolicy('081234567890', '081234567890').valid).toBe(false);
    expect(validatePasswordPolicy('+6281234567890', '081234567890').valid).toBe(false);
    expect(validatePasswordPolicy('Sob7Kuat2026').valid).toBe(true);
  });

  it('generates temporary passwords that pass password policy', () => {
    for (let i = 0; i < 10; i += 1) {
      const temp = generateTemporaryPassword(12);
      expect(temp).toHaveLength(12);
      expect(validatePasswordPolicy(temp).valid).toBe(true);
    }
  });
});

describe('Login rate limiter (per phone & per IP)', () => {
  it('blocks after 5 failures per phone and resets after clearPhoneFailures', async () => {
    const limiter = new MemoryLoginRateLimiter();
    const phone = '+6281234567890';
    const ip = '203.0.113.10';

    for (let i = 0; i < 5; i += 1) {
      expect((await limiter.checkLimit(phone, ip)).allowed).toBe(true);
      await limiter.recordFailure(phone, ip);
    }

    expect(await limiter.checkLimit(phone, ip)).toEqual({ allowed: false, reason: 'phone' });
    expect((await limiter.checkLimit('+6281299998888', ip)).allowed).toBe(true);

    await limiter.clearPhoneFailures(phone);
    expect((await limiter.checkLimit(phone, ip)).allowed).toBe(true);
  });

  it('blocks after 15 failures per IP across different phones', async () => {
    const limiter = new MemoryLoginRateLimiter();
    const ip = '203.0.113.20';

    for (let i = 0; i < 15; i += 1) {
      const phone = `+62812000000${String(i).padStart(2, '0')}`;
      await limiter.recordFailure(phone, ip);
    }

    expect(await limiter.checkLimit('+6281299997777', ip)).toEqual({
      allowed: false,
      reason: 'ip',
    });
  });
});

describe('Redirect path sanitization and audit log helper', () => {
  it('blocks open redirects, defaults to beranda, and allows internal relative paths', () => {
    expect(sanitizeRedirectPath('', '/')).toBe('/');
    expect(sanitizeRedirectPath(undefined, '/')).toBe('/');
    expect(sanitizeRedirectPath('/jadwal?tanggal=2026-12-01')).toBe('/jadwal?tanggal=2026-12-01');
    expect(sanitizeRedirectPath('https://evil.example')).toBe('/');
    expect(sanitizeRedirectPath('//evil.example')).toBe('/');
    expect(sanitizeRedirectPath('/masuk')).toBe('/');
    expect(sanitizeRedirectPath('/daftar')).toBe('/');
  });

  it('strips sensitive password/token keys before writing audit_logs', async () => {
    expect(
      sanitizeAuditPayload({
        reason: 'Lupa password',
        temporaryPassword: 'secret',
        nested: { passwordHash: 'hash', safe: true },
      }),
    ).toEqual({
      reason: 'Lupa password',
      nested: { safe: true },
    });

    const query = vi.fn().mockResolvedValue({ rows: [{ id: 'audit-1' }] });
    const fakeExecutor = { query } as unknown as AuditExecutor;

    const id = await writeAuditLog(
      {
        actorId: 'admin-1',
        actorRole: 'admin',
        action: 'ADMIN_RESET_CUSTOMER_PASSWORD',
        entity: 'users',
        entityId: 'cust-1',
        afterData: {
          reason: 'Pelanggan lupa password',
          temporaryPassword: 'MUST_NOT_BE_LOGGED',
        },
      },
      fakeExecutor,
    );

    expect(id).toBe('audit-1');
    const params = query.mock.calls[0]?.[1] as unknown[];
    expect(String(params[6])).not.toContain('MUST_NOT_BE_LOGGED');
    expect(String(params[6])).toContain('Pelanggan lupa password');
  });
});
