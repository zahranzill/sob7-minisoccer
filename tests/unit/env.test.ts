import { describe, it, expect } from 'vitest';
import { validateEnv } from '@/lib/env';

describe('env validation', () => {
  it('validates valid environment variables and applies defaults', () => {
    const parsed = validateEnv({
      DATABASE_URL: 'postgresql://sob7:sob7secret@localhost:5432/sob7_mini_soccer',
    });

    expect(parsed.DATABASE_URL).toBe(
      'postgresql://sob7:sob7secret@localhost:5432/sob7_mini_soccer',
    );
    expect(parsed.NEXT_PUBLIC_APP_URL).toBe('http://localhost:3000');
    expect(parsed.NODE_ENV).toBe('development');
  });

  it('throws when DATABASE_URL is missing or invalid', () => {
    expect(() => validateEnv({})).toThrow('Invalid environment variables');
    expect(() => validateEnv({ DATABASE_URL: 'not-a-url' })).toThrow(
      'Invalid environment variables',
    );
  });

  it('ignores blank optional env strings, uses VERCEL_URL fallback, and enforces production SESSION_SECRET', () => {
    const vercelEnv = validateEnv({
      DATABASE_URL: 'postgresql://user:pass@ep-test.neon.tech/neondb?sslmode=require',
      DATABASE_READONLY_URL: '   ',
      DATABASE_MIGRATION_URL: '',
      NEXT_PUBLIC_APP_URL: '',
      VERCEL_URL: 'sob7-preview.vercel.app',
      NODE_ENV: 'production',
      SESSION_SECRET: 'prod-secret-minimum-32-characters-long-1234',
    });

    expect(vercelEnv.DATABASE_READONLY_URL).toBeUndefined();
    expect(vercelEnv.DATABASE_MIGRATION_URL).toBeUndefined();
    expect(vercelEnv.NEXT_PUBLIC_APP_URL).toBe('https://sob7-preview.vercel.app');

    expect(() =>
      validateEnv({
        DATABASE_URL: 'postgresql://user:pass@ep-test.neon.tech/neondb?sslmode=require',
        NODE_ENV: 'production',
      }),
    ).toThrow('SESSION_SECRET wajib diganti pada lingkungan production');
  });
});
