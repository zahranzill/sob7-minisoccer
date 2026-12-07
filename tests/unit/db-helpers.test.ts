import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it, expect, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import { BOOKING_CODE_ALPHABET, generateBookingCode, isValidBookingCode } from '@/lib/booking-code';
import { withDbContext } from '@/db/context';
import { getMigrationConnectionString } from '@/db/migrate';
import { resolvePoolConfig } from '@/db/pool';
import { getVenueSettings } from '@/modules/venue/service';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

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

describe('getMigrationConnectionString & getVenueSettings resilience', () => {
  it('prefers .env.local DB URL over .env DATABASE_MIGRATION_URL to stay aligned with Next.js', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sob7-env-'));
    try {
      fs.writeFileSync(
        path.join(tmpDir, '.env'),
        'DATABASE_MIGRATION_URL=postgresql://local:pass@localhost:5432/sob7_mini_soccer\nDATABASE_URL=postgresql://app:pass@localhost:5432/sob7_mini_soccer\n',
      );
      fs.writeFileSync(
        path.join(tmpDir, '.env.local'),
        'DATABASE_URL=postgresql://cloud:pass@ep-pooler.neon.tech/neondb\nDATABASE_URL_UNPOOLED=postgresql://cloud:pass@ep-direct.neon.tech/neondb\n',
      );
      vi.stubEnv('DATABASE_MIGRATION_URL', '');
      vi.stubEnv('DATABASE_URL', '');
      vi.stubEnv('DATABASE_URL_UNPOOLED', '');
      vi.spyOn(process, 'cwd').mockReturnValue(tmpDir);

      expect(getMigrationConnectionString()).toBe(
        'postgresql://cloud:pass@ep-direct.neon.tech/neondb',
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('falls back cleanly in getVenueSettings if dp_night_min_amount column is not yet migrated', async () => {
    const legacyRow = {
      id: 1,
      name: 'SOB.7 Mini Soccer',
      address: 'Jl. Contoh',
      description: null,
      lat: null,
      lng: null,
      map_url: null,
      photos: [],
      facilities: [],
      whatsapp_number: '6285284661686',
      timezone: 'Asia/Jakarta',
      dp_mode: 'FIXED',
      dp_min_percent: 30,
      dp_min_amount: 150_000,
      settlement_deadline_hours: 24,
      hold_minutes: 5,
      min_booking_hours: 1,
      max_booking_hours: 3,
      max_advance_days: 30,
      policy_version: 'v1',
      is_active: true,
      updated_at: new Date('2026-12-06T00:00:00Z'),
    };

    const query = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes('dp_night_min_amount')) {
        const err = new Error('column "dp_night_min_amount" does not exist') as Error & {
          code?: string;
        };
        err.code = '42703';
        throw err;
      }
      return { rows: [legacyRow] };
    });

    const settings = await getVenueSettings({ query } as unknown as Pool);
    expect(query).toHaveBeenCalledTimes(2);
    expect(settings.dpMinAmount).toBe(150_000);
    expect(settings.dpNightMinAmount).toBe(150_000);
  });
});
