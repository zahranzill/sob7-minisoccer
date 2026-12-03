import type { Pool, PoolClient } from 'pg';
import { getAppPool, getReadonlyPool } from './pool';
import type { DbContext } from './types';

/**
 * Menjalankan operasi database dalam satu transaksi dengan konteks pengguna
 * per-transaksi menggunakan `set_config(..., true)` (ekuivalen `SET LOCAL`).
 *
 * Karena connection pool dipakai bersama oleh banyak request, konteks `app.current_user_id`
 * dan `app.current_user_role` otomatis di-reset ketika transaksi COMMIT atau ROLLBACK.
 */
export async function withDbContext<T>(
  ctx: DbContext,
  fn: (client: PoolClient) => Promise<T>,
  pool: Pool = getAppPool(),
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('app.current_user_id', $1, true), set_config('app.current_user_role', $2, true)",
      [ctx.userId ?? '', ctx.role],
    );
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Menjalankan query pelaporan/audit secara strictly READ ONLY menggunakan `getReadonlyPool()`
 * (role `readonly_report` bila dikonfigurasi, atau transaksi `BEGIN READ ONLY` + `SET LOCAL`).
 */
export async function withReadonlyQuery<T>(
  ctx: DbContext,
  fn: (client: PoolClient) => Promise<T>,
  pool: Pool = getReadonlyPool(),
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN READ ONLY');
    await client.query(
      "SELECT set_config('app.current_user_id', $1, true), set_config('app.current_user_role', $2, true)",
      [ctx.userId ?? '', ctx.role],
    );
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
