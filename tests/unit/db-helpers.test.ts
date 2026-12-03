import { describe, it, expect, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import { BOOKING_CODE_ALPHABET, generateBookingCode, isValidBookingCode } from '@/lib/booking-code';
import { withDbContext } from '@/db/context';
import { resolvePoolConfig } from '@/db/pool';

describe('booking code generator', () => {
  it('generates 6-8 character codes without ambiguous characters O/0 or I/1', () => {
    for (let i = 0; i < 50; i += 1) {
      const code6 = generateBookingCode(6);
      const code8 = generateBookingCode(8);
      expect(code6).toHaveLength(6);
      expect(code8).toHaveLength(8);
      expect(isValidBookingCode(code6)).toBe(true);
      expect(isValidBookingCode(code8)).toBe(true);
      expect(code6).not.toMatch(/[01OI]/);
      expect(code8).not.toMatch(/[01OI]/);
    }
    expect(BOOKING_CODE_ALPHABET).not.toMatch(/[01OI]/);
    expect(isValidBookingCode('ABC01O')).toBe(false);
    expect(isValidBookingCode('ABCDE')).toBe(false);
  });
});

describe('withDbContext SET LOCAL transaction helper', () => {
  it('sets app.current_user_id and app.current_user_role locally and commits', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const release = vi.fn();
    const fakeClient = { query, release } as unknown as PoolClient;
    const fakePool = { connect: vi.fn().mockResolvedValue(fakeClient) } as unknown as Pool;

    const result = await withDbContext(
      { userId: '11111111-1111-1111-1111-111111111111', role: 'customer' },
      async (client) => {
        await client.query('SELECT 1');
        return 'ok';
      },
      fakePool,
    );

    expect(result).toBe('ok');
    expect(query).toHaveBeenNthCalledWith(1, 'BEGIN');
    expect(query).toHaveBeenNthCalledWith(
      2,
      "SELECT set_config('app.current_user_id', $1, true), set_config('app.current_user_role', $2, true)",
      ['11111111-1111-1111-1111-111111111111', 'customer'],
    );
    expect(query).toHaveBeenNthCalledWith(3, 'SELECT 1');
    expect(query).toHaveBeenNthCalledWith(4, 'COMMIT');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('rolls back and releases client on error', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const release = vi.fn();
    const fakeClient = { query, release } as unknown as PoolClient;
    const fakePool = { connect: vi.fn().mockResolvedValue(fakeClient) } as unknown as Pool;

    await expect(
      withDbContext(
        { userId: null, role: 'admin' },
        async () => {
          throw new Error('boom');
        },
        fakePool,
      ),
    ).rejects.toThrow('boom');

    expect(query).toHaveBeenCalledWith('ROLLBACK');
    expect(release).toHaveBeenCalledTimes(1);
  });
});

describe('resolvePoolConfig cloud/serverless SSL & timeout', () => {
  it('enables permissive cloud TLS for remote hosts with sslmode=require or without sslmode', () => {
    const neonCfg = resolvePoolConfig(
      'postgresql://user:pass@ep-cool-123.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
    );
    expect(neonCfg.connectionString).toBe(
      'postgresql://user:pass@ep-cool-123.ap-southeast-1.aws.neon.tech/neondb',
    );
    expect(neonCfg.ssl).toEqual({ rejectUnauthorized: false });
    expect(neonCfg.connectionTimeoutMillis).toBe(15_000);

    const supabaseCfg = resolvePoolConfig(
      'postgresql://postgres.abc:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
    );
    expect(supabaseCfg.connectionString).toBe(
      'postgresql://postgres.abc:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
    );
    expect(supabaseCfg.ssl).toEqual({ rejectUnauthorized: false });
  });

  it('keeps local Postgres without forced SSL and respects verify-full / disable overrides', () => {
    const localCfg = resolvePoolConfig('postgresql://app_rw:pass@localhost:5432/sob7_mini_soccer');
    expect(localCfg.ssl).toBeUndefined();

    const strictCfg = resolvePoolConfig(
      'postgresql://user:pass@db.example.com:5432/db?sslmode=verify-full',
    );
    expect(strictCfg.connectionString).toContain('sslmode=verify-full');
    expect(strictCfg.ssl).toBeUndefined();

    const disabledCfg = resolvePoolConfig(
      'postgresql://user:pass@db.example.com:5432/db?sslmode=disable',
    );
    expect(disabledCfg.ssl).toBe(false);
  });

  it('caps pool max to 5 and shortens idleTimeoutMillis on Vercel serverless runtime', () => {
    vi.stubEnv('VERCEL', '1');
    const cfg = resolvePoolConfig(
      'postgresql://user:pass@ep-cool.neon.tech/neondb?sslmode=require',
    );
    expect(cfg.max).toBe(5);
    expect(cfg.idleTimeoutMillis).toBe(10_000);
    vi.unstubAllEnvs();
  });
});
