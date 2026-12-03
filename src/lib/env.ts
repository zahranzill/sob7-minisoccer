import { z } from 'zod';

function emptyToUndefined(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function resolveDefaultAppUrl(source: Record<string, string | undefined>): string {
  const vercelHost =
    emptyToUndefined(source.VERCEL_PROJECT_PRODUCTION_URL) ?? emptyToUndefined(source.VERCEL_URL);
  if (typeof vercelHost === 'string') {
    return vercelHost.startsWith('http://') || vercelHost.startsWith('https://')
      ? vercelHost
      : `https://${vercelHost}`;
  }
  return 'http://localhost:3000';
}

export const envSchema = z.object({
  DATABASE_URL: z.preprocess(
    trimString,
    z.string().url('DATABASE_URL harus berupa URL PostgreSQL yang valid'),
  ),
  DATABASE_MIGRATION_URL: z.preprocess(
    emptyToUndefined,
    z.string().url('DATABASE_MIGRATION_URL harus berupa URL PostgreSQL yang valid').optional(),
  ),
  DATABASE_READONLY_URL: z.preprocess(
    emptyToUndefined,
    z.string().url('DATABASE_READONLY_URL harus berupa URL PostgreSQL yang valid').optional(),
  ),
  SESSION_SECRET: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .min(32, 'SESSION_SECRET minimal 32 karakter')
      .default('sob7-dev-session-secret-change-in-production-0001'),
  ),
  MIDTRANS_SERVER_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  MIDTRANS_CLIENT_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  MOCK_PAYMENT_WEBHOOK_SECRET: z.preprocess(
    emptyToUndefined,
    z.string().min(16).default('sob7-mock-webhook-secret-dev-only'),
  ),
  NEXT_PUBLIC_APP_URL: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .url('NEXT_PUBLIC_APP_URL harus berupa URL yang valid')
      .default('http://localhost:3000'),
  ),
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(['development', 'production', 'test']).default('development'),
  ),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(source: Record<string, string | undefined> = process.env): Env {
  const normalizedSource: Record<string, string | undefined> = {
    ...source,
    NEXT_PUBLIC_APP_URL:
      typeof emptyToUndefined(source.NEXT_PUBLIC_APP_URL) === 'string'
        ? source.NEXT_PUBLIC_APP_URL
        : resolveDefaultAppUrl(source),
  };

  const result = envSchema.safeParse(normalizedSource);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment variables: ${details}`);
  }
  if (
    result.data.NODE_ENV === 'production' &&
    result.data.SESSION_SECRET === 'sob7-dev-session-secret-change-in-production-0001'
  ) {
    throw new Error('SESSION_SECRET wajib diganti pada lingkungan production');
  }
  return result.data;
}

let cachedEnv: Env | undefined;

export function getEnv(): Env {
  if (!cachedEnv) {
    cachedEnv = validateEnv();
  }
  return cachedEnv;
}

export const env: Env = new Proxy({} as Env, {
  get(_target, prop: keyof Env) {
    return getEnv()[prop];
  },
});
