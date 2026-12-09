import type { Pool } from 'pg';
import { getAppPool } from '@/db/pool';
import { withDbContext } from '@/db/context';
import type { UserRole, UserStatus } from '@/db/types';
import { writeAuditLog } from '@/lib/audit';
import { tryNormalizeIndonesianPhone } from '@/lib/phone';
import { logger } from '@/lib/logger';
import {
  generateTemporaryPassword,
  hashPassword,
  validatePasswordPolicy,
  verifyDummyPassword,
  verifyPassword,
} from './password';
import { DbLoginRateLimiter, type LoginRateLimiter } from './rate-limit';
import {
  adminDeleteCustomerSchema,
  adminResetPasswordSchema,
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from './schemas';
import {
  createSession,
  REMEMBER_ME_SESSION_TTL_MS,
  revokeAllUserSessions,
  SESSION_TTL_MS,
  type AuthUser,
} from './session';

export interface ServiceFailure {
  ok: false;
  status: number;
  error: string;
  fieldErrors?: Record<string, string[]>;
}

export interface AuthSuccess {
  ok: true;
  user: AuthUser;
  session: {
    rawToken: string;
    expiresAt: Date;
  };
}

export interface ServiceDeps {
  pool?: Pool;
  rateLimiter?: LoginRateLimiter;
}

export interface CustomerSummary {
  id: string;
  name: string;
  phone: string;
  address: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  createdAt: string;
}

export async function registerCustomer(
  input: unknown,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  deps: ServiceDeps = {},
): Promise<AuthSuccess | ServiceFailure> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'Periksa kembali data pendaftaran Anda.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const normalizedPhone = tryNormalizeIndonesianPhone(parsed.data.phone);
  if (!normalizedPhone) {
    return {
      ok: false,
      status: 400,
      error: 'Format nomor HP tidak valid.',
      fieldErrors: { phone: ['Format nomor HP tidak valid'] },
    };
  }

  const policy = validatePasswordPolicy(parsed.data.password, normalizedPhone);
  if (!policy.valid) {
    return {
      ok: false,
      status: 400,
      error: policy.error ?? 'Password tidak memenuhi syarat.',
      fieldErrors: { password: [policy.error ?? 'Password tidak memenuhi syarat'] },
    };
  }

  const pool = deps.pool ?? getAppPool();
  const passwordHash = await hashPassword(parsed.data.password);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query<{
      id: string;
      role: UserRole;
      deleted_at: Date | null;
    }>(
      `SELECT id, role, deleted_at
       FROM users
       WHERE phone = $1
       FOR UPDATE`,
      [normalizedPhone],
    );
    const existingRow = existingRes.rows[0];

    let row: {
      id: string;
      phone: string;
      name: string;
      address: string | null;
      role: UserRole;
      must_change_password: boolean;
      status: UserStatus;
    };

    if (existingRow) {
      if (existingRow.deleted_at === null || existingRow.role !== 'customer') {
        await client.query('ROLLBACK');
        logger.info({ phone: normalizedPhone }, 'Registration rejected: duplicate phone');
        return {
          ok: false,
          status: 409,
          error:
            'Pendaftaran tidak dapat diproses. Periksa kembali data Anda atau silakan masuk jika sudah memiliki akun.',
        };
      }

      const reactivateRes = await client.query<{
        id: string;
        phone: string;
        name: string;
        address: string | null;
        role: UserRole;
        must_change_password: boolean;
        status: UserStatus;
      }>(
        `UPDATE users
         SET password_hash = $1,
             name = $2,
             address = $3,
             must_change_password = false,
             status = 'ACTIVE',
             deleted_at = NULL
         WHERE id = $4 AND role = 'customer' AND deleted_at IS NOT NULL
         RETURNING id, phone, name, address, role, must_change_password, status`,
        [passwordHash, parsed.data.name.trim(), parsed.data.address, existingRow.id],
      );
      row = reactivateRes.rows[0]!;
    } else {
      const insertRes = await client.query<{
        id: string;
        phone: string;
        name: string;
        address: string | null;
        role: UserRole;
        must_change_password: boolean;
        status: UserStatus;
      }>(
        `INSERT INTO users (phone, password_hash, name, address, role, must_change_password, status)
         VALUES ($1, $2, $3, $4, 'customer', false, 'ACTIVE')
         RETURNING id, phone, name, address, role, must_change_password, status`,
        [normalizedPhone, passwordHash, parsed.data.name.trim(), parsed.data.address],
      );
      row = insertRes.rows[0]!;
    }
    const user: AuthUser = {
      id: row.id,
      phone: row.phone,
      name: row.name,
      address: row.address,
      role: row.role,
      mustChangePassword: row.must_change_password,
      status: row.status,
    };

    const session = await createSession(user.id, meta, client);

    await writeAuditLog(
      {
        actorId: user.id,
        actorRole: user.role,
        action: 'USER_REGISTERED',
        entity: 'users',
        entityId: user.id,
        afterData: {
          phone: user.phone,
          role: user.role,
          policyAccepted: true,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      client,
    );

    await client.query('COMMIT');
    return {
      ok: true,
      user,
      session: { rawToken: session.rawToken, expiresAt: session.expiresAt },
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    const pgCode = (error as { code?: string }).code;
    if (pgCode === '23505') {
      logger.info({ phone: normalizedPhone }, 'Registration rejected: duplicate phone');
      return {
        ok: false,
        status: 409,
        error:
          'Pendaftaran tidak dapat diproses. Periksa kembali data Anda atau silakan masuk jika sudah memiliki akun.',
      };
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function authenticateUser(
  input: unknown,
  meta: { ipAddress: string; userAgent?: string | null },
  deps: ServiceDeps = {},
): Promise<AuthSuccess | ServiceFailure> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'Nomor HP dan password wajib diisi.',
    };
  }

  const pool = deps.pool ?? getAppPool();
  const rateLimiter = deps.rateLimiter ?? new DbLoginRateLimiter(pool);
  const normalizedPhone =
    tryNormalizeIndonesianPhone(parsed.data.phone) ?? `invalid:${parsed.data.phone.trim()}`;

  const limitCheck = await rateLimiter.checkLimit(normalizedPhone, meta.ipAddress);
  if (!limitCheck.allowed) {
    logger.warn({ reason: limitCheck.reason, ip: meta.ipAddress }, 'Login rate limit triggered');
    return {
      ok: false,
      status: 429,
      error: 'Terlalu banyak percobaan masuk. Silakan coba lagi dalam beberapa menit.',
    };
  }

  const userRes = await pool.query<{
    id: string;
    phone: string;
    password_hash: string;
    name: string;
    address: string | null;
    role: UserRole;
    must_change_password: boolean;
    status: UserStatus;
    deleted_at: Date | null;
  }>(
    `SELECT id, phone, password_hash, name, address, role, must_change_password, status, deleted_at
     FROM users
     WHERE phone = $1
     LIMIT 1`,
    [normalizedPhone],
  );

  const row = userRes.rows[0];
  if (!row || row.deleted_at !== null || row.status !== 'ACTIVE') {
    await verifyDummyPassword(parsed.data.password);
    await rateLimiter.recordFailure(normalizedPhone, meta.ipAddress);
    return {
      ok: false,
      status: 401,
      error: 'Nomor HP atau password salah.',
    };
  }

  const passwordValid = await verifyPassword(row.password_hash, parsed.data.password);
  if (!passwordValid) {
    await rateLimiter.recordFailure(normalizedPhone, meta.ipAddress);
    await writeAuditLog(
      {
        actorId: row.id,
        actorRole: row.role,
        action: 'USER_LOGIN_FAILED',
        entity: 'users',
        entityId: row.id,
        afterData: { reason: 'invalid_credentials' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      pool,
    );
    return {
      ok: false,
      status: 401,
      error: 'Nomor HP atau password salah.',
    };
  }

  await rateLimiter.clearPhoneFailures(normalizedPhone);

  const user: AuthUser = {
    id: row.id,
    phone: row.phone,
    name: row.name,
    address: row.address,
    role: row.role,
    mustChangePassword: row.must_change_password,
    status: row.status,
  };

  const sessionTtlMs = parsed.data.rememberMe ? REMEMBER_ME_SESSION_TTL_MS : SESSION_TTL_MS;

  const session = await withDbContext(
    { userId: user.id, role: user.role },
    async (client) => {
      const created = await createSession(user.id, { ...meta, ttlMs: sessionTtlMs }, client);
      await writeAuditLog(
        {
          actorId: user.id,
          actorRole: user.role,
          action: 'USER_LOGIN_SUCCESS',
          entity: 'users',
          entityId: user.id,
          afterData: {
            mustChangePassword: user.mustChangePassword,
            rememberMe: parsed.data.rememberMe,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );
      return created;
    },
    pool,
  );

  return {
    ok: true,
    user,
    session: { rawToken: session.rawToken, expiresAt: session.expiresAt },
  };
}

export async function changeOwnPassword(
  actor: AuthUser,
  input: unknown,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  deps: ServiceDeps = {},
): Promise<{ ok: true; session: { rawToken: string; expiresAt: Date } } | ServiceFailure> {
  if (actor.role === 'admin') {
    return {
      ok: false,
      status: 403,
      error: 'Pengaturan akun dan password admin dikelola sepenuhnya oleh Pemilik (Owner).',
    };
  }

  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'Periksa kembali input password Anda.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const policy = validatePasswordPolicy(parsed.data.newPassword, actor.phone);
  if (!policy.valid) {
    return {
      ok: false,
      status: 400,
      error: policy.error ?? 'Password baru tidak memenuhi syarat.',
      fieldErrors: { newPassword: [policy.error ?? 'Password baru tidak memenuhi syarat'] },
    };
  }

  if (parsed.data.currentPassword === parsed.data.newPassword) {
    return {
      ok: false,
      status: 400,
      error: 'Password baru tidak boleh sama dengan password saat ini.',
      fieldErrors: { newPassword: ['Password baru harus berbeda dari password saat ini'] },
    };
  }

  const pool = deps.pool ?? getAppPool();
  const userRes = await pool.query<{ password_hash: string; must_change_password: boolean }>(
    `SELECT password_hash, must_change_password FROM users WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
    [actor.id],
  );
  const currentRow = userRes.rows[0];
  if (!currentRow) {
    return { ok: false, status: 404, error: 'Akun tidak ditemukan.' };
  }

  const validCurrent = await verifyPassword(currentRow.password_hash, parsed.data.currentPassword);
  if (!validCurrent) {
    return {
      ok: false,
      status: 400,
      error: 'Password saat ini salah.',
      fieldErrors: { currentPassword: ['Password saat ini salah'] },
    };
  }

  const newHash = await hashPassword(parsed.data.newPassword);

  const newSession = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query(
        `UPDATE users SET password_hash = $1, must_change_password = false WHERE id = $2`,
        [newHash, actor.id],
      );
      await revokeAllUserSessions(actor.id, client);
      const created = await createSession(actor.id, meta, client);
      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'USER_PASSWORD_CHANGED',
          entity: 'users',
          entityId: actor.id,
          beforeData: { mustChangePassword: currentRow.must_change_password },
          afterData: { mustChangePassword: false },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );
      return created;
    },
    pool,
  );

  return {
    ok: true,
    session: { rawToken: newSession.rawToken, expiresAt: newSession.expiresAt },
  };
}

export async function adminResetCustomerPassword(
  actor: AuthUser,
  input: unknown,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  deps: ServiceDeps = {},
): Promise<
  | {
      ok: true;
      temporaryPassword: string;
      customer: { id: string; name: string; phone: string };
    }
  | ServiceFailure
> {
  if (actor.role !== 'admin' && actor.role !== 'owner') {
    return { ok: false, status: 403, error: 'Akses ditolak.' };
  }

  const parsed = adminResetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'ID pelanggan dan alasan reset wajib diisi dengan benar.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const pool = deps.pool ?? getAppPool();
  const targetRes = await pool.query<{
    id: string;
    name: string;
    phone: string;
    role: UserRole;
    must_change_password: boolean;
  }>(
    `SELECT id, name, phone, role, must_change_password
     FROM users
     WHERE id = $1 AND deleted_at IS NULL
     LIMIT 1`,
    [parsed.data.customerId],
  );

  const target = targetRes.rows[0];
  if (!target) {
    return { ok: false, status: 404, error: 'Pelanggan tidak ditemukan.' };
  }

  if (target.role !== 'customer') {
    return {
      ok: false,
      status: 403,
      error: 'Fitur ini hanya dapat digunakan untuk mereset password akun pelanggan.',
    };
  }

  const temporaryPassword = generateTemporaryPassword(12);
  const temporaryHash = await hashPassword(temporaryPassword);

  await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query(
        `UPDATE users SET password_hash = $1, must_change_password = true WHERE id = $2`,
        [temporaryHash, target.id],
      );
      await revokeAllUserSessions(target.id, client);
      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'ADMIN_RESET_CUSTOMER_PASSWORD',
          entity: 'users',
          entityId: target.id,
          beforeData: { mustChangePassword: target.must_change_password },
          afterData: {
            mustChangePassword: true,
            reason: parsed.data.reason,
            customerPhone: target.phone,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );
    },
    pool,
  );

  return {
    ok: true,
    temporaryPassword,
    customer: { id: target.id, name: target.name, phone: target.phone },
  };
}

export async function adminDeleteCustomerAccount(
  actor: AuthUser,
  input: unknown,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  deps: ServiceDeps = {},
): Promise<
  | { ok: true; deletedCustomer: { id: string; name: string; phone: string } }
  | ServiceFailure
> {
  if (actor.role !== 'admin' && actor.role !== 'owner') {
    return {
      ok: false,
      status: 403,
      error: 'Anda tidak memiliki izin untuk menghapus akun pelanggan.',
    };
  }

  const parsed = adminDeleteCustomerSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? 'ID pelanggan tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const pool = deps.pool ?? getAppPool();
  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const targetRes = await client.query<{
        id: string;
        name: string;
        phone: string;
        role: UserRole;
        status: UserStatus;
      }>(
        `SELECT id, name, phone, role, status
         FROM users
         WHERE id = $1 AND deleted_at IS NULL
         FOR UPDATE`,
        [parsed.data.customerId],
      );

      const target = targetRes.rows[0];
      if (!target) {
        return { ok: false as const, status: 404, error: 'Akun pelanggan tidak ditemukan.' };
      }

      if (target.role !== 'customer') {
        return {
          ok: false as const,
          status: 403,
          error: 'Hanya akun pelanggan yang dapat dihapus melalui menu ini.',
        };
      }

      const activeBookingRes = await client.query<{ code: string; status: string }>(
        `SELECT code, status
         FROM bookings
         WHERE user_id = $1
           AND (
             status = 'PENDING_PAYMENT'
             OR (status IN ('CONFIRMED', 'CHECKED_IN') AND upper(time_range) > now())
           )
         ORDER BY created_at DESC
         LIMIT 1`,
        [target.id],
      );
      const activeBooking = activeBookingRes.rows[0];
      if (activeBooking) {
        return {
          ok: false as const,
          status: 409,
          error: `Akun "${target.name}" masih memiliki pemesanan aktif (${activeBooking.code}). Batalkan atau selesaikan pemesanan tersebut sebelum menghapus akun.`,
        };
      }

      const countRes = await client.query<{ cnt: string | number }>(
        `SELECT count(*)::int AS cnt FROM bookings WHERE user_id = $1`,
        [target.id],
      );
      const historicalBookingCount = Number(countRes.rows[0]?.cnt ?? 0);

      if (historicalBookingCount > 0) {
        await client.query(`UPDATE bookings SET user_id = NULL WHERE user_id = $1`, [target.id]);
      }

      await revokeAllUserSessions(target.id, client);
      await client.query(`DELETE FROM auth_sessions WHERE user_id = $1`, [target.id]);
      // Soft-delete menjaga integritas foreign key append-only audit_logs (hindari trigger 42501 ON DELETE SET NULL)
      await client.query(
        `UPDATE users
         SET deleted_at = now(),
             status = 'INACTIVE'
         WHERE id = $1 AND role = 'customer' AND deleted_at IS NULL`,
        [target.id],
      );

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'ADMIN_DELETE_CUSTOMER_ACCOUNT',
          entity: 'users',
          entityId: target.id,
          beforeData: {
            name: target.name,
            phone: target.phone,
            status: target.status,
            historicalBookingCount,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        deletedCustomer: { id: target.id, name: target.name, phone: target.phone },
      };
    },
    pool,
  );
}

export async function listCustomers(pool: Pool = getAppPool()): Promise<CustomerSummary[]> {
  const res = await pool.query<{
    id: string;
    name: string;
    phone: string;
    address: string | null;
    status: UserStatus;
    must_change_password: boolean;
    created_at: Date;
  }>(
    `SELECT id, name, phone, address, status, must_change_password, created_at
     FROM users
     WHERE role = 'customer' AND deleted_at IS NULL
     ORDER BY created_at DESC`,
  );

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    address: r.address,
    status: r.status,
    mustChangePassword: r.must_change_password,
    createdAt: r.created_at.toISOString(),
  }));
}

export async function updateOwnProfile(
  actor: AuthUser,
  input: unknown,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  pool?: Pool,
): Promise<{ ok: true; user: { name: string; address: string | null } } | ServiceFailure> {
  const parsed = updateProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'Periksa kembali nama dan alamat Anda.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const dbPool = pool ?? getAppPool();
  const updated = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const nextAddress = parsed.data.address.trim() || null;
      await client.query(`UPDATE users SET name = $1, address = $2 WHERE id = $3`, [
        parsed.data.name.trim(),
        nextAddress,
        actor.id,
      ]);

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'USER_PROFILE_UPDATED',
          entity: 'users',
          entityId: actor.id,
          beforeData: { name: actor.name, address: actor.address },
          afterData: { name: parsed.data.name.trim(), address: nextAddress },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return { name: parsed.data.name.trim(), address: nextAddress };
    },
    dbPool,
  );

  return { ok: true, user: updated };
}
