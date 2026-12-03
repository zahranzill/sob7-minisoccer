import { describe, it, expect, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import { BOOKING_CODE_ALPHABET, generateBookingCode, isValidBookingCode } from '@/lib/booking-code';
import { withDbContext } from '@/db/context';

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
