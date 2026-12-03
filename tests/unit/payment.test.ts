import { createHash } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import type { BookingStatus, PaymentRecordStatus, PaymentStatus, PaymentType } from '@/db/types';
import {
  ManualTransferProvider,
  MidtransProvider,
  MockProvider,
  resolvePaymentProvider,
  signMockWebhookPayload,
} from '@/modules/payment/provider';
import { runPaymentReconciliationJob } from '@/modules/payment/reconciliation';
import { detectTransferProofMimeType, submitManualTransferProof } from '@/modules/payment/service';
import { processPaymentWebhook } from '@/modules/payment/webhook';

vi.mock('@/modules/venue/service', () => ({
  getVenueSettings: vi.fn().mockResolvedValue({
    id: 1,
    name: 'SOB.7 Mini Soccer',
    address: 'Jl. Contoh',
    description: null,
    lat: null,
    lng: null,
    mapUrl: null,
    photos: [],
    facilities: [],
    whatsappNumber: '6281234567890',
    timezone: 'Asia/Jakarta',
    dpMode: 'PERCENT',
    dpMinPercent: 30,
    dpMinAmount: 100000,
    settlementDeadlineHours: 2,
    holdMinutes: 15,
    minBookingHours: 1,
    maxBookingHours: 4,
    maxAdvanceDays: 30,
    policyVersion: '2026-01',
    isActive: true,
    updatedAt: new Date().toISOString(),
  }),
}));

interface InMemoryPayment {
  id: string;
  booking_id: string;
  type: PaymentType;
  method: 'online' | 'cash';
  provider: string;
  provider_ref: string;
  amount: number;
  status: PaymentRecordStatus;
  paid_at: Date | null;
  raw_payload: unknown;
}

interface InMemoryBooking {
  id: string;
  code: string;
  status: BookingStatus;
  total_amount: number;
  paid_amount: number;
  payment_status: PaymentStatus;
  expires_at: Date | null;
  needs_admin_review: boolean;
  review_note: string | null;
  version: number;
}

function createInMemoryPaymentPool(
  initialBooking: InMemoryBooking,
  initialPayments: InMemoryPayment[],
  initialWaterCartons = 20,
) {
  const bookings = new Map<string, InMemoryBooking>([[initialBooking.id, { ...initialBooking }]]);
  const payments = new Map<string, InMemoryPayment>(initialPayments.map((p) => [p.id, { ...p }]));
  const waterStock = { currentCartons: initialWaterCartons };
  const waterMovements: Array<{
    id: string;
    bookingId: string;
    actualCartons: number;
    requestedCartons: number;
  }> = [];
  const webhookEvents = new Map<
    string,
    { id: string; provider: string; event_id: string; processed_at: Date | null }
  >();
  const statusHistory: Array<{
    bookingId: string;
    from: BookingStatus | null;
    to: BookingStatus;
    reason: string | null;
  }> = [];
  const auditLogs: Array<{
    action: string;
    entity: string;
    entityId: string | null;
    afterData: unknown;
  }> = [];

  const query = async <T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> => {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (
      normalized === 'BEGIN' ||
      normalized === 'COMMIT' ||
      normalized === 'ROLLBACK' ||
      normalized.startsWith("SELECT set_config('app.current_user_id'")
    ) {
      return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
    }

    if (normalized.startsWith('INSERT INTO webhook_events')) {
      const [provider, eventId] = params as [string, string];
      if (webhookEvents.has(eventId)) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      const id = `wh-${webhookEvents.size + 1}`;
      webhookEvents.set(eventId, { id, provider, event_id: eventId, processed_at: null });
      return { rows: [{ id }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    if (normalized.startsWith('UPDATE webhook_events SET processed_at')) {
      const [id] = params as [string];
      for (const evt of webhookEvents.values()) {
        if (evt.id === id) evt.processed_at = new Date();
      }
      return { rows: [], rowCount: 1 } as unknown as QueryResult<T>;
    }

    if (normalized.includes('FROM payments WHERE provider_ref = $1')) {
      const [providerRef] = params as [string];
      const found = Array.from(payments.values()).find((p) => p.provider_ref === providerRef);
      return {
        rows: (found ? [found] : []) as unknown as T[],
        rowCount: found ? 1 : 0,
      } as QueryResult<T>;
    }

    if (normalized.includes("FROM payments WHERE method = 'online'")) {
      const [provider] = params as [string];
      const matched = Array.from(payments.values()).filter(
        (p) => p.method === 'online' && p.provider === provider,
      );
      return {
        rows: matched as unknown as T[],
        rowCount: matched.length,
      } as QueryResult<T>;
    }

    if (normalized.includes('FROM bookings WHERE id = $1')) {
      const [bookingId] = params as [string];
      const b = bookings.get(bookingId);
      return {
        rows: (b ? [b] : []) as unknown as T[],
        rowCount: b ? 1 : 0,
      } as QueryResult<T>;
    }

    if (normalized.startsWith("UPDATE payments SET status = 'PAID'")) {
      const [rawPayload, paymentId] = params as [string, string];
      const p = payments.get(paymentId);
      if (p) {
        p.status = 'PAID';
        p.paid_at = new Date();
        p.raw_payload = JSON.parse(rawPayload);
      }
      return { rows: [], rowCount: p ? 1 : 0 } as unknown as QueryResult<T>;
    }

    if (normalized.startsWith('UPDATE payments SET status = $1')) {
      const [status, rawPayload, paymentId] = params as [PaymentRecordStatus, string, string];
      const p = payments.get(paymentId);
      if (p) {
        p.status = status;
        p.raw_payload = JSON.parse(rawPayload);
      }
      return { rows: [], rowCount: p ? 1 : 0 } as unknown as QueryResult<T>;
    }

    if (
      normalized.startsWith(
        "UPDATE bookings SET paid_amount = $1, payment_status = $2, status = 'CONFIRMED'",
      )
    ) {
      const [paidAmount, paymentStatus, bookingId] = params as [number, PaymentStatus, string];
      const b = bookings.get(bookingId);
      if (b) {
        b.paid_amount = paidAmount;
        b.payment_status = paymentStatus;
        b.status = 'CONFIRMED';
        b.expires_at = null;
        b.version += 1;
      }
      return { rows: [], rowCount: b ? 1 : 0 } as unknown as QueryResult<T>;
    }

    if (
      normalized.startsWith(
        'UPDATE bookings SET paid_amount = $1, payment_status = $2, needs_admin_review = true',
      )
    ) {
      const [paidAmount, paymentStatus, reviewNote, bookingId] = params as [
        number,
        PaymentStatus,
        string,
        string,
      ];
      const b = bookings.get(bookingId);
      if (b) {
        b.paid_amount = paidAmount;
        b.payment_status = paymentStatus;
        b.needs_admin_review = true;
        b.review_note = reviewNote;
        b.version += 1;
      }
      return { rows: [], rowCount: b ? 1 : 0 } as unknown as QueryResult<T>;
    }

    if (
      normalized.startsWith('UPDATE bookings SET paid_amount = $1, payment_status = $2, version')
    ) {
      const [paidAmount, paymentStatus, bookingId] = params as [number, PaymentStatus, string];
      const b = bookings.get(bookingId);
      if (b) {
        b.paid_amount = paidAmount;
        b.payment_status = paymentStatus;
        b.version += 1;
      }
      return { rows: [], rowCount: b ? 1 : 0 } as unknown as QueryResult<T>;
    }

    if (normalized.startsWith('UPDATE bookings SET needs_admin_review = true')) {
      const [note, bookingId] = params as [string, string];
      const b = bookings.get(bookingId);
      if (b) {
        b.needs_admin_review = true;
        b.review_note = note;
        b.version += 1;
      }
      return { rows: [], rowCount: b ? 1 : 0 } as unknown as QueryResult<T>;
    }

    if (
      normalized.startsWith(
        'UPDATE bookings SET status = $1, expires_at = now(), version = version + 1',
      )
    ) {
      const [status, bookingId] = params as [BookingStatus, string];
      const b = bookings.get(bookingId);
      if (b) {
        b.status = status;
        b.expires_at = new Date();
        b.version += 1;
      }
      return { rows: [], rowCount: b ? 1 : 0 } as unknown as QueryResult<T>;
    }

    if (normalized.startsWith('INSERT INTO booking_status_history')) {
      if (normalized.includes('VALUES ($1, $2, $2')) {
        const [bookingId, status] = params as [string, BookingStatus];
        statusHistory.push({
          bookingId,
          from: status,
          to: status,
          reason: 'LATE_PAYMENT_NEEDS_REVIEW',
        });
      } else if (params.length === 3) {
        const [bookingId, toStatus, reason] = params as [string, BookingStatus, string];
        statusHistory.push({
          bookingId,
          from: 'PENDING_PAYMENT',
          to: toStatus,
          reason,
        });
      } else {
        const [bookingId] = params as [string];
        statusHistory.push({
          bookingId,
          from: 'PENDING_PAYMENT',
          to: 'CONFIRMED',
          reason: 'PAYMENT_CONFIRMED',
        });
      }
      return { rows: [], rowCount: 1 } as unknown as QueryResult<T>;
    }

    if (normalized.startsWith('INSERT INTO audit_logs')) {
      const [, , action, entity, entityId, , afterJson] = params as [
        string | null,
        string,
        string,
        string,
        string | null,
        string | null,
        string | null,
      ];
      const auditId = `audit-${auditLogs.length + 1}`;
      auditLogs.push({
        action,
        entity,
        entityId,
        afterData: afterJson ? JSON.parse(afterJson) : null,
      });
      return { rows: [{ id: auditId }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    if (
      normalized.includes(
        "FROM water_stock_movements WHERE booking_id = $1 AND movement_type = 'BOOKING_DEDUCTION'",
      )
    ) {
      const [bookingId] = params as [string];
      const existing = waterMovements.find((m) => m.bookingId === bookingId);
      return {
        rows: (existing ? [{ id: existing.id }] : []) as unknown as T[],
        rowCount: existing ? 1 : 0,
      } as QueryResult<T>;
    }

    if (normalized.startsWith('INSERT INTO water_stock_state')) {
      return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
    }

    if (
      normalized.includes('SELECT current_cartons FROM water_stock_state WHERE id = 1 FOR UPDATE')
    ) {
      return {
        rows: [{ current_cartons: waterStock.currentCartons }] as unknown as T[],
        rowCount: 1,
      } as QueryResult<T>;
    }

    if (normalized.startsWith('UPDATE water_stock_state SET current_cartons = $1')) {
      const [nextCartons] = params as [number];
      waterStock.currentCartons = nextCartons;
      return { rows: [], rowCount: 1 } as unknown as QueryResult<T>;
    }

    if (normalized.startsWith('INSERT INTO water_stock_movements')) {
      const [, bookingId, , , requestedCartons, actualCartons] = params as [
        string,
        string,
        string,
        number,
        number,
        number,
      ];
      if (waterMovements.some((m) => m.bookingId === bookingId)) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      const id = `wm-${waterMovements.length + 1}`;
      waterMovements.push({ id, bookingId, requestedCartons, actualCartons });
      return { rows: [{ id }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    throw new Error(`Unexpected SQL in mock pool: ${normalized}`);
  };

  const client = {
    query,
    release: vi.fn(),
  } as unknown as PoolClient;

  const pool = {
    connect: vi.fn().mockResolvedValue(client),
  } as unknown as Pool;

  return {
    pool,
    bookings,
    payments,
    webhookEvents,
    statusHistory,
    auditLogs,
    waterStock,
    waterMovements,
  };
}

describe('Phase 6 Payment providers', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('falls back to MockProvider when sandbox keys are absent outside production', () => {
    delete process.env.MIDTRANS_SERVER_KEY;
    delete process.env.MIDTRANS_CLIENT_KEY;
    const provider = resolvePaymentProvider({ NODE_ENV: 'development' });
    expect(provider.name).toBe('mock');
  });

  it('rejects MockProvider in production mode', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => new MockProvider('secret')).toThrow(/production/i);
    vi.unstubAllEnvs();
  });

  it('rejects MidtransProvider non-sandbox (production) keys and accepts SB-Mid- sandbox keys', () => {
    expect(() => new MidtransProvider('Mid-server-prod-key', 'Mid-client-prod-key')).toThrow(
      /sandbox/i,
    );

    const sandbox = new MidtransProvider('SB-Mid-server-test-123', 'SB-Mid-client-test-123');
    expect(sandbox.name).toBe('midtrans');
  });

  it('verifies Midtrans SHA-512 webhook signature accurately', async () => {
    const serverKey = 'SB-Mid-server-secret-xyz';
    const provider = new MidtransProvider(serverKey, 'SB-Mid-client-xyz');

    const orderId = 'SOB7-DP-001';
    const statusCode = '200';
    const grossAmount = '150000';
    const signature = createHash('sha512')
      .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
      .digest('hex');

    const validBody = JSON.stringify({
      transaction_id: 'tx-mid-1',
      order_id: orderId,
      status_code: statusCode,
      gross_amount: grossAmount,
      transaction_status: 'settlement',
      signature_key: signature,
    });

    const verified = await provider.verifyWebhookSignature(new Headers(), validBody);
    expect(verified.valid).toBe(true);
    expect(verified.amount).toBe(150000);
    expect(verified.transactionStatus).toBe('PAID');

    const tamperedBody = JSON.stringify({
      transaction_id: 'tx-mid-2',
      order_id: orderId,
      status_code: statusCode,
      gross_amount: '1000',
      transaction_status: 'settlement',
      signature_key: signature,
    });
    const invalid = await provider.verifyWebhookSignature(new Headers(), tamperedBody);
    expect(invalid.valid).toBe(false);
  });
});

describe('Phase 6 Webhook processing & reconciliation', () => {
  const secret = 'test-mock-secret';

  function signBody(payload: Record<string, unknown>) {
    const rawBody = JSON.stringify(payload);
    const headers = new Headers({
      'x-mock-signature': signMockWebhookPayload(rawBody, secret),
    });
    return { rawBody, headers };
  }

  it('rejects webhook with wrong signature (401)', async () => {
    const { pool } = createInMemoryPaymentPool(
      {
        id: 'b1',
        code: 'ABCD23',
        status: 'PENDING_PAYMENT',
        total_amount: 500_000,
        paid_amount: 0,
        payment_status: 'UNPAID',
        expires_at: new Date(Date.now() + 600_000),
        needs_admin_review: false,
        review_note: null,
        version: 1,
      },
      [],
    );

    const provider = new MockProvider(secret);
    const res = await processPaymentWebhook(
      provider,
      new Headers({ 'x-mock-signature': 'deadbeef' }),
      JSON.stringify({ event_id: 'e1', order_id: 'REF1', gross_amount: 150000 }),
      {},
      pool,
    );

    expect(res.ok).toBe(false);
    expect(res.status).toBe(401);
  });

  it('processes duplicate webhooks idempotently (paidAmount incremented once)', async () => {
    const state = createInMemoryPaymentPool(
      {
        id: 'b1',
        code: 'ABCD23',
        status: 'PENDING_PAYMENT',
        total_amount: 500_000,
        paid_amount: 0,
        payment_status: 'UNPAID',
        expires_at: new Date(Date.now() + 600_000),
        needs_admin_review: false,
        review_note: null,
        version: 1,
      },
      [
        {
          id: 'p1',
          booking_id: 'b1',
          type: 'DP',
          method: 'online',
          provider: 'mock',
          provider_ref: 'REF-DP-1',
          amount: 150_000,
          status: 'PENDING',
          paid_at: null,
          raw_payload: {},
        },
      ],
    );

    const provider = new MockProvider(secret);
    const { rawBody, headers } = signBody({
      event_id: 'evt-dup-1',
      order_id: 'REF-DP-1',
      gross_amount: 150_000,
      transaction_status: 'PAID',
    });

    const first = await processPaymentWebhook(provider, headers, rawBody, {}, state.pool);
    const second = await processPaymentWebhook(provider, headers, rawBody, {}, state.pool);

    expect(first).toMatchObject({
      ok: true,
      bookingStatus: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
    });
    expect(second).toMatchObject({ ok: true, duplicate: true });
    expect(state.bookings.get('b1')?.paid_amount).toBe(150_000);
  });

  it('rejects amount mismatch (400) and flags needs_admin_review', async () => {
    const state = createInMemoryPaymentPool(
      {
        id: 'b1',
        code: 'ABCD23',
        status: 'PENDING_PAYMENT',
        total_amount: 500_000,
        paid_amount: 0,
        payment_status: 'UNPAID',
        expires_at: new Date(Date.now() + 600_000),
        needs_admin_review: false,
        review_note: null,
        version: 1,
      },
      [
        {
          id: 'p1',
          booking_id: 'b1',
          type: 'DP',
          method: 'online',
          provider: 'mock',
          provider_ref: 'REF-MISMATCH',
          amount: 150_000,
          status: 'PENDING',
          paid_at: null,
          raw_payload: {},
        },
      ],
    );

    const provider = new MockProvider(secret);
    const { rawBody, headers } = signBody({
      event_id: 'evt-mismatch',
      order_id: 'REF-MISMATCH',
      gross_amount: 140_000,
      transaction_status: 'PAID',
    });

    const res = await processPaymentWebhook(provider, headers, rawBody, {}, state.pool);
    expect(res).toMatchObject({ ok: false, status: 400, code: 'AMOUNT_MISMATCH' });
    expect(state.bookings.get('b1')?.status).toBe('PENDING_PAYMENT');
    expect(state.bookings.get('b1')?.needs_admin_review).toBe(true);
    expect(state.auditLogs.some((l) => l.action === 'PAYMENT_AMOUNT_MISMATCH')).toBe(true);
  });

  it('does not confirm booking when DP is below minimum requirement', async () => {
    const state = createInMemoryPaymentPool(
      {
        id: 'b1',
        code: 'ABCD23',
        status: 'PENDING_PAYMENT',
        total_amount: 500_000, // 30% min DP = 150_000
        paid_amount: 0,
        payment_status: 'UNPAID',
        expires_at: new Date(Date.now() + 600_000),
        needs_admin_review: false,
        review_note: null,
        version: 1,
      },
      [
        {
          id: 'p1',
          booking_id: 'b1',
          type: 'DP',
          method: 'online',
          provider: 'mock',
          provider_ref: 'REF-LOW-DP',
          amount: 100_000,
          status: 'PENDING',
          paid_at: null,
          raw_payload: {},
        },
      ],
    );

    const provider = new MockProvider(secret);
    const { rawBody, headers } = signBody({
      event_id: 'evt-low-dp',
      order_id: 'REF-LOW-DP',
      gross_amount: 100_000,
      transaction_status: 'PAID',
    });

    const res = await processPaymentWebhook(provider, headers, rawBody, {}, state.pool);
    expect(res).toMatchObject({
      ok: true,
      bookingStatus: 'PENDING_PAYMENT',
      paymentStatus: 'PARTIAL',
    });
    expect(state.bookings.get('b1')?.status).toBe('PENDING_PAYMENT');
    expect(state.auditLogs.some((l) => l.action === 'DP_BELOW_MINIMUM')).toBe(true);
  });

  it('transitions booking from DP (PARTIAL/CONFIRMED) to PAID after settlement webhook', async () => {
    const state = createInMemoryPaymentPool(
      {
        id: 'b1',
        code: 'ABCD23',
        status: 'PENDING_PAYMENT',
        total_amount: 500_000,
        paid_amount: 0,
        payment_status: 'UNPAID',
        expires_at: new Date(Date.now() + 600_000),
        needs_admin_review: false,
        review_note: null,
        version: 1,
      },
      [
        {
          id: 'p1',
          booking_id: 'b1',
          type: 'DP',
          method: 'online',
          provider: 'mock',
          provider_ref: 'REF-DP',
          amount: 150_000,
          status: 'PENDING',
          paid_at: null,
          raw_payload: {},
        },
        {
          id: 'p2',
          booking_id: 'b1',
          type: 'PELUNASAN',
          method: 'online',
          provider: 'mock',
          provider_ref: 'REF-FINAL',
          amount: 350_000,
          status: 'PENDING',
          paid_at: null,
          raw_payload: {},
        },
      ],
    );

    const provider = new MockProvider(secret);
    const dpReq = signBody({
      event_id: 'evt-dp',
      order_id: 'REF-DP',
      gross_amount: 150_000,
      transaction_status: 'PAID',
    });
    const dpRes = await processPaymentWebhook(
      provider,
      dpReq.headers,
      dpReq.rawBody,
      {},
      state.pool,
    );
    expect(dpRes).toMatchObject({
      ok: true,
      bookingStatus: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
    });

    const finalReq = signBody({
      event_id: 'evt-final',
      order_id: 'REF-FINAL',
      gross_amount: 350_000,
      transaction_status: 'PAID',
    });
    const finalRes = await processPaymentWebhook(
      provider,
      finalReq.headers,
      finalReq.rawBody,
      {},
      state.pool,
    );
    expect(finalRes).toMatchObject({
      ok: true,
      bookingStatus: 'CONFIRMED',
      paymentStatus: 'PAID',
    });
    expect(state.bookings.get('b1')?.paid_amount).toBe(500_000);
  });

  it('does NOT silently confirm late payment after booking EXPIRED and flags admin review', async () => {
    const state = createInMemoryPaymentPool(
      {
        id: 'b1',
        code: 'ABCD23',
        status: 'EXPIRED',
        total_amount: 500_000,
        paid_amount: 0,
        payment_status: 'UNPAID',
        expires_at: new Date(Date.now() - 60_000),
        needs_admin_review: false,
        review_note: null,
        version: 2,
      },
      [
        {
          id: 'p1',
          booking_id: 'b1',
          type: 'DP',
          method: 'online',
          provider: 'mock',
          provider_ref: 'REF-LATE',
          amount: 150_000,
          status: 'PENDING',
          paid_at: null,
          raw_payload: {},
        },
      ],
    );

    const provider = new MockProvider(secret);
    const { rawBody, headers } = signBody({
      event_id: 'evt-late',
      order_id: 'REF-LATE',
      gross_amount: 150_000,
      transaction_status: 'PAID',
    });

    const res = await processPaymentWebhook(provider, headers, rawBody, {}, state.pool);
    expect(res).toMatchObject({
      ok: true,
      bookingStatus: 'EXPIRED',
      needsAdminReview: true,
    });
    expect(state.bookings.get('b1')?.status).toBe('EXPIRED');
    expect(state.bookings.get('b1')?.needs_admin_review).toBe(true);
    expect(state.auditLogs.some((l) => l.action === 'LATE_PAYMENT_NEEDS_REVIEW')).toBe(true);
  });

  it('logs discrepancies and flags booking during daily payment reconciliation', async () => {
    const state = createInMemoryPaymentPool(
      {
        id: 'b1',
        code: 'ABCD23',
        status: 'PENDING_PAYMENT',
        total_amount: 500_000,
        paid_amount: 0,
        payment_status: 'UNPAID',
        expires_at: new Date(Date.now() + 600_000),
        needs_admin_review: false,
        review_note: null,
        version: 1,
      },
      [
        {
          id: 'p1',
          booking_id: 'b1',
          type: 'DP',
          method: 'online',
          provider: 'mock',
          provider_ref: 'REF-RECON-1',
          amount: 150_000,
          status: 'PENDING',
          paid_at: null,
          raw_payload: {},
        },
      ],
    );

    const provider = new MockProvider(secret, async (providerRef) => ({
      providerRef,
      status: 'PAID',
      amount: 150_000,
      rawPayload: { simulatedMismatch: true },
    }));

    const result = await runPaymentReconciliationJob(provider, state.pool);
    expect(result.checked).toBe(1);
    expect(result.mismatches).toHaveLength(1);
    expect(result.mismatches[0]).toMatchObject({
      providerRef: 'REF-RECON-1',
      localStatus: 'PENDING',
      providerStatus: 'PAID',
    });
    expect(state.bookings.get('b1')?.needs_admin_review).toBe(true);
    expect(state.auditLogs.some((l) => l.action === 'PAYMENT_RECONCILIATION_MISMATCH')).toBe(true);
  });

  it('releases booking slot immediately on FAILED webhook for unpaid PENDING_PAYMENT booking', async () => {
    const futureExpiry = new Date(Date.now() + 900_000);
    const state = createInMemoryPaymentPool(
      {
        id: 'b1',
        code: 'FAIL01',
        status: 'PENDING_PAYMENT',
        total_amount: 500_000,
        paid_amount: 0,
        payment_status: 'UNPAID',
        expires_at: futureExpiry,
        needs_admin_review: false,
        review_note: null,
        version: 1,
      },
      [
        {
          id: 'p1',
          booking_id: 'b1',
          type: 'DP',
          method: 'online',
          provider: 'mock',
          provider_ref: 'REF-FAIL-1',
          amount: 150_000,
          status: 'PENDING',
          paid_at: null,
          raw_payload: {},
        },
      ],
    );

    const provider = new MockProvider(secret);
    const { rawBody, headers } = signBody({
      event_id: 'evt-fail-1',
      order_id: 'REF-FAIL-1',
      gross_amount: 150_000,
      transaction_status: 'FAILED',
    });

    const res = await processPaymentWebhook(provider, headers, rawBody, {}, state.pool);
    expect(res).toMatchObject({
      ok: true,
      bookingStatus: 'CANCELLED',
      paymentStatus: 'UNPAID',
    });
    expect(state.bookings.get('b1')?.status).toBe('CANCELLED');
    expect(state.bookings.get('b1')?.expires_at?.getTime() ?? Infinity).toBeLessThanOrEqual(
      Date.now() + 2000,
    );
    expect(state.payments.get('p1')?.status).toBe('FAILED');
    expect(state.statusHistory).toContainEqual({
      bookingId: 'b1',
      from: 'PENDING_PAYMENT',
      to: 'CANCELLED',
      reason: 'PAYMENT_FAILED',
    });
  });

  it('releases booking slot immediately on EXPIRED webhook for unpaid PENDING_PAYMENT booking', async () => {
    const futureExpiry = new Date(Date.now() + 900_000);
    const state = createInMemoryPaymentPool(
      {
        id: 'b1',
        code: 'EXP001',
        status: 'PENDING_PAYMENT',
        total_amount: 500_000,
        paid_amount: 0,
        payment_status: 'UNPAID',
        expires_at: futureExpiry,
        needs_admin_review: false,
        review_note: null,
        version: 1,
      },
      [
        {
          id: 'p1',
          booking_id: 'b1',
          type: 'DP',
          method: 'online',
          provider: 'mock',
          provider_ref: 'REF-EXP-1',
          amount: 150_000,
          status: 'PENDING',
          paid_at: null,
          raw_payload: {},
        },
      ],
    );

    const provider = new MockProvider(secret);
    const { rawBody, headers } = signBody({
      event_id: 'evt-exp-1',
      order_id: 'REF-EXP-1',
      gross_amount: 150_000,
      transaction_status: 'EXPIRED',
    });

    const res = await processPaymentWebhook(provider, headers, rawBody, {}, state.pool);
    expect(res).toMatchObject({
      ok: true,
      bookingStatus: 'EXPIRED',
      paymentStatus: 'UNPAID',
    });
    expect(state.bookings.get('b1')?.status).toBe('EXPIRED');
    expect(state.bookings.get('b1')?.expires_at?.getTime() ?? Infinity).toBeLessThanOrEqual(
      Date.now() + 2000,
    );
    expect(state.payments.get('p1')?.status).toBe('EXPIRED');
    expect(state.statusHistory).toContainEqual({
      bookingId: 'b1',
      from: 'PENDING_PAYMENT',
      to: 'EXPIRED',
      reason: 'PAYMENT_EXPIRED',
    });
  });

  it('keeps CONFIRMED booking active when a PELUNASAN QRIS payment fails', async () => {
    const state = createInMemoryPaymentPool(
      {
        id: 'b1',
        code: 'PLN001',
        status: 'CONFIRMED',
        total_amount: 500_000,
        paid_amount: 150_000,
        payment_status: 'PARTIAL',
        expires_at: null,
        needs_admin_review: false,
        review_note: null,
        version: 2,
      },
      [
        {
          id: 'p2',
          booking_id: 'b1',
          type: 'PELUNASAN',
          method: 'online',
          provider: 'mock',
          provider_ref: 'REF-PLN-FAIL',
          amount: 350_000,
          status: 'PENDING',
          paid_at: null,
          raw_payload: {},
        },
      ],
    );

    const provider = new MockProvider(secret);
    const { rawBody, headers } = signBody({
      event_id: 'evt-pln-fail',
      order_id: 'REF-PLN-FAIL',
      gross_amount: 350_000,
      transaction_status: 'FAILED',
    });

    const res = await processPaymentWebhook(provider, headers, rawBody, {}, state.pool);
    expect(res).toMatchObject({
      ok: true,
      bookingStatus: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
    });
    expect(state.bookings.get('b1')?.status).toBe('CONFIRMED');
    expect(state.payments.get('p2')?.status).toBe('FAILED');
  });
});

describe('Manual Bank Transfer & Upload Bukti Transfer', () => {
  const customerActor = {
    id: 'cust-manual-1',
    phone: '+6281200000001',
    name: 'Pelanggan Transfer',
    address: null,
    role: 'customer' as const,
    mustChangePassword: false,
    status: 'ACTIVE' as const,
  };

  it('creates manual_transfer charge with local transfer checkout URL and preserves expiry', async () => {
    const provider = new ManualTransferProvider();
    expect(provider.name).toBe('manual_transfer');

    const expiresAt = new Date(Date.now() + 5 * 60_000);
    const charge = await provider.createCharge({
      bookingCode: 'TRF001',
      paymentId: 'pay-trf-1',
      providerRef: 'SOB7-TRF001-0001',
      type: 'DP',
      amount: 150_000,
      customerName: 'Tim Garuda',
      customerPhone: '081234567890',
      expiresAt,
    });

    expect(charge.provider).toBe('manual_transfer');
    expect(charge.paymentUrl).toBe('/booking/TRF001/bayar');
    expect(charge.expiresAt.getTime()).toBe(expiresAt.getTime());
    expect(charge.providerRef).toBe('SOB7-TRF001-0001');
  });

  it('detects magic bytes for PNG and JPEG (photos/screenshots) while rejecting PDF, WEBP, and invalid payloads', () => {
    expect(
      detectTransferProofMimeType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBe('image/png');
    expect(detectTransferProofMimeType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      'image/jpeg',
    );
    expect(
      detectTransferProofMimeType(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]),
      ),
    ).toBeNull();
    expect(detectTransferProofMimeType(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBeNull();
    expect(detectTransferProofMimeType(new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0x3e]))).toBeNull();
  });

  it('freezes PENDING_PAYMENT hold expiry and sets needs_admin_review when valid proof is uploaded', async () => {
    const bookingState = {
      id: 'bk-trf-1',
      code: 'TRF777',
      status: 'PENDING_PAYMENT' as BookingStatus,
      expires_at: new Date('2026-12-01T08:05:00Z') as Date | null,
      needs_admin_review: false,
      review_note: null as string | null,
      version: 1,
    };
    const paymentState = {
      id: 'pay-trf-1',
      booking_id: 'bk-trf-1',
      amount: 150_000,
      type: 'DP' as PaymentType,
      status: 'PENDING' as PaymentRecordStatus,
      provider: 'manual_transfer',
      proof_submitted_at: null as Date | null,
      proof_sender_name: null as string | null,
      expires_at: new Date('2026-12-01T08:05:00Z') as Date | null,
    };

    const query = async <T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params: unknown[] = [],
    ): Promise<QueryResult<T>> => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (
        norm === 'BEGIN' ||
        norm === 'COMMIT' ||
        norm === 'ROLLBACK' ||
        norm.startsWith("SELECT set_config('app.current_user_id'")
      ) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      if (norm.includes('FROM bookings WHERE upper(code) = upper($1) FOR UPDATE')) {
        return { rows: [bookingState] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }
      if (norm.includes('FROM payments WHERE id = $1 AND booking_id = $2 FOR UPDATE')) {
        return { rows: [paymentState] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }
      if (norm.startsWith('UPDATE payments SET provider =')) {
        paymentState.proof_submitted_at = new Date(params[1] as string);
        paymentState.proof_sender_name = params[2] as string | null;
        paymentState.expires_at = null;
        return { rows: [], rowCount: 1 } as unknown as QueryResult<T>;
      }
      if (norm.startsWith('UPDATE bookings SET expires_at = CASE WHEN status')) {
        bookingState.expires_at = null;
        bookingState.needs_admin_review = true;
        bookingState.review_note = params[1] as string;
        return { rows: [], rowCount: 1 } as unknown as QueryResult<T>;
      }
      if (norm.startsWith('INSERT INTO audit_logs')) {
        return { rows: [{ id: 'audit-trf-1' }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }
      throw new Error(`Unexpected SQL in manual proof test pool: ${norm}`);
    };

    const client = { query, release: vi.fn() } as unknown as PoolClient;
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;

    const invalid = await submitManualTransferProof(
      customerActor,
      {
        bookingCode: 'TRF777',
        paymentId: 'pay-trf-1',
        fileName: 'fake.png',
        fileBytes: new Uint8Array([1, 2, 3, 4]),
      },
      {},
      { pool, now: new Date('2026-12-01T08:02:00Z') },
    );
    expect(invalid).toMatchObject({ ok: false, status: 400 });

    const valid = await submitManualTransferProof(
      customerActor,
      {
        bookingCode: 'TRF777',
        paymentId: 'pay-trf-1',
        senderName: 'Budi BCA',
        notes: 'Sudah transfer DP',
        fileName: 'bukti-bca.png',
        fileBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
      },
      {},
      { pool, now: new Date('2026-12-01T08:02:00Z') },
    );

    expect(valid).toMatchObject({
      ok: true,
      paymentId: 'pay-trf-1',
      bookingCode: 'TRF777',
      proofViewUrl: '/api/payments/pay-trf-1/proof',
    });
    expect(bookingState.expires_at).toBeNull();
    expect(bookingState.needs_admin_review).toBe(true);
    expect(paymentState.expires_at).toBeNull();
    expect(paymentState.proof_sender_name).toBe('Budi BCA');
  });

  it('creates replacement PENDING payment automatically when re-uploading proof after admin rejection', async () => {
    const bookingState = {
      id: 'bk-reup-1',
      code: 'REUP01',
      status: 'PENDING_PAYMENT' as BookingStatus,
      total_amount: 500_000,
      paid_amount: 0,
      planned_pay_amount: 150_000,
      customer_name: 'Tim Upload Ulang',
      customer_phone: '+6281200000001',
      expires_at: new Date('2026-12-01T08:05:00Z') as Date | null,
      needs_admin_review: false,
      review_note: 'Bukti transfer ditolak: Nominal kurang',
      version: 2,
    };
    const insertedPayments: Array<{ id: string; amount: number; type: string }> = [];

    const query = async <T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params: unknown[] = [],
    ): Promise<QueryResult<T>> => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (
        norm === 'BEGIN' ||
        norm === 'COMMIT' ||
        norm === 'ROLLBACK' ||
        norm.startsWith("SELECT set_config('app.current_user_id'")
      ) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      if (norm.includes('FROM bookings WHERE upper(code) = upper($1) FOR UPDATE')) {
        return { rows: [bookingState] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }
      if (norm.includes("FROM payments WHERE booking_id = $1 AND status = 'PENDING'")) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      if (norm.startsWith('INSERT INTO payments')) {
        const created = {
          id: 'pay-reup-2',
          amount: params[4] as number,
          type: params[1] as PaymentType,
          status: 'PENDING' as PaymentRecordStatus,
        };
        insertedPayments.push(created);
        return { rows: [created] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }
      if (norm.startsWith('UPDATE bookings SET expires_at = CASE WHEN status')) {
        bookingState.expires_at = null;
        bookingState.needs_admin_review = true;
        bookingState.review_note = params[1] as string;
        return { rows: [], rowCount: 1 } as unknown as QueryResult<T>;
      }
      if (norm.startsWith('INSERT INTO audit_logs')) {
        return { rows: [{ id: 'audit-reup-1' }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }
      throw new Error(`Unexpected SQL in reupload test pool: ${norm}`);
    };

    const client = { query, release: vi.fn() } as unknown as PoolClient;
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;

    const reuploaded = await submitManualTransferProof(
      customerActor,
      {
        bookingCode: 'REUP01',
        senderName: 'Budi BCA',
        notes: 'Upload ulang bukti yang jelas',
        fileName: 'bukti-baru.png',
        fileBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
      },
      {},
      { pool, now: new Date('2026-12-01T08:02:00Z') },
    );

    expect(reuploaded).toMatchObject({
      ok: true,
      paymentId: 'pay-reup-2',
      bookingCode: 'REUP01',
      proofViewUrl: '/api/payments/pay-reup-2/proof',
    });
    expect(insertedPayments).toHaveLength(1);
    expect(insertedPayments[0]?.amount).toBe(150_000);
    expect(bookingState.needs_admin_review).toBe(true);
    expect(bookingState.expires_at).toBeNull();
  });
});
