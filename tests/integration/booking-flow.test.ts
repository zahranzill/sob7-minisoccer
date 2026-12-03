import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Pool } from 'pg';
import { createPool } from '@/db/pool';
import { getMigrationConnectionString, resetDatabase, runMigrations } from '@/db/migrate';
import { seedDatabase } from '@/db/seed';
import type { AuthUser } from '@/modules/auth/session';
import { createCustomerBooking } from '@/modules/booking/service';
import { fetchPublicOccupancies, jakartaDateHourToDate } from '@/modules/booking/schedule';

function buildRoleUrl(adminUrl: string, user: string, password: string): string {
  const parsed = new URL(adminUrl);
  parsed.username = user;
  parsed.password = password;
  return parsed.toString();
}

describe('Phase 5 Customer Booking Flow (real PostgreSQL)', () => {
  let adminUrl: string;
  let adminPool: Pool;
  let appRwPool: Pool;
  let customerA: AuthUser;
  let customerB: AuthUser;

  beforeAll(async () => {
    adminUrl = getMigrationConnectionString();
    await resetDatabase(adminUrl);
    await runMigrations(adminUrl);
    await seedDatabase(adminUrl);

    adminPool = createPool(adminUrl);
    appRwPool = createPool(buildRoleUrl(adminUrl, 'app_rw', 'sob7_app_rw_dev_password'), {
      max: 10,
    });

    const res = await adminPool.query<{ id: string; phone: string; name: string }>(
      `SELECT id, phone, name FROM users WHERE role = 'customer' ORDER BY phone`,
    );
    const a = res.rows[0]!;
    const b = res.rows[1]!;

    customerA = {
      id: a.id,
      phone: a.phone,
      name: a.name,
      address: null,
      role: 'customer',
      mustChangePassword: false,
      status: 'ACTIVE',
    };
    customerB = {
      id: b.id,
      phone: b.phone,
      name: b.name,
      address: null,
      role: 'customer',
      mustChangePassword: false,
      status: 'ACTIVE',
    };
  }, 30_000);

  afterAll(async () => {
    await appRwPool?.end();
    await adminPool?.end();
  });

  it('allows only one of two competing customers for the same slot and returns suggestions to the loser', async () => {
    const now = new Date('2026-12-01T08:00:00+07:00');
    const payload = {
      date: '2026-12-10',
      startHour: 15,
      hours: 2,
      paymentChoice: 'DP' as const,
      acceptNoRefundPolicy: true as const,
    };

    const [resA, resB] = await Promise.all([
      createCustomerBooking(
        customerA,
        payload,
        { ipAddress: '127.0.0.1' },
        { pool: appRwPool, now },
      ),
      createCustomerBooking(
        customerB,
        payload,
        { ipAddress: '127.0.0.2' },
        { pool: appRwPool, now },
      ),
    ]);

    const successes = [resA, resB].filter((r) => r.ok);
    const failures = [resA, resB].filter((r) => !r.ok);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    const loser = failures[0]!;
    if (!loser.ok) {
      expect(loser.status).toBe(409);
      expect(loser.code).toBe('SLOT_TAKEN');
      expect(loser.suggestions?.length).toBeGreaterThan(0);
    }
  });

  it('releases slot automatically inside createCustomerBooking when previous hold has expired', async () => {
    const now = new Date('2026-12-01T08:00:00+07:00');

    const first = await createCustomerBooking(
      customerA,
      {
        date: '2026-12-11',
        startHour: 10,
        hours: 1,
        paymentChoice: 'FULL',
        acceptNoRefundPolicy: true,
      },
      { ipAddress: '127.0.0.1' },
      { pool: appRwPool, now },
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    // Simulasikan expires_at sudah lewat di DB tanpa menunggu worker pg-boss
    await adminPool.query(
      `UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = $1`,
      [first.booking.id],
    );

    // Fungsi publik tidak lagi menganggap slot ditahan
    const occ = await fetchPublicOccupancies(
      jakartaDateHourToDate('2026-12-11', 0),
      jakartaDateHourToDate('2026-12-11', 24),
      appRwPool,
    );
    expect(
      occ.some((o) => o.startAt.getTime() === new Date('2026-12-11T10:00:00+07:00').getTime()),
    ).toBe(false);

    // Pelanggan B langsung bisa mengambil slot yang sama karena transaksi createBooking membersihkan hold kedaluwarsa
    const second = await createCustomerBooking(
      customerB,
      {
        date: '2026-12-11',
        startHour: 10,
        hours: 1,
        paymentChoice: 'DP',
        acceptNoRefundPolicy: true,
      },
      { ipAddress: '127.0.0.2' },
      { pool: appRwPool, now },
    );
    expect(second.ok).toBe(true);

    const oldRow = await adminPool.query<{ status: string }>(
      'SELECT status::text FROM bookings WHERE id = $1',
      [first.booking.id],
    );
    expect(oldRow.rows[0]?.status).toBe('EXPIRED');
  });
});
