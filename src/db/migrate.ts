import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPool } from './pool';

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'src/db/migrations');

function readEnvVarsFromFile(fileName: string): Record<string, string> {
  const filePath = path.resolve(process.cwd(), fileName);
  if (!fs.existsSync(filePath)) return {};

  const out: Record<string, string> = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

export function getMigrationConnectionString(): string {
  if (process.env.DATABASE_MIGRATION_URL) {
    return process.env.DATABASE_MIGRATION_URL;
  }

  // Samakan prioritas environment dengan Next.js: .env.local menimpa .env agar target DB konsisten
  const envLocal = readEnvVarsFromFile('.env.local');
  const envLocalDb =
    envLocal.DATABASE_MIGRATION_URL || envLocal.DATABASE_URL_UNPOOLED || envLocal.DATABASE_URL;
  if (envLocalDb) {
    return envLocalDb;
  }

  if (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL) {
    return process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!;
  }

  const envBase = readEnvVarsFromFile('.env');
  const url =
    envBase.DATABASE_MIGRATION_URL || envBase.DATABASE_URL_UNPOOLED || envBase.DATABASE_URL;
  if (!url) {
    throw new Error(
      'DATABASE_MIGRATION_URL atau DATABASE_URL harus diisi untuk menjalankan migrasi',
    );
  }
  return url;
}

export async function runMigrations(
  connectionString: string = getMigrationConnectionString(),
): Promise<string[]> {
  const pool = createPool(connectionString, { max: 1 });
  const applied: string[] = [];

  try {
    const client = await pool.connect();
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version TEXT PRIMARY KEY,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);

      const files = fs
        .readdirSync(MIGRATIONS_DIR)
        .filter((f) => f.endsWith('.sql'))
        .sort();

      for (const file of files) {
        const existing = await client.query<{ version: string }>(
          'SELECT version FROM schema_migrations WHERE version = $1',
          [file],
        );

        if (existing.rowCount && existing.rowCount > 0) {
          continue;
        }

        const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
          await client.query('COMMIT');
          applied.push(file);
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      }
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }

  return applied;
}

export async function resetDatabase(
  connectionString: string = getMigrationConnectionString(),
): Promise<void> {
  const pool = createPool(connectionString, { max: 1 });
  try {
    await pool.query(`
      DROP SCHEMA IF EXISTS public CASCADE;
      CREATE SCHEMA public;
      GRANT ALL ON SCHEMA public TO PUBLIC;
    `);
  } finally {
    await pool.end();
  }
}

async function main() {
  const command = process.argv[2];
  if (command === 'reset') {
    await resetDatabase();
    const applied = await runMigrations();
    console.log(`Database direset dan ${applied.length} migrasi diterapkan:`, applied);
    return;
  }

  const applied = await runMigrations();
  console.log(`Migrasi selesai (${applied.length} migrasi baru):`, applied);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('Gagal menjalankan migrasi:', err);
    process.exit(1);
  });
}
