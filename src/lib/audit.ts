import type { Pool, PoolClient } from 'pg';
import { getAppPool } from '@/db/pool';

export type AuditExecutor = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;

export interface AuditLogInput {
  actorId: string | null;
  actorRole: string | null;
  action: string;
  entity: string;
  entityId: string;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const SENSITIVE_KEYS = new Set([
  'password',
  'newpassword',
  'currentpassword',
  'confirmnewpassword',
  'temporarypassword',
  'passwordhash',
  'password_hash',
  'token',
  'tokenhash',
  'token_hash',
  'sessiontoken',
  'secret',
  'signature',
  'signaturekey',
  'signature_key',
  'apikey',
  'api_key',
]);

/**
 * Menghapus properti sensitif secara rekursif agar kredensial tidak pernah tercatat ke audit_logs.
 */
export function sanitizeAuditPayload(
  value: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!value) {
    return null;
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      continue;
    }
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      sanitized[key] = sanitizeAuditPayload(item as Record<string, unknown>);
    } else {
      sanitized[key] = item;
    }
  }
  return sanitized;
}

/**
 * Fungsi tunggal penulisan audit_logs (append-only) untuk seluruh tindakan sensitif aplikasi.
 */
export async function writeAuditLog(
  input: AuditLogInput,
  executor: AuditExecutor = getAppPool(),
): Promise<string> {
  const beforeSafe = sanitizeAuditPayload(input.beforeData);
  const afterSafe = sanitizeAuditPayload(input.afterData);

  const result = await executor.query<{ id: string }>(
    `INSERT INTO audit_logs (
      actor_id,
      actor_role,
      action,
      entity,
      entity_id,
      before_data,
      after_data,
      ip_address,
      user_agent
    )
    VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)
    RETURNING id`,
    [
      input.actorId,
      input.actorRole,
      input.action,
      input.entity,
      input.entityId,
      beforeSafe ? JSON.stringify(beforeSafe) : null,
      afterSafe ? JSON.stringify(afterSafe) : null,
      input.ipAddress ?? null,
      input.userAgent ?? null,
    ],
  );

  return result.rows[0]!.id;
}
