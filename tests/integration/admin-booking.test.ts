import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Pool } from 'pg';
import { createPool } from '@/db/pool';
import { getMigrationConnectionString, resetDatabase, runMigrations } from '@/db/migrate';
import { seedDatabase } from '@/db/seed';
import type { AuthUser } from '@/modules/auth/session';
import {
  cancelBookingByAdmin,
  checkInBooking,
  createBlackoutSlot,
  createWalkinBooking,
  getAdminBookingDetail,
  recordCashPayment,
  settleCashAndCheckIn,
} from '@/modules/admin/booking-service';
import { createCustomerBooking } from '@/modules/booking/service';
import { jakartaDateHourToDate } from '@/modules/booking/schedule';
import { updateDpAndBookingSettings } from '@/modules/venue/service';

function buildRoleUrl(adminUrl: string, user: string, password: string): string {
  const parsed = new URL(adminUrl);
  parsed.username = user;
  parsed.password = password;
  return parsed.toString();
}

describe('Phase 7 Admin Back-Office & Blackouts (real PostgreSQL)', () => {
  let adminUrl: string;
  let adminPool: Pool;
  let appRwPool: Pool;
  let adminActor: AuthUser;
  let customerActor: AuthUser;

  beforeAll(async () => {
    adminUrl = getMigrationConnectionString();
    await resetDatabase(adminUrl);
    await runMigrations(adminUrl);
    await seedDatabase(adminUrl);

    adminPool = createPool(adminUrl);
    appRwPool = createPool(buildRoleUrl(adminUrl, 'app_rw', 'sob7_app_rw_dev_password'), {
      max: 10,
    });

    const usersRes = await adminPool.query<{
      id: string;
      phone: string;
      name: string;
      role: 'admin' | 'customer';
    }>(
      `SELECT id, phone, name, role FROM users WHERE role IN ('admin', 'customer') ORDER BY phone`,
    );

    const adm = usersRes.rows.find((u) => u.role === 'admin')!;
    const cust = usersRes.rows.find((u) => u.role === 'customer')!;

    adminActor = {
      id: adm.id,
      phone: adm.phone,
      name: adm.name,
      address: null,
      role: 'admin',
      mustChangePassword: false,
      status: 'ACTIVE',
    };

    customerActor = {
      id: cust.id,
      phone: cust.phone,
      name: cust.name,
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

  it('creates walk-in booking, records cash payment with received_by, settles and checks in', async () => {
    const targetDate = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10);

    const walkin = await createWalkinBooking(
      adminActor,
      {
        date: targetDate,
        startHour: 9,
        hours: 2,
        customerName: 'Tamu Walk-in Pagi',
        customerPhone: '081355556666',
        paymentChoice: 'DP',
      },
      {},
      { pool: appRwPool },
    );

    expect(walkin.ok).toBe(true);
    if (!walkin.ok) return;
    expect(walkin.data.source).toBe('offline');
    expect(walkin.data.userId).toBeNull();
    expect(walkin.data.paymentStatus).toBe('PARTIAL');

    const cashPay = await recordCashPayment(
      adminActor,
      {
        bookingCode: walkin.data.code,
        markFull: true,
        notes: 'Pelunasan kasir',
      },
      {},
      appRwPool,
    );
    expect(cashPay.ok).toBe(true);
    if (!cashPay.ok) return;
    expect(cashPay.data.booking.paymentStatus).toBe('PAID');

    const checkedIn = await checkInBooking(adminActor, walkin.data.code, {}, appRwPool);
    expect(checkedIn.ok).toBe(true);
    if (!checkedIn.ok) return;
    expect(checkedIn.data.status).toBe('CHECKED_IN');

    const detail = await getAdminBookingDetail(adminActor, walkin.data.code, appRwPool);
    expect(detail.ok).toBe(true);
    if (!detail.ok || !detail.data) return;
    expect(detail.data.payments.every((p) => p.receivedBy === adminActor.id)).toBe(true);
    expect(detail.data.statusHistory.length).toBeGreaterThanOrEqual(2);
  });

  it('supports settleCashAndCheckIn with remaining balance and admin cancel without refund', async () => {
    const targetDate = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);

    const walkinA = await createWalkinBooking(
      adminActor,
      {
        date: targetDate,
        startHour: 11,
        hours: 1,
        customerName: 'Tim Checkin Sisa',
        customerPhone: '081388887777',
        paymentChoice: 'DP',
      },
      {},
      { pool: appRwPool },
    );
    expect(walkinA.ok).toBe(true);
    if (!walkinA.ok) return;

    const settled = await settleCashAndCheckIn(
      adminActor,
      walkinA.data.code,
      walkinA.data.remainingAmount,
      {},
      appRwPool,
    );
    expect(settled.ok).toBe(true);
    if (!settled.ok) return;
    expect(settled.data.status).toBe('CHECKED_IN');
    expect(settled.data.paymentStatus).toBe('PAID');

    const walkinCancel = await createWalkinBooking(
      adminActor,
      {
        date: targetDate,
        startHour: 14,
        hours: 1,
        customerName: 'Tim Batal Tanpa Refund',
        customerPhone: '081399990000',
        paymentChoice: 'DP',
      },
      {},
      { pool: appRwPool },
    );
    expect(walkinCancel.ok).toBe(true);
    if (!walkinCancel.ok) return;

    const cancelled = await cancelBookingByAdmin(
      adminActor,
      {
        bookingCode: walkinCancel.data.code,
        reason: 'Batal oleh pemesan',
        confirmNoRefund: true,
      },
      {},
      appRwPool,
    );
    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) return;
    expect(cancelled.data.status).toBe('CANCELLED');
    expect(cancelled.data.paidAmount).toBe(walkinCancel.data.paidAmount);

    // Slot 14:00 kembali tersedia setelah CANCELLED
    const rebook = await createCustomerBooking(
      customerActor,
      {
        date: targetDate,
        startHour: 14,
        hours: 1,
        paymentChoice: 'DP',
        acceptNoRefundPolicy: true,
      },
      {},
      { pool: appRwPool },
    );
    expect(rebook.ok).toBe(true);
  });

  it('blocks new bookings when slot is blacked out and enforces owner-only restriction', async () => {
    const targetDate = new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10);

    const blackout = await createBlackoutSlot(
      adminActor,
      {
        date: targetDate,
        startHour: 16,
        hours: 2,
        reason: 'Maintenance rumput sintetis',
      },
      {},
      appRwPool,
    );
    expect(blackout.ok).toBe(true);

    const blockedCustomerBooking = await createCustomerBooking(
      customerActor,
      {
        date: targetDate,
        startHour: 16,
        hours: 1,
        paymentChoice: 'FULL',
        acceptNoRefundPolicy: true,
      },
      {},
      { pool: appRwPool },
    );
    expect(blockedCustomerBooking).toMatchObject({ ok: false, code: 'RULE_VIOLATION' });

    const blockedWalkin = await createWalkinBooking(
      adminActor,
      {
        date: targetDate,
        startHour: 17,
        hours: 1,
        customerName: 'Tim Ditolak Blackout',
        customerPhone: '081211112222',
        paymentChoice: 'FULL',
      },
      {},
      { pool: appRwPool },
    );
    expect(blockedWalkin).toMatchObject({ ok: false, code: 'SLOT_BLACKED_OUT' });

    const ownerOnlyDenied = await updateDpAndBookingSettings(
      adminActor,
      {
        dpMode: 'PERCENT',
        dpMinPercent: 30,
        dpMinAmount: 100000,
        settlementDeadlineHours: 2,
        holdMinutes: 15,
        minBookingHours: 1,
        maxBookingHours: 6,
        maxAdvanceDays: 30,
      },
      {},
      appRwPool,
    );
    expect(ownerOnlyDenied).toMatchObject({ ok: false, status: 403 });
    expect(jakartaDateHourToDate(targetDate, 16)).toBeInstanceOf(Date);
  });
});
