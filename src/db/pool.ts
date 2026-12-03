import { Pool, type PoolConfig } from 'pg';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

let appPool: Pool | undefined;
let readonlyPool: Pool | undefined;

const LOCAL_DB_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function isLocalDbHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized || LOCAL_DB_HOSTS.has(normalized) || normalized.endsWith('.local')) {
    return true;
  }
  // Hostname satu label (mis. service container `postgres` atau `db` pada Docker Compose)
  return !normalized.includes('.');
}

function isServerlessRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

/**
 * Menormalkan opsi Pool PostgreSQL agar kompatibel dengan database lokal maupun
 * cloud managed PostgreSQL di Vercel (Neon, Supabase, Render, Railway, Aiven).
 *
 * Catatan: `pg-connection-string` menimpa properti `ssl` bila parameter `sslmode`
 * masih ada di URL dan pada pg v8.x memperlakukan `sslmode=require` secara default
 * sebagai `verify-full`, yang gagal pada sertifikat pooler cloud.
 */
export function resolvePoolConfig(
  connectionString: string,
  overrides?: Partial<PoolConfig>,
): PoolConfig {
  const serverless = isServerlessRuntime();
  let normalizedConnectionString = connectionString.trim();
  let resolvedSsl: PoolConfig['ssl'];

  try {
    const url = new URL(normalizedConnectionString);
    const sslMode = url.searchParams.get('sslmode')?.trim().toLowerCase();
    const sslFlag = url.searchParams.get('ssl')?.trim().toLowerCase();
    const hasRootCert = url.searchParams.has('sslrootcert');
    const localHost = isLocalDbHost(url.hostname);

    if (overrides?.ssl !== undefined) {
      url.searchParams.delete('sslmode');
      url.searchParams.delete('ssl');
      url.searchParams.delete('uselibpqcompat');
      normalizedConnectionString = url.toString();
      resolvedSsl = overrides.ssl;
    } else if (sslMode === 'disable' || sslFlag === '0' || sslFlag === 'false') {
      url.searchParams.delete('sslmode');
      url.searchParams.delete('ssl');
      url.searchParams.delete('uselibpqcompat');
      normalizedConnectionString = url.toString();
      resolvedSsl = false;
    } else if (sslMode === 'verify-full' || hasRootCert) {
      normalizedConnectionString = url.toString();
    } else if (!localHost || sslMode || sslFlag === 'true' || sslFlag === '1') {
      url.searchParams.delete('sslmode');
      url.searchParams.delete('ssl');
      url.searchParams.delete('uselibpqcompat');
      normalizedConnectionString = url.toString();
      resolvedSsl = { rejectUnauthorized: false };
    }
  } catch {
    // Biarkan string koneksi non-URL ditangani langsung oleh pg
  }

  return {
    connectionString: normalizedConnectionString,
    max: serverless ? 5 : 10,
    idleTimeoutMillis: serverless ? 10_000 : 30_000,
    connectionTimeoutMillis: 15_000,
    ...(resolvedSsl !== undefined ? { ssl: resolvedSsl } : {}),
    ...overrides,
  };
}

export function createPool(connectionString: string, overrides?: Partial<PoolConfig>): Pool {
  const pool = new Pool(resolvePoolConfig(connectionString, overrides));
  pool.on('error', (err) => {
    logger.error({ err }, 'Unexpected idle PostgreSQL client error');
  });
  return pool;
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
