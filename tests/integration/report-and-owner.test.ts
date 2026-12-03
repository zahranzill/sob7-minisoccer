import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Pool } from 'pg';
import { createPool } from '@/db/pool';
import { getMigrationConnectionString, resetDatabase, runMigrations } from '@/db/migrate';
import { seedDatabase } from '@/db/seed';
import type { AuthUser } from '@/modules/auth/session';
import { createWalkinBooking, recordCashPayment } from '@/modules/admin/booking-service';
import {
  createStaffAccount,
  updateStaffRole,
  updateStaffStatus,
} from '@/modules/admin/staff-service';
import { createCustomerBooking } from '@/modules/booking/service';
import { MockProvider, signMockWebhookPayload } from '@/modules/payment/provider';
import { createOrGetPaymentCharge } from '@/modules/payment/service';
import { processPaymentWebhook } from '@/modules/payment/webhook';
import { buildReportCsv, buildReportXlsx } from '@/modules/report/export';
import { getOperationalReport } from '@/modules/report/service';

function buildRoleUrl(adminUrl: string, user: string, password: string): string {
  const parsed = new URL(adminUrl);
  parsed.username = user;
  parsed.password = password;
  return parsed.toString();
}

describe('Phase 8 Reports (readonly_report), Exports & Owner Accounts/Audit (real PostgreSQL)', () => {
  let adminUrl: string;
  let adminPool: Pool;
  let appRwPool: Pool;
  let readonlyPool: Pool;
  let ownerActor: AuthUser;
  let adminActor: AuthUser;
  let customerActor: AuthUser;
  const mockSecret = 'phase8-mock-secret';

  beforeAll(async () => {
    adminUrl = getMigrationConnectionString();
    await resetDatabase(adminUrl);
    await runMigrations(adminUrl);
    await seedDatabase(adminUrl);

    adminPool = createPool(adminUrl);
    appRwPool = createPool(buildRoleUrl(adminUrl, 'app_rw', 'sob7_app_rw_dev_password'), {
      max: 10,
    });
    readonlyPool = createPool(
      buildRoleUrl(adminUrl, 'readonly_report', 'sob7_readonly_dev_password'),
      { max: 10 },
    );

    const res = await adminPool.query<{
      id: string;
      phone: string;
      name: string;
      role: 'owner' | 'admin' | 'customer';
    }>(`SELECT id, phone, name, role FROM users ORDER BY phone`);

    const owner = res.rows.find((u) => u.role === 'owner')!;
    const adm = res.rows.find((u) => u.role === 'admin')!;
    const cust = res.rows.find((u) => u.role === 'customer')!;

    ownerActor = {
      id: owner.id,
      phone: owner.phone,
      name: owner.name,
      address: null,
      role: 'owner',
      mustChangePassword: false,
      status: 'ACTIVE',
    };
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
    await readonlyPool?.end();
    await appRwPool?.end();
    await adminPool?.end();
  });

  it('matches report numbers (DP, pelunasan, sisa tagihan) via readonly_report and blocks customer', async () => {
    const targetDate = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

    // 1. Booking online DP via webhook + pelunasan tunai
    const onlineBooking = await createCustomerBooking(
      customerActor,
      {
        date: targetDate,
        startHour: 9,
        hours: 1,
        paymentChoice: 'DP',
        acceptNoRefundPolicy: true,
      },
      {},
      { pool: appRwPool },
    );
    expect(onlineBooking.ok).toBe(true);
    if (!onlineBooking.ok) return;

    const provider = new MockProvider(mockSecret);
    const charge = await createOrGetPaymentCharge(customerActor, onlineBooking.booking.code, {
      provider,
      pool: appRwPool,
    });
    expect(charge.ok).toBe(true);
    if (!charge.ok) return;

    const dpAmount = charge.payment.amount;
    const rawWebhook = JSON.stringify({
      event_id: `evt-p8-${randomUUID()}`,
      order_id: charge.payment.providerRef,
      gross_amount: dpAmount,
      transaction_status: 'PAID',
    });
    await processPaymentWebhook(
      provider,
      new Headers({ 'x-mock-signature': signMockWebhookPayload(rawWebhook, mockSecret) }),
      rawWebhook,
      {},
      appRwPool,
    );

    const remainingFirst = onlineBooking.booking.totalAmount - dpAmount;
    if (remainingFirst > 0) {
      await recordCashPayment(
        adminActor,
        { bookingCode: onlineBooking.booking.code, amount: remainingFirst },
        {},
        appRwPool,
      );
    }

    // 2. Walk-in DP only (leaving sisa tagihan)
    const walkin = await createWalkinBooking(
      adminActor,
      {
        date: targetDate,
        startHour: 11,
        hours: 1,
        customerName: 'Tim Laporan Walkin',
        customerPhone: '081311119999',
        paymentChoice: 'DP',
      },
      {},
      { pool: appRwPool },
    );
    expect(walkin.ok).toBe(true);
    if (!walkin.ok) return;

    // Customer tidak boleh membuka laporan
    const deniedCust = await getOperationalReport(
      customerActor,
      { mode: 'daily', date: targetDate },
      { pool: readonlyPool },
    );
    expect(deniedCust).toMatchObject({ ok: false, status: 403 });

    // Admin dan Owner dapat membuka laporan
    const adminReport = await getOperationalReport(
      adminActor,
      { mode: 'daily', date: targetDate },
      { pool: readonlyPool },
    );
    expect(adminReport.ok).toBe(true);

    const ownerReport = await getOperationalReport(
      ownerActor,
      { mode: 'daily', date: targetDate },
      { pool: readonlyPool },
    );
    expect(ownerReport.ok).toBe(true);
    if (!ownerReport.ok) return;

    const expectedTotalPaid = onlineBooking.booking.totalAmount + walkin.data.paidAmount;
    const expectedRemaining = walkin.data.remainingAmount;

    expect(ownerReport.data.metrics.totalBookings).toBeGreaterThanOrEqual(2);
    expect(ownerReport.data.metrics.bookedHours).toBe(2);
    expect(ownerReport.data.metrics.remainingReceivable).toBe(expectedRemaining);
    expect(
      ownerReport.data.metrics.dpReceived + ownerReport.data.metrics.settlementReceived,
    ).toBeGreaterThanOrEqual(expectedTotalPaid);

    const csv = buildReportCsv(ownerReport.data);
    expect(csv).toContain(onlineBooking.booking.code);
    expect(csv).toContain(walkin.data.code);

    const xlsx = buildReportXlsx(ownerReport.data);
    expect(xlsx.subarray(0, 2).toString('utf8')).toBe('PK');

    // Pastikan role readonly_report tidak bisa menulis ke tabel bookings
    await expect(
      readonlyPool.query(`UPDATE bookings SET customer_name = 'hack' WHERE code = $1`, [
        walkin.data.code,
      ]),
    ).rejects.toThrow();
  });

  it('manages admin accounts as owner only', async () => {
    const newStaff = await createStaffAccount(
      ownerActor,
      {
        name: 'Kasir Baru Integrasi',
        phone: '081366667777',
        password: 'KasirPassword88',
        role: 'admin',
        mustChangePassword: true,
      },
      {},
      appRwPool,
    );
    expect(newStaff.ok).toBe(true);
    if (!newStaff.ok) return;

    const promoted = await updateStaffRole(
      ownerActor,
      { staffId: newStaff.data.id, role: 'owner' },
      {},
      appRwPool,
    );
    expect(promoted.ok).toBe(true);
    if (!promoted.ok) return;
    expect(promoted.data.role).toBe('owner');

    const deactivated = await updateStaffStatus(
      ownerActor,
      { staffId: newStaff.data.id, status: 'INACTIVE' },
      {},
      appRwPool,
    );
    expect(deactivated.ok).toBe(true);
    if (!deactivated.ok) return;
    expect(deactivated.data.status).toBe('INACTIVE');
  });
});
