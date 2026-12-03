import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Pool } from 'pg';
import { createPool } from '@/db/pool';
import { withDbContext } from '@/db/context';
import { getMigrationConnectionString, resetDatabase, runMigrations } from '@/db/migrate';
import { seedDatabase } from '@/db/seed';
import { generateBookingCode } from '@/lib/booking-code';

function buildRoleUrl(adminUrl: string, user: string, password: string): string {
  const parsed = new URL(adminUrl);
  parsed.username = user;
  parsed.password = password;
  return parsed.toString();
}

function slot(dayOffset: number, startHour: number, endHour: number): string {
  const base = new Date('2026-12-01T00:00:00+07:00');
  base.setUTCDate(base.getUTCDate() + dayOffset);
  const yyyy = base.getUTCFullYear();
  const mm = String(base.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(base.getUTCDate()).padStart(2, '0');
  const sh = String(startHour).padStart(2, '0');
  const eh = String(endHour).padStart(2, '0');
  return `[${yyyy}-${mm}-${dd} ${sh}:00:00+07, ${yyyy}-${mm}-${dd} ${eh}:00:00+07)`;
}

describe('PostgreSQL Phase 2 schema, constraints, RLS, and audit immutability', () => {
  let adminUrl: string;
  let adminPool: Pool;
  let appRwPool: Pool;
  let readonlyPool: Pool;
  let customerAId: string;
  let customerBId: string;
  let adminUserId: string;

  beforeAll(async () => {
    adminUrl = getMigrationConnectionString();
    await resetDatabase(adminUrl);
    const applied = await runMigrations(adminUrl);
    expect(applied.length).toBeGreaterThanOrEqual(4);

    // Pastikan migrasi ulang idempotent
    const secondRun = await runMigrations(adminUrl);
    expect(secondRun).toEqual([]);

    await seedDatabase(adminUrl);

    adminPool = createPool(adminUrl);
    appRwPool = createPool(buildRoleUrl(adminUrl, 'app_rw', 'sob7_app_rw_dev_password'), {
      max: 25,
    });
    readonlyPool = createPool(
      buildRoleUrl(adminUrl, 'readonly_report', 'sob7_readonly_dev_password'),
    );

    const usersRes = await adminPool.query<{ id: string; phone: string; role: string }>(
      'SELECT id, phone, role::text FROM users ORDER BY phone',
    );
    customerAId = usersRes.rows.find((u) => u.phone === '+6281200000001')!.id;
    customerBId = usersRes.rows.find((u) => u.phone === '+6281200000002')!.id;
    adminUserId = usersRes.rows.find((u) => u.role === 'admin')!.id;
  }, 30_000);

  afterAll(async () => {
    await appRwPool?.end();
    await readonlyPool?.end();
    await adminPool?.end();
  });

  it('allows exactly 1 out of 20 parallel inserts for the same slot', async () => {
    const targetSlot = slot(1, 10, 11);

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        withDbContext(
          { userId: customerAId, role: 'customer' },
          async (client) => {
            await client.query(
              `INSERT INTO bookings (
                code, field_id, user_id, customer_name, customer_phone, time_range,
                status, total_amount, paid_amount, payment_status, source, policy_version
              ) VALUES ($1, 1, $2, 'Pelanggan Satu', '+6281200000001', $3::tstzrange,
                'PENDING_PAYMENT', 450000, 0, 'UNPAID', 'online', 'v1')`,
              [generateBookingCode(8), customerAId, targetSlot],
            );
            return i;
          },
          appRwPool,
        ),
      ),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(19);
    for (const r of rejected) {
      expect((r.reason as { code?: string }).code).toBe('23P01');
    }
  });

  it('rejects partial overlap (10:00-12:00 vs 11:00-13:00) and allows adjacent slots (10:00-11:00 and 11:00-12:00)', async () => {
    const slot10to12 = slot(2, 10, 12);
    const slot11to13 = slot(2, 11, 13);

    await withDbContext(
      { userId: customerAId, role: 'customer' },
      async (client) => {
        await client.query(
          `INSERT INTO bookings (
            code, field_id, user_id, customer_name, customer_phone, time_range,
            status, total_amount, paid_amount, payment_status, source, policy_version
          ) VALUES ($1, 1, $2, 'Pelanggan Satu', '+6281200000001', $3::tstzrange,
            'CONFIRMED', 900000, 450000, 'PARTIAL', 'online', 'v1')`,
          [generateBookingCode(8), customerAId, slot10to12],
        );
      },
      appRwPool,
    );

    await expect(
      withDbContext(
        { userId: customerBId, role: 'customer' },
        async (client) => {
          await client.query(
            `INSERT INTO bookings (
              code, field_id, user_id, customer_name, customer_phone, time_range,
              status, total_amount, paid_amount, payment_status, source, policy_version
            ) VALUES ($1, 1, $2, 'Pelanggan Dua', '+6281200000002', $3::tstzrange,
              'PENDING_PAYMENT', 900000, 0, 'UNPAID', 'online', 'v1')`,
            [generateBookingCode(8), customerBId, slot11to13],
          );
        },
        appRwPool,
      ),
    ).rejects.toMatchObject({ code: '23P01' });

    const adj1 = slot(3, 10, 11);
    const adj2 = slot(3, 11, 12);

    await expect(
      withDbContext(
        { userId: customerAId, role: 'customer' },
        async (client) => {
          await client.query(
            `INSERT INTO bookings (
              code, field_id, user_id, customer_name, customer_phone, time_range,
              status, total_amount, paid_amount, payment_status, source, policy_version
            ) VALUES ($1, 1, $2, 'Pelanggan Satu', '+6281200000001', $3::tstzrange,
              'CONFIRMED', 450000, 450000, 'PAID', 'online', 'v1')`,
            [generateBookingCode(8), customerAId, adj1],
          );
        },
        appRwPool,
      ),
    ).resolves.toBeUndefined();

    await expect(
      withDbContext(
        { userId: customerBId, role: 'customer' },
        async (client) => {
          await client.query(
            `INSERT INTO bookings (
              code, field_id, user_id, customer_name, customer_phone, time_range,
              status, total_amount, paid_amount, payment_status, source, policy_version
            ) VALUES ($1, 1, $2, 'Pelanggan Dua', '+6281200000002', $3::tstzrange,
              'CONFIRMED', 450000, 450000, 'PAID', 'online', 'v1')`,
            [generateBookingCode(8), customerBId, adj2],
          );
        },
        appRwPool,
      ),
    ).resolves.toBeUndefined();
  });

  it('rejects non-hourly slot boundaries such as 10:30', async () => {
    await expect(
      withDbContext(
        { userId: customerAId, role: 'customer' },
        async (client) => {
          await client.query(
            `INSERT INTO bookings (
              code, field_id, user_id, customer_name, customer_phone, time_range,
              status, total_amount, paid_amount, payment_status, source, policy_version
            ) VALUES ($1, 1, $2, 'Pelanggan Satu', '+6281200000001',
              '[2026-12-05 10:30:00+07, 2026-12-05 11:30:00+07)'::tstzrange,
              'PENDING_PAYMENT', 450000, 0, 'UNPAID', 'online', 'v1')`,
            [generateBookingCode(8), customerAId],
          );
        },
        appRwPool,
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('allows new booking on slots held only by EXPIRED or CANCELLED bookings', async () => {
    const expiredSlot = slot(6, 14, 15);
    const cancelledSlot = slot(6, 15, 16);

    await withDbContext(
      { userId: adminUserId, role: 'admin' },
      async (client) => {
        await client.query(
          `INSERT INTO bookings (
            code, field_id, user_id, customer_name, customer_phone, time_range,
            status, total_amount, paid_amount, payment_status, source, policy_version
          ) VALUES
          ($1, 1, $3, 'Pelanggan Satu', '+6281200000001', $4::tstzrange, 'EXPIRED', 450000, 0, 'UNPAID', 'online', 'v1'),
          ($2, 1, $3, 'Pelanggan Satu', '+6281200000001', $5::tstzrange, 'CANCELLED', 450000, 0, 'UNPAID', 'online', 'v1')`,
          [generateBookingCode(8), generateBookingCode(8), customerAId, expiredSlot, cancelledSlot],
        );
      },
      appRwPool,
    );

    await expect(
      withDbContext(
        { userId: customerBId, role: 'customer' },
        async (client) => {
          await client.query(
            `INSERT INTO bookings (
              code, field_id, user_id, customer_name, customer_phone, time_range,
              status, total_amount, paid_amount, payment_status, source, policy_version
            ) VALUES
            ($1, 1, $3, 'Pelanggan Dua', '+6281200000002', $4::tstzrange, 'CONFIRMED', 450000, 450000, 'PAID', 'online', 'v1'),
            ($2, 1, $3, 'Pelanggan Dua', '+6281200000002', $5::tstzrange, 'CONFIRMED', 450000, 450000, 'PAID', 'online', 'v1')`,
            [
              generateBookingCode(8),
              generateBookingCode(8),
              customerBId,
              expiredSlot,
              cancelledSlot,
            ],
          );
        },
        appRwPool,
      ),
    ).resolves.toBeUndefined();
  });

  it('enforces RLS isolation between customers and keeps audit_logs append-only', async () => {
    const slotB = slot(7, 18, 19);
    const bookingBId = await withDbContext(
      { userId: customerBId, role: 'customer' },
      async (client) => {
        const res = await client.query<{ id: string }>(
          `INSERT INTO bookings (
            code, field_id, user_id, customer_name, customer_phone, time_range,
            status, total_amount, paid_amount, payment_status, source, policy_version
          ) VALUES ($1, 1, $2, 'Pelanggan Dua', '+6281200000002', $3::tstzrange,
            'PENDING_PAYMENT', 650000, 0, 'UNPAID', 'online', 'v1')
          RETURNING id`,
          [generateBookingCode(8), customerBId, slotB],
        );
        const bId = res.rows[0]!.id;
        await client.query(
          `INSERT INTO payments (booking_id, type, method, provider, provider_ref, amount, status)
           VALUES ($1, 'DP', 'online', 'midtrans', $2, 325000, 'PENDING')`,
          [bId, `REF-${generateBookingCode(8)}`],
        );
        return bId;
      },
      appRwPool,
    );

    // Customer A tidak bisa membaca booking maupun payment Customer B
    const customerARead = await withDbContext(
      { userId: customerAId, role: 'customer' },
      async (client) => {
        const b = await client.query('SELECT id FROM bookings WHERE id = $1', [bookingBId]);
        const p = await client.query('SELECT id FROM payments WHERE booking_id = $1', [bookingBId]);
        return { bookings: b.rowCount ?? 0, payments: p.rowCount ?? 0 };
      },
      appRwPool,
    );
    expect(customerARead).toEqual({ bookings: 0, payments: 0 });

    // Admin dapat membaca booking Customer B
    const adminRead = await withDbContext(
      { userId: adminUserId, role: 'admin' },
      async (client) => {
        const b = await client.query('SELECT id FROM bookings WHERE id = $1', [bookingBId]);
        return b.rowCount ?? 0;
      },
      appRwPool,
    );
    expect(adminRead).toBe(1);

    // readonly_report hanya bisa SELECT, tidak bisa INSERT
    const roRead = await readonlyPool.query('SELECT count(*)::int AS cnt FROM bookings');
    expect(roRead.rows[0]?.cnt).toBeGreaterThan(0);

    // audit_logs append-only: INSERT berhasil, UPDATE & DELETE ditolak
    const auditId = await withDbContext(
      { userId: adminUserId, role: 'admin' },
      async (client) => {
        const ins = await client.query<{ id: string }>(
          `INSERT INTO audit_logs (actor_id, actor_role, action, entity, entity_id, after_data)
           VALUES ($1, 'admin', 'TEST_CREATE', 'bookings', $2, '{"ok":true}'::jsonb)
           RETURNING id`,
          [adminUserId, bookingBId],
        );
        return ins.rows[0]!.id;
      },
      appRwPool,
    );

    // Ditolak untuk app_rw (permission revoked)
    await expect(
      withDbContext(
        { userId: adminUserId, role: 'admin' },
        async (client) => {
          await client.query("UPDATE audit_logs SET action = 'TAMPERED' WHERE id = $1", [auditId]);
        },
        appRwPool,
      ),
    ).rejects.toMatchObject({ code: '42501' });

    await expect(
      withDbContext(
        { userId: adminUserId, role: 'admin' },
        async (client) => {
          await client.query('DELETE FROM audit_logs WHERE id = $1', [auditId]);
        },
        appRwPool,
      ),
    ).rejects.toMatchObject({ code: '42501' });

    // Ditolak juga untuk admin/superuser lewat trigger append-only
    await expect(
      adminPool.query("UPDATE audit_logs SET action = 'TAMPERED' WHERE id = $1", [auditId]),
    ).rejects.toMatchObject({ code: '42501' });

    await expect(
      adminPool.query('DELETE FROM audit_logs WHERE id = $1', [auditId]),
    ).rejects.toMatchObject({ code: '42501' });
  });
});
