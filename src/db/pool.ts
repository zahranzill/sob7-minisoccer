import { Pool, type PoolConfig } from 'pg';
import { env } from '@/lib/env';

let appPool: Pool | undefined;
let readonlyPool: Pool | undefined;

export function createPool(connectionString: string, overrides?: Partial<PoolConfig>): Pool {
  return new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ...overrides,
  });
}

export function getAppPool(): Pool {
  if (!appPool) {
    appPool = createPool(env.DATABASE_URL);
  }
  return appPool;
}

export function getReadonlyPool(): Pool {
  if (!readonlyPool) {
    const connStr = env.DATABASE_READONLY_URL || env.DATABASE_URL;
    readonlyPool = createPool(connStr);
  }
  return readonlyPool;
}

export async function closeAppPool(): Promise<void> {
  if (appPool) {
    await appPool.end();
    appPool = undefined;
  }
}

export async function closeReadonlyPool(): Promise<void> {
  if (readonlyPool) {
    await readonlyPool.end();
    readonlyPool = undefined;
  }
}
