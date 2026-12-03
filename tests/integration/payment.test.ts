import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Pool } from 'pg';
import { createPool } from '@/db/pool';
import { getMigrationConnectionString, resetDatabase, runMigrations } from '@/db/migrate';
import { seedDatabase } from '@/db/seed';
import type { AuthUser } from '@/modules/auth/session';
import { createCustomerBooking } from '@/modules/booking/service';
import { jakartaDateHourToDate } from '@/modules/booking/schedule';
import { MockProvider, signMockWebhookPayload } from '@/modules/payment/provider';
import { runPaymentReconciliationJob } from '@/modules/payment/reconciliation';
import { createOrGetPaymentCharge, getBookingPaymentOverview } from '@/modules/payment/service';
import { processPaymentWebhook } from '@/modules/payment/webhook';

function buildRoleUrl(adminUrl: string, user: string, password: string): string {
  const parsed = new URL(adminUrl);
  parsed.username = user;
  parsed.password = password;
  return parsed.toString();
}

describe('Phase 6 Payments, Webhooks & Reconciliation (real PostgreSQL)', () => {
  let adminUrl: string;
  let adminPool: Pool;
  let appRwPool: Pool;
  let customerA: AuthUser;
  const webhookSecret = 'integration-mock-secret';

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
      `SELECT id, phone, name FROM users WHERE role = 'customer' ORDER BY phone LIMIT 1`,
    );
    const u = res.rows[0]!;
    customerA = {
      id: u.id,
      phone: u.phone,
      name: u.name,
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

  function buildSignedHeaders(rawBody: string) {
    return new Headers({
      'x-mock-signature': signMockWebhookPayload(rawBody, webhookSecret),
    });
  }

  it('completes DP webhook -> CONFIRMED/PARTIAL -> settlement charge -> PAID', async () => {
    const provider = new MockProvider(webhookSecret);
    const targetDate = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const startAt = jakartaDateHourToDate(targetDate, 9).toISOString();
    const endAt = jakartaDateHourToDate(targetDate, 10).toISOString();

    const bookingRes = await createCustomerBooking(
      customerA,
      {
        startAt,
        endAt,
        paymentChoice: 'DP',
        policyAccepted: true,
      },
      {},
      { pool: appRwPool },
    );
    expect(bookingRes.ok).toBe(true);
    if (!bookingRes.ok) return;

    const dpCharge = await createOrGetPaymentCharge(customerA, bookingRes.booking.code, {
      provider,
      pool: appRwPool,
    });
    expect(dpCharge.ok).toBe(true);
    if (!dpCharge.ok) return;

    const wrongSigRes = await processPaymentWebhook(
      provider,
      new Headers({ 'x-mock-signature': 'invalid-sig' }),
      JSON.stringify({
        event_id: `evt-bad-${randomUUID()}`,
        order_id: dpCharge.payment.providerRef,
        gross_amount: dpCharge.payment.amount,
        transaction_status: 'PAID',
      }),
      {},
      appRwPool,
    );
    expect(wrongSigRes).toMatchObject({ ok: false, status: 401 });

    const mismatchBody = JSON.stringify({
      event_id: `evt-mismatch-${randomUUID()}`,
      order_id: dpCharge.payment.providerRef,
      gross_amount: dpCharge.payment.amount - 5000,
      transaction_status: 'PAID',
    });
    const mismatchRes = await processPaymentWebhook(
      provider,
      buildSignedHeaders(mismatchBody),
      mismatchBody,
      {},
      appRwPool,
    );
    expect(mismatchRes).toMatchObject({ ok: false, status: 400, code: 'AMOUNT_MISMATCH' });

    const dpEventId = `evt-dp-${randomUUID()}`;
    const dpBody = JSON.stringify({
      event_id: dpEventId,
      order_id: dpCharge.payment.providerRef,
      gross_amount: dpCharge.payment.amount,
      transaction_status: 'PAID',
    });
    const dpFirst = await processPaymentWebhook(
      provider,
      buildSignedHeaders(dpBody),
      dpBody,
      {},
      appRwPool,
    );
    const dpDup = await processPaymentWebhook(
      provider,
      buildSignedHeaders(dpBody),
      dpBody,
      {},
      appRwPool,
    );
    expect(dpFirst).toMatchObject({
      ok: true,
      bookingStatus: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
    });
    expect(dpDup).toMatchObject({ ok: true, duplicate: true });

    const settlementCharge = await createOrGetPaymentCharge(customerA, bookingRes.booking.code, {
      requestedType: 'PELUNASAN',
      provider,
      pool: appRwPool,
    });
    expect(settlementCharge.ok).toBe(true);
    if (!settlementCharge.ok) return;

    const finalBody = JSON.stringify({
      event_id: `evt-final-${randomUUID()}`,
      order_id: settlementCharge.payment.providerRef,
      gross_amount: settlementCharge.payment.amount,
      transaction_status: 'PAID',
    });
    const finalRes = await processPaymentWebhook(
      provider,
      buildSignedHeaders(finalBody),
      finalBody,
      {},
      appRwPool,
    );
    expect(finalRes).toMatchObject({
      ok: true,
      bookingStatus: 'CONFIRMED',
      paymentStatus: 'PAID',
    });

    const overview = await getBookingPaymentOverview(customerA, bookingRes.booking.code, appRwPool);
    expect(overview?.booking.paidAmount).toBe(overview?.booking.totalAmount);
    expect(overview?.booking.remainingAmount).toBe(0);
    expect(overview?.booking.paymentStatus).toBe('PAID');
  });

  it('keeps booking PENDING_PAYMENT when DP is below minimum, and keeps EXPIRED late payments flagged for admin review', async () => {
    const provider = new MockProvider(webhookSecret);
    const targetDate = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

    // 1) DP below minimum case
    const lowDpBooking = await createCustomerBooking(
      customerA,
      {
        startAt: jakartaDateHourToDate(targetDate, 10).toISOString(),
        endAt: jakartaDateHourToDate(targetDate, 11).toISOString(),
        paymentChoice: 'DP',
        policyAccepted: true,
      },
      {},
      { pool: appRwPool },
    );
    expect(lowDpBooking.ok).toBe(true);
    if (!lowDpBooking.ok) return;

    const lowRef = `MOCK-LOW-${randomUUID().slice(0, 8)}`;
    await adminPool.query(
      `INSERT INTO payments (booking_id, type, method, provider, provider_ref, amount, status)
       VALUES ($1, 'DP', 'online', 'mock', $2, 10000, 'PENDING')`,
      [lowDpBooking.booking.id, lowRef],
    );

    const lowBody = JSON.stringify({
      event_id: `evt-low-${randomUUID()}`,
      order_id: lowRef,
      gross_amount: 10000,
      transaction_status: 'PAID',
    });
    const lowRes = await processPaymentWebhook(
      provider,
      buildSignedHeaders(lowBody),
      lowBody,
      {},
      appRwPool,
    );
    expect(lowRes).toMatchObject({
      ok: true,
      bookingStatus: 'PENDING_PAYMENT',
      paymentStatus: 'PARTIAL',
    });

    // 2) Late payment after EXPIRED
    const expiredBooking = await createCustomerBooking(
      customerA,
      {
        startAt: jakartaDateHourToDate(targetDate, 12).toISOString(),
        endAt: jakartaDateHourToDate(targetDate, 13).toISOString(),
        paymentChoice: 'DP',
        policyAccepted: true,
      },
      {},
      { pool: appRwPool },
    );
    expect(expiredBooking.ok).toBe(true);
    if (!expiredBooking.ok) return;

    const expCharge = await createOrGetPaymentCharge(customerA, expiredBooking.booking.code, {
      provider,
      pool: appRwPool,
    });
    expect(expCharge.ok).toBe(true);
    if (!expCharge.ok) return;

    await adminPool.query(
      `UPDATE bookings SET status = 'EXPIRED', expires_at = now() - interval '5 minutes' WHERE id = $1`,
      [expiredBooking.booking.id],
    );

    const lateBody = JSON.stringify({
      event_id: `evt-late-${randomUUID()}`,
      order_id: expCharge.payment.providerRef,
      gross_amount: expCharge.payment.amount,
      transaction_status: 'PAID',
    });
    const lateRes = await processPaymentWebhook(
      provider,
      buildSignedHeaders(lateBody),
      lateBody,
      {},
      appRwPool,
    );
    expect(lateRes).toMatchObject({
      ok: true,
      bookingStatus: 'EXPIRED',
      needsAdminReview: true,
    });

    const expOverview = await getBookingPaymentOverview(
      customerA,
      expiredBooking.booking.code,
      appRwPool,
    );
    expect(expOverview?.booking.status).toBe('EXPIRED');
    expect(expOverview?.booking.needsAdminReview).toBe(true);

    // 3) Reconciliation mismatch detection
    const reconProvider = new MockProvider(webhookSecret, async (ref) => ({
      providerRef: ref,
      status: ref === lowRef ? 'PENDING' : 'PAID',
      rawPayload: { test: true },
    }));
    const recon = await runPaymentReconciliationJob(reconProvider, appRwPool);
    expect(recon.checked).toBeGreaterThanOrEqual(1);
    expect(recon.mismatches.some((m) => m.providerRef === lowRef)).toBe(true);
  });
});
