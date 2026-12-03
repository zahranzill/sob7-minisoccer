import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Pool } from 'pg';
import { createPool } from '@/db/pool';
import { getMigrationConnectionString, resetDatabase, runMigrations } from '@/db/migrate';
import { seedDatabase } from '@/db/seed';
import {
  adminResetCustomerPassword,
  authenticateUser,
  changeOwnPassword,
  registerCustomer,
} from '@/modules/auth/service';
import { findSessionUserByToken } from '@/modules/auth/session';
import { DbLoginRateLimiter } from '@/modules/auth/rate-limit';

function buildRoleUrl(adminUrl: string, user: string, password: string): string {
  const parsed = new URL(adminUrl);
  parsed.username = user;
  parsed.password = password;
  return parsed.toString();
}

describe('Phase 3 Auth & RBAC integration (real PostgreSQL)', () => {
  let adminUrl: string;
  let adminPool: Pool;
  let appRwPool: Pool;

  beforeAll(async () => {
    adminUrl = getMigrationConnectionString();
    await resetDatabase(adminUrl);
    await runMigrations(adminUrl);
    await seedDatabase(adminUrl);

    adminPool = createPool(adminUrl);
    appRwPool = createPool(buildRoleUrl(adminUrl, 'app_rw', 'sob7_app_rw_dev_password'));
  }, 30_000);

  afterAll(async () => {
    await appRwPool?.end();
    await adminPool?.end();
  });

  it('registers customer with phone normalization, rejects duplicates neutrally, and writes audit_logs', async () => {
    const reg = await registerCustomer(
      {
        name: 'Andi Wijaya',
        address: 'Bekasi',
        phone: '081355556666',
        phoneConfirm: '+62813-5555-6666',
        password: 'AndiPassword1',
        acceptPolicy: true,
      },
      { ipAddress: '10.0.0.1' },
      { pool: appRwPool },
    );

    expect(reg.ok).toBe(true);
    if (!reg.ok) return;

    expect(reg.user.phone).toBe('+6281355556666');
    expect(reg.user.role).toBe('customer');

    const dup = await registerCustomer(
      {
        name: 'Duplikat',
        address: 'Bandung',
        phone: '6281355556666',
        phoneConfirm: '081355556666',
        password: 'AndiPassword2',
        acceptPolicy: true,
      },
      { ipAddress: '10.0.0.2' },
      { pool: appRwPool },
    );
    expect(dup.ok).toBe(false);
    if (!dup.ok) {
      expect(dup.status).toBe(409);
      expect(dup.error).not.toContain('Andi');
    }

    const auditRes = await adminPool.query(
      `SELECT action, after_data FROM audit_logs WHERE entity_id = $1 AND action = 'USER_REGISTERED'`,
      [reg.user.id],
    );
    expect(auditRes.rowCount).toBe(1);
  });

  it('enforces login rate limiting, admin reset password, must_change_password, and password change', async () => {
    const limiter = new DbLoginRateLimiter(appRwPool);

    for (let i = 0; i < 5; i += 1) {
      const fail = await authenticateUser(
        { phone: '081200000001', password: 'WrongPassword1' },
        { ipAddress: '192.0.2.10' },
        { pool: appRwPool, rateLimiter: limiter },
      );
      expect(fail.ok).toBe(false);
    }

    const blocked = await authenticateUser(
      { phone: '081200000001', password: 'Sob7User123' },
      { ipAddress: '192.0.2.10' },
      { pool: appRwPool, rateLimiter: limiter },
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.status).toBe(429);
    }

    // Admin login from another IP
    const adminLogin = await authenticateUser(
      { phone: '081100000002', password: 'Sob7Admin123' },
      { ipAddress: '192.0.2.20' },
      { pool: appRwPool, rateLimiter: limiter },
    );
    expect(adminLogin.ok).toBe(true);
    if (!adminLogin.ok) return;

    const custRow = await adminPool.query<{ id: string }>(
      `SELECT id FROM users WHERE phone = '+6281200000002' LIMIT 1`,
    );
    const cust2Id = custRow.rows[0]!.id;

    const resetRes = await adminResetCustomerPassword(
      adminLogin.user,
      { customerId: cust2Id, reason: 'Verifikasi pelanggan lupa password' },
      { ipAddress: '192.0.2.20' },
      { pool: appRwPool },
    );
    expect(resetRes.ok).toBe(true);
    if (!resetRes.ok) return;

    // Login dengan password sementara -> mustChangePassword = true
    const tempLogin = await authenticateUser(
      { phone: '081200000002', password: resetRes.temporaryPassword },
      { ipAddress: '192.0.2.30' },
      { pool: appRwPool, rateLimiter: limiter },
    );
    expect(tempLogin.ok).toBe(true);
    if (!tempLogin.ok) return;

    expect(tempLogin.user.mustChangePassword).toBe(true);
    const sessionUser = await findSessionUserByToken(tempLogin.session.rawToken, appRwPool);
    expect(sessionUser?.mustChangePassword).toBe(true);

    // Ganti password -> must_change_password menjadi false & sesi lama dicabut
    const changed = await changeOwnPassword(
      tempLogin.user,
      {
        currentPassword: resetRes.temporaryPassword,
        newPassword: 'PelangganBaru99',
        confirmNewPassword: 'PelangganBaru99',
      },
      { ipAddress: '192.0.2.30' },
      { pool: appRwPool },
    );
    expect(changed.ok).toBe(true);
    if (!changed.ok) return;

    const oldSessionStillValid = await findSessionUserByToken(
      tempLogin.session.rawToken,
      appRwPool,
    );
    expect(oldSessionStillValid).toBeNull();

    const newSessionUser = await findSessionUserByToken(changed.session.rawToken, appRwPool);
    expect(newSessionUser?.mustChangePassword).toBe(false);

    // Pastikan audit log reset tidak menyimpan password sementara
    const resetAudit = await adminPool.query<{ after_data: Record<string, unknown> }>(
      `SELECT after_data FROM audit_logs
       WHERE entity_id = $1 AND action = 'ADMIN_RESET_CUSTOMER_PASSWORD'
       ORDER BY created_at DESC LIMIT 1`,
      [cust2Id],
    );
    expect(resetAudit.rowCount).toBe(1);
    expect(JSON.stringify(resetAudit.rows[0]?.after_data)).not.toContain(
      resetRes.temporaryPassword,
    );
  });
});
