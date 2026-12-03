import type { Pool } from 'pg';
import { z } from 'zod';
import { withDbContext } from '@/db/context';
import { getAppPool } from '@/db/pool';
import type { UserRole, UserStatus } from '@/db/types';
import { writeAuditLog } from '@/lib/audit';
import { tryNormalizeIndonesianPhone } from '@/lib/phone';
import { hashPassword, validatePasswordPolicy } from '@/modules/auth/password';
import { revokeAllUserSessions, type AuthUser } from '@/modules/auth/session';

export interface StaffAccountItem {
  id: string;
  name: string;
  phone: string;
  role: Extract<UserRole, 'admin' | 'owner'>;
  status: UserStatus;
  mustChangePassword: boolean;
  createdAt: string;
}

export interface StaffRequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export type StaffServiceResult<T = StaffAccountItem> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
      fieldErrors?: Record<string, string[]>;
    };

const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(120),
  phone: z.string().trim().min(8, 'Nomor HP wajib diisi').max(30),
  password: z.string().min(8, 'Password minimal 8 karakter').max(128),
  role: z.enum(['admin', 'owner']),
  mustChangePassword: z.boolean().default(true),
});

const updateStaffRoleSchema = z.object({
  staffId: z.string().uuid('ID akun tidak valid'),
  role: z.enum(['admin', 'owner']),
});

const updateStaffStatusSchema = z.object({
  staffId: z.string().uuid('ID akun tidak valid'),
  status: z.enum(['ACTIVE', 'INACTIVE']),
});

const changeStaffPasswordByOwnerSchema = z
  .object({
    staffId: z.string().uuid('ID akun tidak valid'),
    newPassword: z.string().min(8, 'Password baru minimal 8 karakter').max(128),
    confirmNewPassword: z.string().min(1, 'Konfirmasi password baru wajib diisi'),
    mustChangePassword: z.boolean().default(false),
  })
  .refine((d) => d.newPassword === d.confirmNewPassword, {
    path: ['confirmNewPassword'],
    message: 'Konfirmasi password baru tidak cocok',
  });

function assertOwner(actor: AuthUser): StaffServiceResult<never> | null {
  if (actor.role !== 'owner') {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Manajemen akun admin/kasir hanya dapat dilakukan oleh Owner.',
    };
  }
  return null;
}

function mapStaffRow(row: {
  id: string;
  name: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
  must_change_password: boolean;
  created_at: Date;
}): StaffAccountItem {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    role: row.role === 'owner' ? 'owner' : 'admin',
    status: row.status,
    mustChangePassword: row.must_change_password,
    createdAt: row.created_at.toISOString(),
  };
}

export async function listStaffAccounts(
  actor: AuthUser,
  pool?: Pool,
): Promise<StaffServiceResult<StaffAccountItem[]>> {
  const denied = assertOwner(actor);
  if (denied) return denied;

  const dbPool = pool ?? getAppPool();
  const res = await dbPool.query<{
    id: string;
    name: string;
    phone: string;
    role: UserRole;
    status: UserStatus;
    must_change_password: boolean;
    created_at: Date;
  }>(
    `SELECT id, name, phone, role, status, must_change_password, created_at
     FROM users
     WHERE role IN ('admin', 'owner') AND deleted_at IS NULL
     ORDER BY role DESC, created_at ASC`,
  );

  return { ok: true, data: res.rows.map(mapStaffRow) };
}

export async function createStaffAccount(
  actor: AuthUser,
  input: unknown,
  meta: StaffRequestMeta = {},
  pool?: Pool,
): Promise<StaffServiceResult<StaffAccountItem>> {
  const denied = assertOwner(actor);
  if (denied) return denied;

  const parsed = createStaffSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Periksa kembali data akun staf.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const normalizedPhone = tryNormalizeIndonesianPhone(parsed.data.phone);
  if (!normalizedPhone) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PHONE',
      error: 'Format nomor HP Indonesia tidak valid (gunakan 08... atau +62...).',
      fieldErrors: { phone: ['Format nomor HP Indonesia tidak valid.'] },
    };
  }

  const pwCheck = validatePasswordPolicy(parsed.data.password, normalizedPhone);
  if (!pwCheck.valid) {
    return {
      ok: false,
      status: 400,
      code: 'WEAK_PASSWORD',
      error: pwCheck.error ?? 'Password tidak memenuhi kebijakan keamanan.',
      fieldErrors: { password: [pwCheck.error ?? 'Password terlalu lemah.'] },
    };
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const dbPool = pool ?? getAppPool();

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const dup = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE phone = $1 LIMIT 1`,
        [normalizedPhone],
      );
      if (dup.rows[0]) {
        return {
          ok: false as const,
          status: 409,
          code: 'PHONE_EXISTS',
          error: 'Nomor HP sudah terdaftar pada sistem.',
        };
      }

      const ins = await client.query<{
        id: string;
        name: string;
        phone: string;
        role: UserRole;
        status: UserStatus;
        must_change_password: boolean;
        created_at: Date;
      }>(
        `INSERT INTO users (
           phone, password_hash, name, role, must_change_password, status
         )
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
         RETURNING id, name, phone, role, status, must_change_password, created_at`,
        [
          normalizedPhone,
          passwordHash,
          parsed.data.name,
          parsed.data.role,
          parsed.data.role === 'owner' ? parsed.data.mustChangePassword : false,
        ],
      );
      const created = mapStaffRow(ins.rows[0]!);

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'STAFF_ACCOUNT_CREATED',
          entity: 'users',
          entityId: created.id,
          afterData: {
            name: created.name,
            phone: created.phone,
            role: created.role,
            status: created.status,
            mustChangePassword: created.mustChangePassword,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return { ok: true as const, data: created };
    },
    dbPool,
  );
}

export async function updateStaffRole(
  actor: AuthUser,
  input: unknown,
  meta: StaffRequestMeta = {},
  pool?: Pool,
): Promise<StaffServiceResult<StaffAccountItem>> {
  const denied = assertOwner(actor);
  if (denied) return denied;

  const parsed = updateStaffRoleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Permintaan ubah peran tidak valid.',
    };
  }

  const dbPool = pool ?? getAppPool();
  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const targetRes = await client.query<{
        id: string;
        name: string;
        phone: string;
        role: UserRole;
        status: UserStatus;
        must_change_password: boolean;
        created_at: Date;
      }>(
        `SELECT id, name, phone, role, status, must_change_password, created_at
         FROM users
         WHERE id = $1 AND role IN ('admin', 'owner') AND deleted_at IS NULL
         FOR UPDATE`,
        [parsed.data.staffId],
      );
      const target = targetRes.rows[0];
      if (!target) {
        return {
          ok: false as const,
          status: 404,
          code: 'STAFF_NOT_FOUND',
          error: 'Akun admin/owner tidak ditemukan.',
        };
      }

      if (target.role === 'owner' && parsed.data.role === 'admin') {
        const ownersCount = await client.query<{ cnt: string | number }>(
          `SELECT count(*)::int AS cnt
           FROM users
           WHERE role = 'owner' AND status = 'ACTIVE' AND deleted_at IS NULL`,
        );
        if (Number(ownersCount.rows[0]?.cnt ?? 0) <= 1) {
          return {
            ok: false as const,
            status: 400,
            code: 'LAST_OWNER',
            error: 'Tidak dapat menurunkan peran owner terakhir yang masih aktif.',
          };
        }
      }

      const updRes = await client.query<{
        id: string;
        name: string;
        phone: string;
        role: UserRole;
        status: UserStatus;
        must_change_password: boolean;
        created_at: Date;
      }>(
        `UPDATE users
         SET role = $1
         WHERE id = $2
         RETURNING id, name, phone, role, status, must_change_password, created_at`,
        [parsed.data.role, target.id],
      );
      const updated = mapStaffRow(updRes.rows[0]!);

      if (target.role !== updated.role) {
        await revokeAllUserSessions(target.id, client);
      }

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'STAFF_ROLE_UPDATED',
          entity: 'users',
          entityId: target.id,
          beforeData: { role: target.role },
          afterData: { role: updated.role, phone: updated.phone },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return { ok: true as const, data: updated };
    },
    dbPool,
  );
}

export async function updateStaffStatus(
  actor: AuthUser,
  input: unknown,
  meta: StaffRequestMeta = {},
  pool?: Pool,
): Promise<StaffServiceResult<StaffAccountItem>> {
  const denied = assertOwner(actor);
  if (denied) return denied;

  const parsed = updateStaffStatusSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Permintaan ubah status akun tidak valid.',
    };
  }

  if (parsed.data.staffId === actor.id && parsed.data.status !== 'ACTIVE') {
    return {
      ok: false,
      status: 400,
      code: 'SELF_DEACTIVATION_FORBIDDEN',
      error: 'Owner tidak dapat menonaktifkan akunnya sendiri.',
    };
  }

  const dbPool = pool ?? getAppPool();
  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const targetRes = await client.query<{
        id: string;
        name: string;
        phone: string;
        role: UserRole;
        status: UserStatus;
        must_change_password: boolean;
        created_at: Date;
      }>(
        `SELECT id, name, phone, role, status, must_change_password, created_at
         FROM users
         WHERE id = $1 AND role IN ('admin', 'owner') AND deleted_at IS NULL
         FOR UPDATE`,
        [parsed.data.staffId],
      );
      const target = targetRes.rows[0];
      if (!target) {
        return {
          ok: false as const,
          status: 404,
          code: 'STAFF_NOT_FOUND',
          error: 'Akun admin/owner tidak ditemukan.',
        };
      }

      const updRes = await client.query<{
        id: string;
        name: string;
        phone: string;
        role: UserRole;
        status: UserStatus;
        must_change_password: boolean;
        created_at: Date;
      }>(
        `UPDATE users
         SET status = $1
         WHERE id = $2
         RETURNING id, name, phone, role, status, must_change_password, created_at`,
        [parsed.data.status, target.id],
      );
      const updated = mapStaffRow(updRes.rows[0]!);

      if (updated.status !== 'ACTIVE') {
        await revokeAllUserSessions(target.id, client);
      }

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'STAFF_STATUS_UPDATED',
          entity: 'users',
          entityId: target.id,
          beforeData: { status: target.status },
          afterData: { status: updated.status, phone: updated.phone },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return { ok: true as const, data: updated };
    },
    dbPool,
  );
}

export async function changeStaffPasswordByOwner(
  actor: AuthUser,
  input: unknown,
  meta: StaffRequestMeta = {},
  pool?: Pool,
): Promise<StaffServiceResult<StaffAccountItem>> {
  const denied = assertOwner(actor);
  if (denied) return denied;

  const parsed = changeStaffPasswordByOwnerSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Periksa kembali password baru yang dimasukkan.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const dbPool = pool ?? getAppPool();
  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const targetRes = await client.query<{
        id: string;
        name: string;
        phone: string;
        role: UserRole;
        status: UserStatus;
        must_change_password: boolean;
        created_at: Date;
      }>(
        `SELECT id, name, phone, role, status, must_change_password, created_at
         FROM users
         WHERE id = $1 AND role IN ('admin', 'owner') AND deleted_at IS NULL
         FOR UPDATE`,
        [parsed.data.staffId],
      );
      const target = targetRes.rows[0];
      if (!target) {
        return {
          ok: false as const,
          status: 404,
          code: 'STAFF_NOT_FOUND',
          error: 'Akun admin/owner tidak ditemukan.',
        };
      }

      const pwCheck = validatePasswordPolicy(parsed.data.newPassword, target.phone);
      if (!pwCheck.valid) {
        return {
          ok: false as const,
          status: 400,
          code: 'WEAK_PASSWORD',
          error: pwCheck.error ?? 'Password baru tidak memenuhi syarat keamanan.',
          fieldErrors: { newPassword: [pwCheck.error ?? 'Password terlalu lemah.'] },
        };
      }

      const passwordHash = await hashPassword(parsed.data.newPassword);
      const updRes = await client.query<{
        id: string;
        name: string;
        phone: string;
        role: UserRole;
        status: UserStatus;
        must_change_password: boolean;
        created_at: Date;
      }>(
        `UPDATE users
         SET password_hash = $1,
             must_change_password = $2
         WHERE id = $3
         RETURNING id, name, phone, role, status, must_change_password, created_at`,
        [passwordHash, target.role === 'owner' ? parsed.data.mustChangePassword : false, target.id],
      );
      const updated = mapStaffRow(updRes.rows[0]!);

      if (target.id !== actor.id) {
        await revokeAllUserSessions(target.id, client);
      }

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'STAFF_PASSWORD_UPDATED_BY_OWNER',
          entity: 'users',
          entityId: target.id,
          afterData: {
            targetName: updated.name,
            targetPhone: updated.phone,
            targetRole: updated.role,
            mustChangePassword: updated.mustChangePassword,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return { ok: true as const, data: updated };
    },
    dbPool,
  );
}
