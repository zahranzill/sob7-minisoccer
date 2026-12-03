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
});
