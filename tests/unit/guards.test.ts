import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import { AuthError, requireAuth, requireOwnership, requireRole } from '@/modules/auth/guards';
import { REMEMBER_ME_SESSION_TTL_MS, SESSION_TTL_MS, type AuthUser } from '@/modules/auth/session';
import { hashPassword } from '@/modules/auth/password';
import { MemoryLoginRateLimiter } from '@/modules/auth/rate-limit';
import {
  adminDeleteCustomerAccount,
  adminResetCustomerPassword,
  authenticateUser,
  changeOwnPassword,
  registerCustomer,
} from '@/modules/auth/service';

const customerUser: AuthUser = {
  id: 'cust-1',
  phone: '+6281200000001',
  name: 'Pelanggan Satu',
  address: null,
  role: 'customer',
  mustChangePassword: false,
  status: 'ACTIVE',
};

const adminUser: AuthUser = {
  id: 'admin-1',
  phone: '+6281100000002',
  name: 'Admin SOB.7',
  address: null,
  role: 'admin',
  mustChangePassword: false,
  status: 'ACTIVE',
};

const ownerUser: AuthUser = {
  id: 'owner-1',
  phone: '+6281100000001',
  name: 'Owner SOB.7',
  address: null,
  role: 'owner',
  mustChangePassword: false,
  status: 'ACTIVE',
};

describe('RBAC & Session Guards', () => {
  it('rejects unauthenticated access with 401 UNAUTHORIZED', async () => {
    await expect(requireAuth({}, async () => null)).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
      statusCode: 401,
    });
  });

  it('enforces mustChangePassword unless explicitly allowed', async () => {
    const flaggedUser: AuthUser = { ...customerUser, mustChangePassword: true };
    await expect(requireAuth({}, async () => flaggedUser)).rejects.toMatchObject({
      code: 'PASSWORD_CHANGE_REQUIRED',
      statusCode: 403,
    });

    await expect(
      requireAuth({ allowMustChangePassword: true }, async () => flaggedUser),
    ).resolves.toEqual(flaggedUser);

    // Role admin tidak terkunci oleh mustChangePassword karena pengaturan akun dikelola Owner
    const flaggedAdmin: AuthUser = { ...adminUser, mustChangePassword: true };
    await expect(requireAuth({}, async () => flaggedAdmin)).resolves.toEqual(flaggedAdmin);
  });

  it('enforces role boundaries: customer cannot open /admin, admin cannot open owner-only', async () => {
    await expect(
      requireRole(['admin', 'owner'], {}, async () => customerUser),
    ).rejects.toBeInstanceOf(AuthError);

    await expect(requireRole(['owner'], {}, async () => adminUser)).rejects.toMatchObject({
      code: 'FORBIDDEN',
      statusCode: 403,
    });

    await expect(requireRole(['admin', 'owner'], {}, async () => adminUser)).resolves.toEqual(
      adminUser,
    );
    await expect(requireRole(['owner'], {}, async () => ownerUser)).resolves.toEqual(ownerUser);
  });

  it('enforces ownership for customers while allowing admin/owner', () => {
    expect(() => requireOwnership('cust-1', customerUser)).not.toThrow();
    expect(() => requireOwnership('cust-2', customerUser)).toThrowError(AuthError);
    expect(() => requireOwnership('cust-2', adminUser)).not.toThrow();
    expect(() => requireOwnership('cust-2', ownerUser)).not.toThrow();
  });
});

describe('Auth service flows (registration, login, rate limit, admin reset)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('menolak pendaftaran tanpa alamat dengan error validasi field address', async () => {
    const fakePool = { connect: vi.fn() } as unknown as Pool;

    const result = await registerCustomer(
      {
        name: 'Budi',
        address: '   ',
        phone: '081234567890',
        phoneConfirm: '081234567890',
        password: 'PasswordKuat1',
        acceptPolicy: true,
      },
      { ipAddress: '127.0.0.1' },
      { pool: fakePool },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
      expect(result.fieldErrors?.address?.[0]).toBe('Alamat wajib diisi');
    }
  });

  it('returns neutral duplicate error on /daftar without leaking existing user details', async () => {
    const query = vi.fn().mockImplementation(async (sql: string) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('INSERT INTO users')) {
        const err = new Error('duplicate key') as Error & { code?: string };
        err.code = '23505';
        throw err;
      }
      return { rows: [] };
    });
    const fakeClient = { query, release: vi.fn() } as unknown as PoolClient;
    const fakePool = { connect: vi.fn().mockResolvedValue(fakeClient) } as unknown as Pool;

    const result = await registerCustomer(
      {
        name: 'Budi',
        address: 'Jakarta',
        phone: '081234567890',
        phoneConfirm: '+6281234567890',
        password: 'PasswordKuat1',
        acceptPolicy: true,
      },
      { ipAddress: '127.0.0.1' },
      { pool: fakePool },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
      expect(result.error).not.toContain('Budi');
      expect(result.error).not.toContain('+6281234567890');
    }
  });

  it('returns uniform error and locks out after 5 failed login attempts', async () => {
    const validHash = await hashPassword('PasswordBenar1');
    const limiter = new MemoryLoginRateLimiter();

    const poolQuery = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes('FROM users')) {
        return {
          rows: [
            {
              id: customerUser.id,
              phone: customerUser.phone,
              password_hash: validHash,
              name: customerUser.name,
              address: null,
              role: 'customer',
              must_change_password: false,
              status: 'ACTIVE',
              deleted_at: null,
            },
          ],
        };
      }
      return { rows: [{ id: 'audit-1' }] };
    });
    const fakePool = { query: poolQuery } as unknown as Pool;

    for (let i = 0; i < 5; i += 1) {
      const attempt = await authenticateUser(
        { phone: '081200000001', password: 'PasswordSalah1' },
        { ipAddress: '198.51.100.5' },
        { pool: fakePool, rateLimiter: limiter },
      );
      expect(attempt.ok).toBe(false);
      if (!attempt.ok) {
        expect(attempt.status).toBe(401);
        expect(attempt.error).toBe('Nomor HP atau password salah.');
      }
    }

    const blocked = await authenticateUser(
      { phone: '081200000001', password: 'PasswordBenar1' },
      { ipAddress: '198.51.100.5' },
      { pool: fakePool, rateLimiter: limiter },
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.status).toBe(429);
    }
  });

  it('admin reset generates one-time temp password, forces must_change_password, and writes audit_logs without password', async () => {
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const clientQuery = vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
      queries.push({ sql, params });
      if (sql.includes('INSERT INTO audit_logs')) {
        return { rows: [{ id: 'audit-reset-1' }] };
      }
      return { rows: [] };
    });

    const poolQuery = vi.fn().mockResolvedValue({
      rows: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          name: 'Pelanggan Satu',
          phone: '+6281200000001',
          role: 'customer',
          must_change_password: false,
        },
      ],
    });

    const fakeClient = { query: clientQuery, release: vi.fn() } as unknown as PoolClient;
    const fakePool = {
      query: poolQuery,
      connect: vi.fn().mockResolvedValue(fakeClient),
    } as unknown as Pool;

    const result = await adminResetCustomerPassword(
      adminUser,
      {
        customerId: '11111111-1111-4111-8111-111111111111',
        reason: 'Pelanggan lupa password',
      },
      { ipAddress: '127.0.0.1' },
      { pool: fakePool },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.temporaryPassword).toHaveLength(12);
      const updateQuery = queries.find((q) => q.sql.includes('UPDATE users SET password_hash'));
      expect(updateQuery).toBeDefined();
      expect(String(updateQuery?.params?.[0])).toMatch(/^\$argon2id\$/);

      const auditInsert = queries.find((q) => q.sql.includes('INSERT INTO audit_logs'));
      expect(auditInsert).toBeDefined();
      const serializedAudit = JSON.stringify(auditInsert?.params ?? []);
      expect(serializedAudit).toContain('ADMIN_RESET_CUSTOMER_PASSWORD');
      expect(serializedAudit).toContain('Pelanggan lupa password');
      expect(serializedAudit).not.toContain(result.temporaryPassword);
    }
  });

  it('menolak role admin mengubah password akunnya sendiri (dikelola sepenuhnya oleh Owner)', async () => {
    const res = await changeOwnPassword(adminUser, {
      currentPassword: 'LamaPassword123',
      newPassword: 'BaruPassword123',
      confirmNewPassword: 'BaruPassword123',
    });

    expect(res).toMatchObject({
      ok: false,
      status: 403,
    });
  });

  it('allows admin to delete an unused customer account and records ADMIN_DELETE_CUSTOMER_ACCOUNT audit log', async () => {
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const clientQuery = vi.fn(async (sql: string, params?: unknown[]) => {
      queries.push({ sql, params });
      if (sql.includes('FROM users') && sql.includes('FOR UPDATE')) {
        return {
          rows: [
            {
              id: '22222222-2222-4222-8222-222222222222',
              name: 'Akun Lama',
              phone: '+6281299998888',
              role: 'customer',
              status: 'ACTIVE',
            },
          ],
        };
      }
      if (sql.includes('FROM bookings') && sql.includes('LIMIT 1')) {
        return { rows: [] };
      }
      if (sql.includes('SELECT count(*)::int AS cnt FROM bookings')) {
        return { rows: [{ cnt: 0 }] };
      }
      if (sql.includes('INSERT INTO audit_logs')) {
        return { rows: [{ id: 'audit-1' }] };
      }
      return { rows: [] };
    });

    const fakeClient = { query: clientQuery, release: vi.fn() } as unknown as PoolClient;
    const fakePool = {
      connect: vi.fn().mockResolvedValue(fakeClient),
    } as unknown as Pool;

    const result = await adminDeleteCustomerAccount(
      adminUser,
      { customerId: '22222222-2222-4222-8222-222222222222' },
      { ipAddress: '127.0.0.1' },
      { pool: fakePool },
    );

    expect(result).toEqual({
      ok: true,
      deletedCustomer: {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Akun Lama',
        phone: '+6281299998888',
      },
    });
    expect(queries.some((q) => q.sql.includes('DELETE FROM auth_sessions'))).toBe(true);
    expect(
      queries.some(
        (q) =>
          q.sql.includes('UPDATE users') &&
          q.sql.includes('deleted_at = now()') &&
          q.sql.includes("status = 'INACTIVE'"),
      ),
    ).toBe(true);
    expect(queries.some((q) => q.sql.includes('DELETE FROM users'))).toBe(false);
    const auditInsert = queries.find((q) => q.sql.includes('INSERT INTO audit_logs'));
    expect(JSON.stringify(auditInsert?.params ?? [])).toContain('ADMIN_DELETE_CUSTOMER_ACCOUNT');
  });

  it('allows registering again with a phone number whose previous customer account was deleted', async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/sob7_test');
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const clientQuery = vi.fn(async (sql: string, params?: unknown[]) => {
      queries.push({ sql, params });
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('SELECT id, role, deleted_at')) {
        return {
          rows: [
            {
              id: '22222222-2222-4222-8222-222222222222',
              role: 'customer',
              deleted_at: new Date('2026-12-08T00:00:00Z'),
            },
          ],
        };
      }
      if (sql.includes('UPDATE users')) {
        return {
          rows: [
            {
              id: '22222222-2222-4222-8222-222222222222',
              phone: '+6281299998888',
              name: 'Akun Baru',
              address: 'Garut',
              role: 'customer',
              must_change_password: false,
              status: 'ACTIVE',
            },
          ],
        };
      }
      if (sql.includes('INSERT INTO audit_logs')) {
        return { rows: [{ id: 'audit-reg-1' }] };
      }
      return { rows: [] };
    });

    const fakeClient = { query: clientQuery, release: vi.fn() } as unknown as PoolClient;
    const fakePool = { connect: vi.fn().mockResolvedValue(fakeClient) } as unknown as Pool;

    try {
      const regRes = await registerCustomer(
        {
          name: 'Akun Baru',
          address: 'Garut',
          phone: '081299998888',
          phoneConfirm: '081299998888',
          password: 'PasswordKuat1',
          acceptPolicy: true,
        },
        { ipAddress: '127.0.0.1' },
        { pool: fakePool },
      );

      expect(regRes.ok).toBe(true);
      expect(queries.some((q) => q.sql.includes('deleted_at = NULL'))).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('rejects deleting a customer account that still has active bookings or non-customer role', async () => {
    const activeBookingPool = {
      connect: vi.fn().mockResolvedValue({
        query: vi.fn(async (sql: string) => {
          if (sql.includes('FROM users') && sql.includes('FOR UPDATE')) {
            return {
              rows: [
                {
                  id: '22222222-2222-4222-8222-222222222222',
                  name: 'Pemesan Aktif',
                  phone: '+6281299997777',
                  role: 'customer',
                  status: 'ACTIVE',
                },
              ],
            };
          }
          if (sql.includes('FROM bookings') && sql.includes('LIMIT 1')) {
            return { rows: [{ code: 'SOB7AA', status: 'PENDING_PAYMENT' }] };
          }
          return { rows: [] };
        }),
        release: vi.fn(),
      } as unknown as PoolClient),
    } as unknown as Pool;

    const activeRes = await adminDeleteCustomerAccount(
      adminUser,
      { customerId: '22222222-2222-4222-8222-222222222222' },
      {},
      { pool: activeBookingPool },
    );
    expect(activeRes).toMatchObject({ ok: false, status: 409 });
    if (!activeRes.ok) {
      expect(activeRes.error).toContain('SOB7AA');
    }

    const staffTargetPool = {
      connect: vi.fn().mockResolvedValue({
        query: vi.fn(async (sql: string) => {
          if (sql.includes('FROM users') && sql.includes('FOR UPDATE')) {
            return {
              rows: [
                {
                  id: '33333333-3333-4333-8333-333333333333',
                  name: 'Staff Admin',
                  phone: '+6281100000002',
                  role: 'admin',
                  status: 'ACTIVE',
                },
              ],
            };
          }
          return { rows: [] };
        }),
        release: vi.fn(),
      } as unknown as PoolClient),
    } as unknown as Pool;

    const roleRes = await adminDeleteCustomerAccount(
      adminUser,
      { customerId: '33333333-3333-4333-8333-333333333333' },
      {},
      { pool: staffTargetPool },
    );
    expect(roleRes).toMatchObject({ ok: false, status: 403 });
  });

  it('memperpanjang masa sesi menjadi 30 hari saat rememberMe aktif pada authenticateUser', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://test:test@127.0.0.1:5432/test');
    vi.stubEnv('SESSION_SECRET', 'super-secret-test-session-key-1234567890');
    const validHash = await hashPassword('PasswordBenar1');
    const limiter = new MemoryLoginRateLimiter();

    const poolQuery = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes('FROM users')) {
        return {
          rows: [
            {
              id: customerUser.id,
              phone: customerUser.phone,
              password_hash: validHash,
              name: customerUser.name,
              address: null,
              role: 'customer',
              must_change_password: false,
              status: 'ACTIVE',
              deleted_at: null,
            },
          ],
        };
      }
      return { rows: [] };
    });

    const clientQuery = vi.fn().mockResolvedValue({ rows: [{ id: 'row-1' }] });
    const fakeClient = { query: clientQuery, release: vi.fn() } as unknown as PoolClient;
    const fakePool = {
      query: poolQuery,
      connect: vi.fn().mockResolvedValue(fakeClient),
    } as unknown as Pool;

    const nowBefore = Date.now();
    const defaultLogin = await authenticateUser(
      { phone: '081200000001', password: 'PasswordBenar1', rememberMe: false },
      { ipAddress: '127.0.0.1' },
      { pool: fakePool, rateLimiter: limiter },
    );
    expect(defaultLogin.ok).toBe(true);
    if (defaultLogin.ok) {
      const diffDefault = defaultLogin.session.expiresAt.getTime() - nowBefore;
      expect(diffDefault).toBeGreaterThanOrEqual(SESSION_TTL_MS - 5000);
      expect(diffDefault).toBeLessThanOrEqual(SESSION_TTL_MS + 5000);
    }

    const rememberBefore = Date.now();
    const rememberedLogin = await authenticateUser(
      { phone: '081200000001', password: 'PasswordBenar1', rememberMe: true },
      { ipAddress: '127.0.0.1' },
      { pool: fakePool, rateLimiter: limiter },
    );
    expect(rememberedLogin.ok).toBe(true);
    if (rememberedLogin.ok) {
      const diffRemember = rememberedLogin.session.expiresAt.getTime() - rememberBefore;
      expect(diffRemember).toBeGreaterThanOrEqual(REMEMBER_ME_SESSION_TTL_MS - 5000);
      expect(diffRemember).toBeLessThanOrEqual(REMEMBER_ME_SESSION_TTL_MS + 5000);
    }
    vi.unstubAllEnvs();
  });
});
