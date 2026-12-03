import { createHmac, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import type { Pool, PoolClient } from 'pg';
import { env } from '@/lib/env';
import { getAppPool } from '@/db/pool';
import type { UserRole, UserStatus } from '@/db/types';

export const SESSION_COOKIE_NAME = 'sob7_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const REMEMBER_ME_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type SessionExecutor = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;

export interface AuthUser {
  id: string;
  phone: string;
  name: string;
  address: string | null;
  role: UserRole;
  mustChangePassword: boolean;
  status: UserStatus;
}

export function hashSessionToken(rawToken: string): string {
  return createHmac('sha256', env.SESSION_SECRET).update(rawToken).digest('hex');
}

export async function createSession(
  userId: string,
  meta: { ipAddress?: string | null; userAgent?: string | null; ttlMs?: number },
  executor: SessionExecutor = getAppPool(),
): Promise<{ rawToken: string; tokenHash: string; expiresAt: Date }> {
  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + (meta.ttlMs ?? SESSION_TTL_MS));

  await executor.query(
    `INSERT INTO auth_sessions (user_id, token_hash, ip_address, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, tokenHash, meta.ipAddress ?? null, meta.userAgent ?? null, expiresAt],
  );

  return { rawToken, tokenHash, expiresAt };
}

export async function findSessionUserByToken(
  rawToken: string,
  executor: SessionExecutor = getAppPool(),
): Promise<AuthUser | null> {
  if (!rawToken || rawToken.length < 32) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const result = await executor.query<{
    id: string;
    phone: string;
    name: string;
    address: string | null;
    role: UserRole;
    must_change_password: boolean;
    status: UserStatus;
  }>(
    `SELECT
       u.id,
       u.phone,
       u.name,
       u.address,
       u.role,
       u.must_change_password,
       u.status
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > now()
       AND u.deleted_at IS NULL
       AND u.status = 'ACTIVE'
     LIMIT 1`,
    [tokenHash],
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    phone: row.phone,
    name: row.name,
    address: row.address,
    role: row.role,
    mustChangePassword: row.must_change_password,
    status: row.status,
  };
}

export async function revokeSessionByToken(
  rawToken: string,
  executor: SessionExecutor = getAppPool(),
): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  await executor.query(
    `UPDATE auth_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL`,
    [tokenHash],
  );
}

export async function revokeAllUserSessions(
  userId: string,
  executor: SessionExecutor = getAppPool(),
): Promise<void> {
  await executor.query(
    `UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId],
  );
}

export async function setSessionCookie(rawToken: string, expiresAt: Date): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: env.NODE_ENV === 'production',
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
}

export async function readSessionCookie(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE_NAME)?.value ?? null;
}
