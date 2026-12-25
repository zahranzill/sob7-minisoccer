import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import type { BookingSource, BookingStatus, PaymentStatus } from '@/db/types';
import type { AuthUser } from '@/modules/auth/session';
import { requireRole } from '@/modules/auth/guards';
import {
  cancelBookingByAdmin,
  checkInBooking,
  confirmManualTransferPayment,
  createBlackoutSlot,
  createWalkinBooking,
  getAdminDashboardSummary,
  listAdminBookings,
  listAdminCustomers,
  recordCashPayment,
  rejectManualTransferProof,
  rescheduleBookingByAdmin,
  settleCashAndCheckIn,
  updatePaymentMethodByAdmin,
} from '@/modules/admin/booking-service';
import {
  assertBookingTransition,
  BookingStateTransitionError,
  canTransitionBookingStatus,
  derivePaymentStatus,
} from '@/modules/booking/state-machine';
import * as venueService from '@/modules/venue/service';

const adminUser: AuthUser = {
  id: 'admin-1',
  phone: '+6281100000002',
  name: 'Kasir SOB.7',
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

const customerUser: AuthUser = {
  id: 'cust-1',
  phone: '+6281200000001',
  name: 'Budi Pelanggan',
  address: 'Jl. Mawar',
  role: 'customer',
  mustChangePassword: false,
  status: 'ACTIVE',
};

interface MockBookingRow {
  id: string;
  code: string;
  status: BookingStatus;
  payment_status: PaymentStatus;
  source: BookingSource;
  user_id: string | null;
  customer_name: string;
  customer_phone: string;
  time_range: string;
  total_amount: number;
  paid_amount: number;
  planned_pay_amount: number | null;
  expires_at: Date | null;
  needs_admin_review: boolean;
  review_note: string | null;
  policy_version: string;
  created_at: Date;
  version: number;
}

interface MockPaymentRow {
  id: string;
  booking_id: string;
  type: string;
  method: string;
  provider?: string | null;
  amount: number;
  status: string;
  received_by: string | null;
  proof_submitted_at?: Date | null;
  proof_rejected_reason?: string | null;
}

function createInMemoryAdminPool(
  initialBookings: MockBookingRow[] = [],
  initialPayments: MockPaymentRow[] = [],
  initialWaterCartons = 20,
) {
  const bookings = new Map<string, MockBookingRow>(initialBookings.map((b) => [b.id, { ...b }]));
  const payments: MockPaymentRow[] = initialPayments.map((p) => ({ ...p }));
  const blackouts: Array<{ id: string; start_at: Date; end_at: Date; reason: string }> = [];
  const waterStock = { currentCartons: initialWaterCartons };
  const waterMovements: Array<{
    id: string;
    booking_id: string | null;
    booking_code: string | null;
    trigger_event: string | null;
    requested_cartons: number;
    actual_cartons: number;
    shortfall_cartons: number;
  }> = [];
  const statusHistory: Array<{
    booking_id: string;
    from_status: BookingStatus | null;
    to_status: BookingStatus;
    reason: string | null;
    changed_by: string | null;
  }> = [];
  const auditLogs: Array<{
    action: string;
    entity: string;
    entity_id: string;
    after_data: Record<string, unknown> | null;
  }> = [];

  const query = async <T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> => {
    const norm = sql.replace(/\s+/g, ' ').trim();

    if (
      norm === 'BEGIN' ||
      norm === 'COMMIT' ||
      norm === 'ROLLBACK' ||
      norm.startsWith('SAVEPOINT') ||
      norm.startsWith('RELEASE SAVEPOINT') ||
      norm.startsWith('ROLLBACK TO SAVEPOINT') ||
      norm.startsWith("SELECT set_config('app.current_user_id'") ||
      norm.startsWith('SELECT expire_stale_booking_holds')
    ) {
      return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
    }

    if (norm.startsWith('SELECT id FROM users WHERE phone = $1')) {
      return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
    }

    if (norm.includes('FROM bookings WHERE field_id = 1 AND time_range && $1::tstzrange')) {
      const conflict = Array.from(bookings.values()).find(
        (b) => b.status !== 'EXPIRED' && b.status !== 'CANCELLED',
      );
      return {
        rows: (conflict ? [conflict] : []) as unknown as T[],
        rowCount: conflict ? 1 : 0,
      } as QueryResult<T>;
    }

    if (norm.startsWith('INSERT INTO blackouts')) {
      const [startAt, endAt, reason] = params as [string, string, string, string];
      const rec = {
        id: `blk-${blackouts.length + 1}`,
        start_at: new Date(startAt),
        end_at: new Date(endAt),
        reason,
      };
      blackouts.push(rec);
      return { rows: [rec] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    if (norm.startsWith('INSERT INTO bookings')) {
      const [
        code,
        userId,
        customerName,
        customerPhone,
        timeRange,
        totalAmount,
        paidAmount,
        paymentStatus,
        ,
        policyVersion,
      ] = params as [
        string,
        string | null,
        string,
        string,
        string,
        number,
        number,
        PaymentStatus,
        string,
        string,
        string,
      ];
      const row: MockBookingRow = {
        id: `bkg-${bookings.size + 1}`,
        code,
        status: 'CONFIRMED',
        payment_status: paymentStatus,
        source: 'offline',
        user_id: userId,
        customer_name: customerName,
        customer_phone: customerPhone,
        time_range: timeRange,
        total_amount: totalAmount,
        paid_amount: paidAmount,
        planned_pay_amount: paidAmount,
        expires_at: null,
        needs_admin_review: false,
        review_note: null,
        policy_version: policyVersion,
        created_at: new Date(),
        version: 1,
      };
      bookings.set(row.id, row);
      return { rows: [row] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    if (
      norm.includes('FROM bookings WHERE upper(code) = upper($1) FOR UPDATE') ||
      norm.includes('FROM bookings WHERE code = $1 FOR UPDATE')
    ) {
      const [code] = params as [string];
      const found = Array.from(bookings.values()).find(
        (b) => b.code.toUpperCase() === code.toUpperCase(),
      );
      return {
        rows: (found ? [{ ...found }] : []) as unknown as T[],
        rowCount: found ? 1 : 0,
      } as QueryResult<T>;
    }

    if (norm.includes('SELECT code FROM bookings WHERE field_id = 1 AND id <> $1')) {
      const [excludeId, targetRange] = params as [string, string];
      const match = /^\[([^,]+),\s*([^)]+)\)$/.exec(targetRange);
      const tStart = match ? new Date(match[1]!).getTime() : 0;
      const tEnd = match ? new Date(match[2]!).getTime() : 0;
      const conflict = Array.from(bookings.values()).find((b) => {
        if (b.id === excludeId) return false;
        if (!['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'].includes(b.status)) {
          return false;
        }
        const bMatch = /^\[([^,]+),\s*([^)]+)\)$/.exec(b.time_range);
        if (!bMatch) return false;
        const bStart = new Date(bMatch[1]!).getTime();
        const bEnd = new Date(bMatch[2]!).getTime();
        return bStart < tEnd && bEnd > tStart;
      });
      return {
        rows: (conflict ? [{ code: conflict.code }] : []) as unknown as T[],
        rowCount: conflict ? 1 : 0,
      } as QueryResult<T>;
    }

    if (norm.startsWith('UPDATE bookings SET time_range = $1::tstzrange')) {
      const [timeRange, totalAmount, paymentStatus, bookingId] = params as [
        string,
        number,
        PaymentStatus,
        string,
      ];
      const b = bookings.get(bookingId);
      if (!b) return { rows: [] as unknown as T[], rowCount: 0 } as QueryResult<T>;
      b.time_range = timeRange;
      b.total_amount = totalAmount;
      b.payment_status = paymentStatus;
      b.version += 1;
      return { rows: [{ ...b }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    if (norm.includes('FROM payments WHERE id = $1 AND booking_id = $2 FOR UPDATE')) {
      const [paymentId, bookingId] = params as [string, string];
      const found = payments.find((p) => p.id === paymentId && p.booking_id === bookingId);
      return {
        rows: (found ? [{ ...found }] : []) as unknown as T[],
        rowCount: found ? 1 : 0,
      } as QueryResult<T>;
    }

    if (norm.startsWith("UPDATE payments SET status = 'PAID', paid_at = now()")) {
      const [paymentId, receivedBy] = params as [string, string];
      const p = payments.find((item) => item.id === paymentId);
      if (p) {
        p.status = 'PAID';
        p.received_by = receivedBy;
        p.proof_rejected_reason = null;
      }
      return { rows: [], rowCount: p ? 1 : 0 } as unknown as QueryResult<T>;
    }

    if (norm.startsWith('UPDATE payments SET method = $1, provider = $2')) {
      const [nextMethod, nextProvider, , paymentId] = params as [
        string,
        string | null,
        string,
        string,
      ];
      const p = payments.find((item) => item.id === paymentId);
      if (p) {
        p.method = nextMethod;
        p.provider = nextProvider;
      }
      return {
        rows: (p ? [{ ...p }] : []) as unknown as T[],
        rowCount: p ? 1 : 0,
      } as unknown as QueryResult<T>;
    }

    if (norm.startsWith("UPDATE payments SET status = 'FAILED', proof_rejected_reason = $2")) {
      const [paymentId, reason, receivedBy] = params as [string, string, string];
      const p = payments.find((item) => item.id === paymentId);
      if (p) {
        p.status = 'FAILED';
        p.proof_rejected_reason = reason;
        p.received_by = receivedBy;
      }
      return { rows: [], rowCount: p ? 1 : 0 } as unknown as QueryResult<T>;
    }

    if (norm.startsWith("UPDATE payments SET status = 'CANCELLED'")) {
      const [bookingId, excludeId] = params as [string, string];
      const filterDpOnly = norm.includes("type = 'DP'");
      let updatedCount = 0;
      for (const p of payments) {
        if (
          p.booking_id === bookingId &&
          p.id !== excludeId &&
          p.status === 'PENDING' &&
          (!filterDpOnly || p.type === 'DP')
        ) {
          p.status = 'CANCELLED';
          updatedCount += 1;
        }
      }
      return { rows: [], rowCount: updatedCount } as unknown as QueryResult<T>;
    }

    if (norm.includes('SELECT count(*)::int AS cnt FROM payments')) {
      const [bookingId, excludeId] = params as [string, string];
      const cnt = payments.filter(
        (p) =>
          p.booking_id === bookingId &&
          p.id !== excludeId &&
          p.status === 'PENDING' &&
          Boolean(p.proof_submitted_at),
      ).length;
      return { rows: [{ cnt }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    if (norm.startsWith('INSERT INTO payments')) {
      const isWalkinInsert = params.length === 8;
      const bookingId = params[0] as string;
      const type = params[1] as string;
      const method = (params[2] as string) ?? 'cash';
      const provider = (params[3] as string | null) ?? null;
      const amount = params[4] as number;
      const receivedBy = (isWalkinInsert ? params[6] : params[5]) as string;
      const p = {
        id: `pay-${payments.length + 1}`,
        booking_id: bookingId,
        type,
        method,
        provider,
        amount,
        status: 'PAID',
        received_by: receivedBy,
      };
      payments.push(p);
      return { rows: [{ id: p.id }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    if (
      norm.startsWith('UPDATE bookings SET paid_amount = $1') &&
      norm.includes('needs_admin_review = $5')
    ) {
      const [paidAmount, paymentStatus, status, clearExpires, needsAdminReview, bookingId] =
        params as [number, PaymentStatus, BookingStatus, boolean, boolean, string];
      const b = bookings.get(bookingId)!;
      b.paid_amount = paidAmount;
      b.payment_status = paymentStatus;
      b.status = status;
      if (clearExpires) b.expires_at = null;
      b.needs_admin_review = needsAdminReview;
      if (!needsAdminReview) b.review_note = null;
      b.version += 1;
      return { rows: [b] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    if (norm.startsWith('UPDATE bookings SET paid_amount = $1')) {
      const [paidAmount, paymentStatus, status, clearExpires, bookingId] = params as [
        number,
        PaymentStatus,
        BookingStatus,
        boolean,
        string,
      ];
      const b = bookings.get(bookingId)!;
      b.paid_amount = paidAmount;
      b.payment_status = paymentStatus;
      b.status = status;
      if (clearExpires) b.expires_at = null;
      b.version += 1;
      return { rows: [b] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    if (norm.startsWith('UPDATE bookings SET needs_admin_review = false')) {
      const [bookingId, reviewNote, nextHoldExpiresAt] = params as [string, string, string | null];
      const b = bookings.get(bookingId)!;
      b.needs_admin_review = false;
      b.review_note = reviewNote;
      if (b.status === 'PENDING_PAYMENT' && nextHoldExpiresAt) {
        b.expires_at = new Date(nextHoldExpiresAt);
      }
      b.version += 1;
      return { rows: [b] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    if (norm.startsWith("UPDATE bookings SET status = 'CHECKED_IN'")) {
      const [bookingId] = params as [string];
      const b = bookings.get(bookingId)!;
      b.status = 'CHECKED_IN';
      b.version += 1;
      return { rows: [b] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    if (norm.startsWith('UPDATE bookings SET status = $1')) {
      const [status, clearExpires, bookingId] = params as [BookingStatus, boolean, string];
      const b = bookings.get(bookingId)!;
      b.status = status;
      if (clearExpires) b.expires_at = null;
      b.version += 1;
      return { rows: [b] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    if (norm.startsWith('INSERT INTO booking_status_history')) {
      if (norm.includes("'WALKIN_CREATED'")) {
        const [bookingId, changedBy] = params as [string, string];
        statusHistory.push({
          booking_id: bookingId,
          from_status: null,
          to_status: 'CONFIRMED',
          reason: 'WALKIN_CREATED',
          changed_by: changedBy,
        });
      } else if (norm.includes("'CASH_PAYMENT_CONFIRMED'")) {
        const [bookingId, fromStatus, toStatus, changedBy] = params as [
          string,
          BookingStatus,
          BookingStatus,
          string,
        ];
        statusHistory.push({
          booking_id: bookingId,
          from_status: fromStatus,
          to_status: toStatus,
          reason: 'CASH_PAYMENT_CONFIRMED',
          changed_by: changedBy,
        });
      } else if (norm.includes("'MANUAL_TRANSFER_CONFIRMED'")) {
        const [bookingId, fromStatus, toStatus, changedBy] = params as [
          string,
          BookingStatus,
          BookingStatus,
          string,
        ];
        statusHistory.push({
          booking_id: bookingId,
          from_status: fromStatus,
          to_status: toStatus,
          reason: 'MANUAL_TRANSFER_CONFIRMED',
          changed_by: changedBy,
        });
      } else if (norm.includes("'SETTLE_AND_CHECKIN'")) {
        const [bookingId, fromStatus, changedBy] = params as [string, BookingStatus, string];
        statusHistory.push({
          booking_id: bookingId,
          from_status: fromStatus,
          to_status: 'CHECKED_IN',
          reason: 'SETTLE_AND_CHECKIN',
          changed_by: changedBy,
        });
      } else {
        const [bookingId, fromStatus, toStatus, reason, changedBy] = params as [
          string,
          BookingStatus,
          BookingStatus,
          string,
          string,
        ];
        statusHistory.push({
          booking_id: bookingId,
          from_status: fromStatus,
          to_status: toStatus,
          reason,
          changed_by: changedBy,
        });
      }
      return { rows: [], rowCount: 1 } as unknown as QueryResult<T>;
    }

    if (norm.startsWith('INSERT INTO audit_logs')) {
      const [, , action, entity, entityId, , afterJson] = params as [
        string | null,
        string,
        string,
        string,
        string,
        string | null,
        string | null,
      ];
      auditLogs.push({
        action,
        entity,
        entity_id: entityId,
        after_data: afterJson ? JSON.parse(afterJson) : null,
      });
      return {
        rows: [{ id: `audit-${auditLogs.length}` }] as unknown as T[],
        rowCount: 1,
      } as QueryResult<T>;
    }

    if (
      norm.includes(
        "FROM water_stock_movements WHERE booking_id = $1 AND movement_type = 'BOOKING_DEDUCTION'",
      )
    ) {
      const [bookingId] = params as [string];
      const existing = waterMovements.find((m) => m.booking_id === bookingId);
      return {
        rows: (existing ? [{ id: existing.id }] : []) as unknown as T[],
        rowCount: existing ? 1 : 0,
      } as QueryResult<T>;
    }

    if (norm.startsWith('INSERT INTO water_stock_state')) {
      return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
    }

    if (norm.includes('SELECT current_cartons FROM water_stock_state WHERE id = 1 FOR UPDATE')) {
      return {
        rows: [{ current_cartons: waterStock.currentCartons }] as unknown as T[],
        rowCount: 1,
      } as QueryResult<T>;
    }

    if (norm.startsWith('UPDATE water_stock_state SET current_cartons = $1')) {
      const [nextCartons] = params as [number, string | null];
      waterStock.currentCartons = nextCartons;
      return { rows: [], rowCount: 1 } as unknown as QueryResult<T>;
    }

    if (norm.startsWith('INSERT INTO water_stock_movements')) {
      const [
        triggerEvent,
        bookingId,
        bookingCode,
        ,
        requestedCartons,
        actualCartons,
        shortfallCartons,
      ] = params as [string, string, string, number, number, number, number];
      if (waterMovements.some((m) => m.booking_id === bookingId)) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      const id = `wm-${waterMovements.length + 1}`;
      waterMovements.push({
        id,
        booking_id: bookingId,
        booking_code: bookingCode,
        trigger_event: triggerEvent,
        requested_cartons: requestedCartons,
        actual_cartons: actualCartons,
        shortfall_cartons: shortfallCartons,
      });
      return { rows: [{ id }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
    }

    throw new Error(`Unexpected SQL in admin unit test mock pool: ${norm}`);
  };

  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;

  return {
    pool,
    bookings,
    payments,
    blackouts,
    statusHistory,
    auditLogs,
    waterStock,
    waterMovements,
  };
}

describe('Phase 7 Booking state machine & permissions', () => {
  it('validates allowed transitions and rejects invalid or terminal transitions', () => {
    expect(canTransitionBookingStatus('PENDING_PAYMENT', 'CONFIRMED')).toBe(true);
    expect(canTransitionBookingStatus('CONFIRMED', 'CHECKED_IN')).toBe(true);
    expect(canTransitionBookingStatus('CONFIRMED', 'CANCELLED')).toBe(true);
    expect(canTransitionBookingStatus('CONFIRMED', 'NO_SHOW')).toBe(true);
    expect(canTransitionBookingStatus('CHECKED_IN', 'COMPLETED')).toBe(true);

    expect(canTransitionBookingStatus('PENDING_PAYMENT', 'CHECKED_IN')).toBe(false);
    expect(canTransitionBookingStatus('EXPIRED', 'CONFIRMED')).toBe(false);
    expect(canTransitionBookingStatus('CANCELLED', 'CONFIRMED')).toBe(false);

    expect(() => assertBookingTransition('CANCELLED', 'CHECKED_IN')).toThrow(
      BookingStateTransitionError,
    );
    expect(derivePaymentStatus(500_000, 0)).toBe('UNPAID');
    expect(derivePaymentStatus(500_000, 150_000)).toBe('PARTIAL');
    expect(derivePaymentStatus(500_000, 500_000)).toBe('PAID');
  });

  it('blocks admin from accessing owner-only resources', async () => {
    await expect(requireRole(['owner'], {}, async () => adminUser)).rejects.toMatchObject({
      code: 'FORBIDDEN',
      statusCode: 403,
    });

    await expect(requireRole(['owner'], {}, async () => ownerUser)).resolves.toEqual(ownerUser);

    const denyVenueUpdate = await venueService.updateDpAndBookingSettings(adminUser, {
      dpMode: 'PERCENT',
      dpMinPercent: 30,
      dpMinAmount: 100000,
      settlementDeadlineHours: 2,
      holdMinutes: 15,
      minBookingHours: 1,
      maxBookingHours: 4,
      maxAdvanceDays: 30,
    });
    expect(denyVenueUpdate).toMatchObject({ ok: false, status: 403 });
  });
});

describe('Phase 7 Admin walk-in, cash payment, blackout, check-in & cancel', () => {
  const quoteSpy = vi.spyOn(venueService, 'getBookingQuoteInputs');
  const settingsSpy = vi.spyOn(venueService, 'getVenueSettings');

  beforeEach(() => {
    const baseSettings = {
      id: 1,
      name: 'SOB.7 Mini Soccer',
      address: 'Jl. Contoh',
      description: null,
      lat: null,
      lng: null,
      mapUrl: null,
      photos: [],
      facilities: [],
      whatsappNumber: '6281100000002',
      timezone: 'Asia/Jakarta' as const,
      dpMode: 'PERCENT' as const,
      dpMinPercent: 30,
      dpMinAmount: 100000,
      settlementDeadlineHours: 2,
      holdMinutes: 15,
      minBookingHours: 1,
      maxBookingHours: 6,
      maxAdvanceDays: 30,
      policyVersion: 'v1',
      isActive: true,
      updatedAt: new Date().toISOString(),
    };

    settingsSpy.mockResolvedValue(baseSettings);
    quoteSpy.mockResolvedValue({
      settings: baseSettings,
      operatingHours: Array.from({ length: 7 }, (_, dayOfWeek) => ({
        dayOfWeek,
        openTime: '07:00:00',
        closeTime: '23:00:00',
        isOpen: true,
      })),
      pricingRules: [
        {
          id: 'r-weekday',
          fieldId: 1,
          dayType: 'WEEKDAY',
          label: 'Reguler',
          isPeak: false,
          startTime: '07:00:00',
          endTime: '23:00:00',
          pricePerHour: 300_000,
          validFrom: '2025-01-01',
          validTo: null,
          isActive: true,
        },
        {
          id: 'r-weekend',
          fieldId: 1,
          dayType: 'WEEKEND',
          label: 'Akhir Pekan',
          isPeak: false,
          startTime: '07:00:00',
          endTime: '23:00:00',
          pricePerHour: 400_000,
          validFrom: '2025-01-01',
          validTo: null,
          isActive: true,
        },
      ],
      holidays: [],
      blackouts: [],
    });
  });

  it('creates walk-in booking without account and records cash received_by', async () => {
    const state = createInMemoryAdminPool();
    const res = await createWalkinBooking(
      adminUser,
      {
        date: '2026-12-01',
        startHour: 10,
        hours: 2,
        customerName: 'Tim Walk-in',
        customerPhone: '081377778888',
        paymentChoice: 'DP',
        cashAmount: 200_000,
      },
      {},
      { pool: state.pool, now: new Date('2026-12-01T01:00:00Z') },
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.source).toBe('offline');
    expect(res.data.status).toBe('CONFIRMED');
    expect(res.data.paymentStatus).toBe('PARTIAL');
    expect(res.data.paidAmount).toBe(200_000);
    expect(res.data.customerPhone).toBe('+6281377778888');
    expect(state.payments[0]?.received_by).toBe(adminUser.id);
    expect(state.statusHistory[0]?.to_status).toBe('CONFIRMED');
    expect(state.auditLogs.some((l) => l.action === 'WALKIN_BOOKING_CREATED')).toBe(true);
  });

  it('rejects walk-in booking when slot is blacked out', async () => {
    const base = await quoteSpy.getMockImplementation()?.();
    if (base) {
      quoteSpy.mockResolvedValueOnce({
        ...base,
        blackouts: [
          {
            id: 'blk-1',
            fieldId: 1,
            startAt: '2026-12-02T03:00:00.000Z', // 10:00 WIB
            endAt: '2026-12-02T05:00:00.000Z', // 12:00 WIB
            reason: 'Turnamen Lokal',
          },
        ],
      });
    }

    const state = createInMemoryAdminPool();
    const res = await createWalkinBooking(
      adminUser,
      {
        date: '2026-12-02',
        startHour: 10,
        hours: 1,
        customerName: 'Tim Terblokir',
        customerPhone: '081234567890',
        paymentChoice: 'FULL',
      },
      {},
      { pool: state.pool, now: new Date('2026-12-01T01:00:00Z') },
    );

    expect(res).toMatchObject({ ok: false, code: 'SLOT_BLACKED_OUT' });
  });

  it('updates payment_status from PARTIAL to PAID after cash payment and supports check-in with/without settle', async () => {
    const state = createInMemoryAdminPool([
      {
        id: 'b-1',
        code: 'WALK22',
        status: 'CONFIRMED',
        payment_status: 'PARTIAL',
        source: 'offline',
        user_id: null,
        customer_name: 'Tim Alpha',
        customer_phone: '+6281200009999',
        time_range: '[2026-12-02T03:00:00Z, 2026-12-02T04:00:00Z)',
        total_amount: 400_000,
        paid_amount: 150_000,
        planned_pay_amount: 150_000,
        expires_at: null,
        needs_admin_review: false,
        review_note: null,
        policy_version: 'v1',
        created_at: new Date(),
        version: 1,
      },
    ]);

    const cashRes = await recordCashPayment(
      adminUser,
      { bookingCode: 'WALK22', amount: 250_000 },
      {},
      state.pool,
    );
    expect(cashRes.ok).toBe(true);
    if (!cashRes.ok) return;
    expect(cashRes.data.booking.paymentStatus).toBe('PAID');
    expect(cashRes.data.booking.remainingAmount).toBe(0);
    expect(state.payments[0]?.received_by).toBe(adminUser.id);

    const checkinRes = await checkInBooking(adminUser, 'WALK22', {}, state.pool);
    expect(checkinRes.ok).toBe(true);
    if (!checkinRes.ok) return;
    expect(checkinRes.data.status).toBe('CHECKED_IN');

    // Separate booking checked in directly while paying remaining balance in one step
    state.bookings.set('b-2', {
      id: 'b-2',
      code: 'CHCK33',
      status: 'CONFIRMED',
      payment_status: 'PARTIAL',
      source: 'online',
      user_id: 'cust-1',
      customer_name: 'Tim Beta',
      customer_phone: '+6281200001111',
      time_range: '[2026-12-02T05:00:00Z, 2026-12-02T06:00:00Z)',
      total_amount: 300_000,
      paid_amount: 100_000,
      planned_pay_amount: 100_000,
      expires_at: null,
      needs_admin_review: false,
      review_note: null,
      policy_version: 'v1',
      created_at: new Date(),
      version: 1,
    });

    const settleRes = await settleCashAndCheckIn(adminUser, 'CHCK33', 200_000, {}, state.pool);
    expect(settleRes.ok).toBe(true);
    if (!settleRes.ok) return;
    expect(settleRes.data.status).toBe('CHECKED_IN');
    expect(settleRes.data.paymentStatus).toBe('PAID');
  });

  it('cancels booking without refunding paidAmount and records history + audit_logs', async () => {
    const state = createInMemoryAdminPool([
      {
        id: 'b-cancel',
        code: 'CNCL99',
        status: 'CONFIRMED',
        payment_status: 'PARTIAL',
        source: 'online',
        user_id: 'cust-1',
        customer_name: 'Tim Batal',
        customer_phone: '+6281200002222',
        time_range: '[2026-12-03T03:00:00Z, 2026-12-03T04:00:00Z)',
        total_amount: 300_000,
        paid_amount: 100_000,
        planned_pay_amount: 100_000,
        expires_at: null,
        needs_admin_review: false,
        review_note: null,
        policy_version: 'v1',
        created_at: new Date(),
        version: 1,
      },
    ]);

    const missingConfirm = await cancelBookingByAdmin(
      adminUser,
      { bookingCode: 'CNCL99', reason: 'Minta batal', confirmNoRefund: false },
      {},
      state.pool,
    );
    expect(missingConfirm.ok).toBe(false);

    const res = await cancelBookingByAdmin(
      adminUser,
      {
        bookingCode: 'CNCL99',
        reason: 'Pelanggan membatalkan jadwal',
        confirmNoRefund: true,
      },
      {},
      state.pool,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.status).toBe('CANCELLED');
    expect(res.data.paidAmount).toBe(100_000); // DP tidak dikembalikan
    expect(state.statusHistory[0]).toMatchObject({
      from_status: 'CONFIRMED',
      to_status: 'CANCELLED',
    });
    expect(state.auditLogs.some((l) => l.action === 'BOOKING_CANCELLED_BY_ADMIN')).toBe(true);
  });

  it('blocks blackout creation when overlapping an active booking and forbids customer actor', async () => {
    const denyCust = await createBlackoutSlot(customerUser, {
      date: '2026-12-04',
      startHour: 10,
      hours: 1,
      reason: 'Maintenance',
    });
    expect(denyCust).toMatchObject({ ok: false, status: 403 });

    const state = createInMemoryAdminPool([
      {
        id: 'b-act',
        code: 'ACTV77',
        status: 'CONFIRMED',
        payment_status: 'PAID',
        source: 'online',
        user_id: 'cust-1',
        customer_name: 'Tim Aktif',
        customer_phone: '+6281200003333',
        time_range: '[2026-12-04T03:00:00Z, 2026-12-04T04:00:00Z)',
        total_amount: 300_000,
        paid_amount: 300_000,
        planned_pay_amount: 300_000,
        expires_at: null,
        needs_admin_review: false,
        review_note: null,
        policy_version: 'v1',
        created_at: new Date(),
        version: 1,
      },
    ]);

    const blkConflict = await createBlackoutSlot(
      adminUser,
      {
        date: '2026-12-04',
        startHour: 10,
        hours: 1,
        reason: 'Perawatan rumput',
      },
      {},
      state.pool,
    );
    expect(blkConflict).toMatchObject({ ok: false, status: 409, code: 'BOOKING_CONFLICT' });
  });

  it('creates walk-in booking with QRIS payment at cashier and records online qris_kasir provider', async () => {
    const state = createInMemoryAdminPool([]);
    const res = await createWalkinBooking(
      adminUser,
      {
        customerName: 'Tim QRIS Walk-in',
        customerPhone: '081277776666',
        date: '2026-12-01',
        startHour: 14,
        hours: 1,
        paymentChoice: 'DP',
        paymentMethod: 'qris',
        cashAmount: 150_000,
        notes: 'Bayar QRIS di meja kasir',
      },
      {},
      { pool: state.pool, now: new Date('2026-12-01T01:00:00Z') },
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.source).toBe('offline');
    expect(res.data.paymentStatus).toBe('PARTIAL');
    expect(state.payments[0]).toMatchObject({
      type: 'DP',
      method: 'online',
      provider: 'qris_kasir',
      amount: 150_000,
      received_by: adminUser.id,
    });
  });

  it('lists customers inside withDbContext so RLS allows booking_count to sync', async () => {
    const denyCust = await listAdminCustomers(customerUser);
    expect(denyCust).toMatchObject({ ok: false, status: 403 });

    const seenQueries: Array<{ sql: string; params: unknown[] }> = [];
    let rlsRoleSet = false;

    const client = {
      query: vi.fn(async (sql: string, params: unknown[] = []) => {
        const norm = sql.replace(/\s+/g, ' ').trim();
        seenQueries.push({ sql: norm, params });
        if (norm.startsWith("SELECT set_config('app.current_user_id'")) {
          rlsRoleSet = params[0] === adminUser.id && params[1] === 'admin';
          return { rows: [], rowCount: 0 };
        }
        if (norm === 'BEGIN' || norm === 'COMMIT' || norm === 'ROLLBACK') {
          return { rows: [], rowCount: 0 };
        }
        if (norm.includes('AS booking_count FROM users u')) {
          return {
            rows: [
              {
                id: 'cust-1',
                name: 'Pelanggan Satu',
                phone: '+6281200000001',
                address: 'Jakarta Selatan',
                status: 'ACTIVE',
                must_change_password: false,
                created_at: new Date('2026-11-28T00:00:00Z'),
                booking_count: rlsRoleSet ? 3 : 0,
              },
            ],
            rowCount: 1,
          };
        }
        return { rows: [], rowCount: 0 };
      }),
      release: vi.fn(),
    } as unknown as PoolClient;

    const directQuerySpy = vi.fn(() => {
      throw new Error('pool.query must not be used directly without RLS context');
    });

    const pool = {
      connect: vi.fn().mockResolvedValue(client),
      query: directQuerySpy,
    } as unknown as Pool;

    const res = await listAdminCustomers(adminUser, 'Pelanggan Satu', pool);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(directQuerySpy).not.toHaveBeenCalled();
    expect(rlsRoleSet).toBe(true);
    expect(seenQueries.some((q) => q.sql === 'BEGIN')).toBe(true);
    expect(seenQueries.some((q) => q.sql === 'COMMIT')).toBe(true);
    expect(res.data[0]?.bookingCount).toBe(3);
  });

  it('creates walk-in booking with manual transfer channel and records manual_transfer_kasir provider', async () => {
    const state = createInMemoryAdminPool([]);
    const res = await createWalkinBooking(
      adminUser,
      {
        customerName: 'Tim Transfer Walk-in',
        customerPhone: '081288887777',
        date: '2026-12-01',
        startHour: 15,
        hours: 1,
        paymentChoice: 'DP',
        paymentMethod: 'transfer',
        cashAmount: 150_000,
        notes: 'Transfer langsung ke rekening Owner di kasir',
      },
      {},
      { pool: state.pool, now: new Date('2026-12-01T01:00:00Z') },
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.paymentStatus).toBe('PARTIAL');
    expect(state.payments[0]).toMatchObject({
      type: 'DP',
      method: 'online',
      provider: 'manual_transfer_kasir',
      amount: 150_000,
      received_by: adminUser.id,
    });
  });

  it('confirms pending manual transfer proof and transitions PENDING_PAYMENT booking to CONFIRMED', async () => {
    const state = createInMemoryAdminPool(
      [
        {
          id: 'bk-trf-adm-1',
          code: 'TRFADM1',
          status: 'PENDING_PAYMENT',
          payment_status: 'UNPAID',
          source: 'online',
          user_id: customerUser.id,
          customer_name: 'Budi Pelanggan',
          customer_phone: customerUser.phone,
          time_range: '[2026-12-01T12:00:00Z,2026-12-01T14:00:00Z)',
          total_amount: 600_000,
          paid_amount: 0,
          planned_pay_amount: 200_000,
          expires_at: null,
          needs_admin_review: true,
          review_note: 'Bukti transfer diunggah',
          policy_version: 'v1',
          created_at: new Date('2026-12-01T01:00:00Z'),
          version: 1,
        },
      ],
      [
        {
          id: '11111111-1111-4111-8111-111111111111',
          booking_id: 'bk-trf-adm-1',
          type: 'DP',
          method: 'online',
          provider: 'manual_transfer',
          amount: 200_000,
          status: 'PENDING',
          received_by: null,
          proof_submitted_at: new Date('2026-12-01T01:02:00Z'),
        },
      ],
    );

    const res = await confirmManualTransferPayment(
      adminUser,
      {
        bookingCode: 'TRFADM1',
        paymentId: '11111111-1111-4111-8111-111111111111',
        notes: 'Mutasi BCA cocok',
      },
      {},
      state.pool,
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.booking.status).toBe('CONFIRMED');
    expect(res.data.booking.paidAmount).toBe(200_000);
    expect(res.data.booking.paymentStatus).toBe('PARTIAL');
    expect(res.data.booking.needsAdminReview).toBe(false);
    expect(state.payments[0]?.status).toBe('PAID');
    expect(state.statusHistory.some((h) => h.reason === 'MANUAL_TRANSFER_CONFIRMED')).toBe(true);
  });

  it('closes leftover PENDING DP payments when Admin confirms replacement DP proof', async () => {
    const state = createInMemoryAdminPool(
      [
        {
          id: 'bk-trf-adm-dup',
          code: 'TRFDUP1',
          status: 'PENDING_PAYMENT',
          payment_status: 'UNPAID',
          source: 'online',
          user_id: customerUser.id,
          customer_name: 'Budi Pelanggan',
          customer_phone: customerUser.phone,
          time_range: '[2026-12-01T12:00:00Z,2026-12-01T14:00:00Z)',
          total_amount: 600_000,
          paid_amount: 0,
          planned_pay_amount: 200_000,
          expires_at: null,
          needs_admin_review: true,
          review_note: 'Bukti ulang dikirim',
          policy_version: 'v1',
          created_at: new Date('2026-12-01T01:00:00Z'),
          version: 2,
        },
      ],
      [
        {
          id: '11111111-1111-4111-8111-111111111112',
          booking_id: 'bk-trf-adm-dup',
          type: 'DP',
          method: 'online',
          provider: 'manual_transfer',
          amount: 200_000,
          status: 'PENDING',
          received_by: null,
          proof_submitted_at: null,
        },
        {
          id: '11111111-1111-4111-8111-111111111113',
          booking_id: 'bk-trf-adm-dup',
          type: 'DP',
          method: 'online',
          provider: 'manual_transfer',
          amount: 200_000,
          status: 'PENDING',
          received_by: null,
          proof_submitted_at: new Date('2026-12-01T01:04:00Z'),
        },
      ],
    );

    const res = await confirmManualTransferPayment(
      adminUser,
      {
        bookingCode: 'TRFDUP1',
        paymentId: '11111111-1111-4111-8111-111111111113',
      },
      {},
      state.pool,
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.booking.status).toBe('CONFIRMED');
    expect(res.data.booking.paymentStatus).toBe('PARTIAL');
    expect(state.payments[0]?.status).toBe('CANCELLED');
    expect(state.payments[1]?.status).toBe('PAID');
  });

  it('rejects invalid transfer proof, marks payment FAILED, and restores hold expiry window', async () => {
    const state = createInMemoryAdminPool(
      [
        {
          id: 'bk-trf-rej-1',
          code: 'TRFREJ1',
          status: 'PENDING_PAYMENT',
          payment_status: 'UNPAID',
          source: 'online',
          user_id: customerUser.id,
          customer_name: 'Budi Pelanggan',
          customer_phone: customerUser.phone,
          time_range: '[2026-12-01T12:00:00Z,2026-12-01T14:00:00Z)',
          total_amount: 600_000,
          paid_amount: 0,
          planned_pay_amount: 200_000,
          expires_at: null,
          needs_admin_review: true,
          review_note: 'Menunggu verifikasi',
          policy_version: 'v1',
          created_at: new Date('2026-12-01T01:00:00Z'),
          version: 1,
        },
      ],
      [
        {
          id: '22222222-2222-4222-8222-222222222222',
          booking_id: 'bk-trf-rej-1',
          type: 'DP',
          method: 'online',
          provider: 'manual_transfer',
          amount: 200_000,
          status: 'PENDING',
          received_by: null,
          proof_submitted_at: new Date('2026-12-01T01:02:00Z'),
        },
      ],
    );

    const res = await rejectManualTransferProof(
      adminUser,
      {
        bookingCode: 'TRFREJ1',
        paymentId: '22222222-2222-4222-8222-222222222222',
        reason: 'Nominal tidak sesuai',
      },
      {},
      state.pool,
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.booking.status).toBe('PENDING_PAYMENT');
    expect(res.data.booking.needsAdminReview).toBe(false);
    expect(res.data.booking.expiresAt).not.toBeNull();
    expect(state.payments[0]).toMatchObject({
      status: 'FAILED',
      proof_rejected_reason: 'Nominal tidak sesuai',
    });
  });

  it('deducts 2 water cartons once when a 2-hour booking is settled in full and later checked in', async () => {
    const state = createInMemoryAdminPool(
      [
        {
          id: 'bk-water-2h',
          code: 'AIR2JAM',
          status: 'CONFIRMED',
          payment_status: 'PARTIAL',
          source: 'online',
          user_id: customerUser.id,
          customer_name: 'Tim Minuman',
          customer_phone: customerUser.phone,
          time_range: '[2026-12-01T12:00:00Z,2026-12-01T14:00:00Z)',
          total_amount: 900_000,
          paid_amount: 300_000,
          planned_pay_amount: 300_000,
          expires_at: null,
          needs_admin_review: false,
          review_note: null,
          policy_version: 'v1',
          created_at: new Date('2026-12-01T01:00:00Z'),
          version: 1,
        },
      ],
      [],
      10,
    );

    const paid = await recordCashPayment(
      adminUser,
      {
        bookingCode: 'AIR2JAM',
        paymentMethod: 'cash',
        markFull: true,
      },
      {},
      state.pool,
    );
    expect(paid.ok).toBe(true);
    expect(state.waterStock.currentCartons).toBe(8);
    expect(state.waterMovements).toHaveLength(1);
    expect(state.waterMovements[0]).toMatchObject({
      trigger_event: 'PAID',
      requested_cartons: 2,
      actual_cartons: 2,
    });

    const checkedIn = await checkInBooking(adminUser, 'AIR2JAM', {}, state.pool);
    expect(checkedIn.ok).toBe(true);
    // Idempoten: tetap 8 dus setelah check-in karena sudah dipotong saat pelunasan
    expect(state.waterStock.currentCartons).toBe(8);
    expect(state.waterMovements).toHaveLength(1);
  });

  it('automatically excludes CANCELLED and EXPIRED bookings in listAdminBookings and scopes dashboard unpaid to today', async () => {
    const queries: string[] = [];
    const query = async <T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
    ): Promise<QueryResult<T>> => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      queries.push(norm);
      if (
        norm === 'BEGIN' ||
        norm === 'COMMIT' ||
        norm === 'ROLLBACK' ||
        norm.startsWith("SELECT set_config('app.current_user_id'") ||
        norm.startsWith('SELECT expire_stale_booking_holds')
      ) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      if (norm.includes('FROM venue_settings')) {
        return {
          rows: [{ settlement_deadline_hours: 3 }],
          rowCount: 1,
        } as unknown as QueryResult<T>;
      }
      if (norm.includes('SUM(GREATEST(total_amount - paid_amount, 0))')) {
        return { rows: [{ total_unpaid: 250_000 }], rowCount: 1 } as unknown as QueryResult<T>;
      }
      if (norm.includes('SUM(p.amount)')) {
        return { rows: [{ total_revenue: 150_000 }], rowCount: 1 } as unknown as QueryResult<T>;
      }
      if (norm.includes('FROM bookings')) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      throw new Error(`Unexpected SQL: ${norm}`);
    };
    const pool = {
      connect: vi.fn().mockResolvedValue({ query, release: vi.fn() }),
    } as unknown as Pool;

    const listRes = await listAdminBookings(adminUser, {}, pool);
    expect(listRes.ok).toBe(true);
    const listSql = queries.find((q) => q.includes('FROM bookings')) ?? '';
    expect(listSql).toContain("status NOT IN ('CANCELLED', 'EXPIRED')");

    queries.length = 0;
    const dashRes = await getAdminDashboardSummary(adminUser, pool, new Date('2026-12-15T10:00:00Z'));
    expect(dashRes.ok).toBe(true);
    const todayBookingsSql =
      queries.find((q) => q.includes('FROM bookings') && q.includes('ORDER BY lower(time_range) ASC')) ??
      '';
    const unpaidSql = queries.find((q) => q.includes('SUM(GREATEST(total_amount - paid_amount, 0))')) ?? '';
    const revenueSql = queries.find((q) => q.includes('SUM(p.amount)')) ?? '';
    expect(todayBookingsSql).toContain("status NOT IN ('CANCELLED', 'EXPIRED')");
    expect(unpaidSql).toContain('time_range && $1::tstzrange');
    expect(revenueSql).toContain("b.status NOT IN ('CANCELLED', 'EXPIRED')");
  });

  it('memungkinkan hanya Admin memindahkan jam booking di hari yang sama maupun ke hari besok pada slot kosong', async () => {
    const now = new Date('2026-12-21T02:00:00Z'); // 09:00 WIB
    const state = createInMemoryAdminPool([
      {
        id: 'b-move-1',
        code: 'MOV111',
        status: 'CONFIRMED',
        payment_status: 'PARTIAL',
        source: 'online',
        user_id: 'cust-1',
        customer_name: 'Tim Pindah Jam',
        customer_phone: '+6281200001111',
        // 2026-12-21 10:00-11:00 WIB (1 jam)
        time_range: '[2026-12-21T03:00:00.000Z, 2026-12-21T04:00:00.000Z)',
        total_amount: 300_000,
        paid_amount: 150_000,
        planned_pay_amount: 150_000,
        expires_at: null,
        needs_admin_review: false,
        review_note: null,
        policy_version: 'v1',
        created_at: now,
        version: 1,
      },
      {
        id: 'b-occ-1',
        code: 'OCC222',
        status: 'CONFIRMED',
        payment_status: 'PAID',
        source: 'offline',
        user_id: null,
        customer_name: 'Tim Terisi',
        customer_phone: '+6281200002222',
        // 2026-12-21 14:00-15:00 WIB (terisi!)
        time_range: '[2026-12-21T07:00:00.000Z, 2026-12-21T08:00:00.000Z)',
        total_amount: 300_000,
        paid_amount: 300_000,
        planned_pay_amount: 300_000,
        expires_at: null,
        needs_admin_review: false,
        review_note: null,
        policy_version: 'v1',
        created_at: now,
        version: 1,
      },
    ]);

    // Owner dan Customer ditolak (fitur hanya untuk Admin)
    const denyOwner = await rescheduleBookingByAdmin(
      ownerUser,
      { bookingCode: 'MOV111', date: '2026-12-21', startHour: 15, hours: 1 },
      {},
      { pool: state.pool, now },
    );
    expect(denyOwner).toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });

    const denyCustomer = await rescheduleBookingByAdmin(
      customerUser,
      { bookingCode: 'MOV111', date: '2026-12-21', startHour: 15, hours: 1 },
      {},
      { pool: state.pool, now },
    );
    expect(denyCustomer).toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });

    // Bentrok dengan booking lain (14:00 WIB) ditolak 409
    const conflict = await rescheduleBookingByAdmin(
      adminUser,
      { bookingCode: 'MOV111', date: '2026-12-21', startHour: 14, hours: 1 },
      {},
      { pool: state.pool, now },
    );
    expect(conflict).toMatchObject({ ok: false, status: 409, code: 'SLOT_CONFLICT' });

    // Pindah jam di hari yang sama (15:00 WIB kosong) -> berhasil!
    const sameDayRes = await rescheduleBookingByAdmin(
      adminUser,
      {
        bookingCode: 'MOV111',
        date: '2026-12-21',
        startHour: 15,
        hours: 1,
        reason: 'Geser ke sore',
      },
      {},
      { pool: state.pool, now },
    );
    expect(sameDayRes.ok).toBe(true);
    if (!sameDayRes.ok) return;
    expect(sameDayRes.data.startAt).toBe('2026-12-21T08:00:00.000Z');
    expect(sameDayRes.data.endAt).toBe('2026-12-21T09:00:00.000Z');
    expect(state.auditLogs.some((l) => l.action === 'BOOKING_RESCHEDULED')).toBe(true);
    expect(state.statusHistory.some((h) => h.reason?.includes('Geser ke sore'))).toBe(true);

    // Pindah ke hari besok (2026-12-22 19:00 WIB kosong) -> berhasil!
    const nextDayRes = await rescheduleBookingByAdmin(
      adminUser,
      {
        bookingCode: 'MOV111',
        date: '2026-12-22',
        startHour: 19,
        hours: 1,
        reason: 'Pindah ke besok malam',
      },
      {},
      { pool: state.pool, now },
    );
    expect(nextDayRes.ok).toBe(true);
    if (!nextDayRes.ok) return;
    expect(nextDayRes.data.startAt).toBe('2026-12-22T12:00:00.000Z');
    expect(nextDayRes.data.endAt).toBe('2026-12-22T13:00:00.000Z');
  });

  it('memungkinkan hanya Admin mengubah metode pembayaran (Tunai <-> QRIS <-> Transfer) dan menjaga nominal serta audit log', async () => {
    const now = new Date('2026-12-25T05:00:00Z');
    const payCashId = '11111111-1111-4111-8111-111111111111';
    const payProofId = '22222222-2222-4222-8222-222222222222';
    const payFailedId = '33333333-3333-4333-8333-333333333333';

    const state = createInMemoryAdminPool(
      [
        {
          id: 'b-method-1',
          code: 'MET111',
          status: 'COMPLETED',
          payment_status: 'PAID',
          source: 'offline',
          user_id: null,
          customer_name: 'Tim Ganti Metode',
          customer_phone: '+6281200003333',
          time_range: '[2026-12-25T02:00:00.000Z, 2026-12-25T04:00:00.000Z)',
          total_amount: 600_000,
          paid_amount: 600_000,
          planned_pay_amount: 600_000,
          expires_at: null,
          needs_admin_review: false,
          review_note: null,
          policy_version: 'v1',
          created_at: now,
          version: 1,
        },
      ],
      [
        {
          id: payCashId,
          booking_id: 'b-method-1',
          type: 'PELUNASAN',
          method: 'cash',
          provider: null,
          amount: 400_000,
          status: 'PAID',
          received_by: 'admin-1',
        },
        {
          id: payProofId,
          booking_id: 'b-method-1',
          type: 'DP',
          method: 'online',
          provider: 'manual_transfer',
          amount: 200_000,
          status: 'PAID',
          received_by: 'admin-1',
          proof_submitted_at: now,
        },
        {
          id: payFailedId,
          booking_id: 'b-method-1',
          type: 'DP',
          method: 'online',
          provider: 'manual_transfer',
          amount: 200_000,
          status: 'FAILED',
          received_by: 'admin-1',
        },
      ],
    );

    // Owner dan Customer ditolak (hanya Admin)
    await expect(
      updatePaymentMethodByAdmin(
        ownerUser,
        { bookingCode: 'MET111', paymentId: payCashId, paymentMethod: 'qris' },
        {},
        state.pool,
      ),
    ).resolves.toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });

    await expect(
      updatePaymentMethodByAdmin(
        customerUser,
        { bookingCode: 'MET111', paymentId: payCashId, paymentMethod: 'qris' },
        {},
        state.pool,
      ),
    ).resolves.toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });

    // Metode sama ditolak 400
    await expect(
      updatePaymentMethodByAdmin(
        adminUser,
        { bookingCode: 'MET111', paymentId: payCashId, paymentMethod: 'cash' },
        {},
        state.pool,
      ),
    ).resolves.toMatchObject({ ok: false, status: 400, code: 'SAME_PAYMENT_METHOD' });

    // Pembayaran FAILED tidak dapat diubah
    await expect(
      updatePaymentMethodByAdmin(
        adminUser,
        { bookingCode: 'MET111', paymentId: payFailedId, paymentMethod: 'qris' },
        {},
        state.pool,
      ),
    ).resolves.toMatchObject({ ok: false, status: 409, code: 'PAYMENT_STATUS_INVALID' });

    // Tunai -> QRIS (kasir)
    const toQris = await updatePaymentMethodByAdmin(
      adminUser,
      {
        bookingCode: 'MET111',
        paymentId: payCashId,
        paymentMethod: 'qris',
        reason: 'Pelanggan scan QRIS',
      },
      {},
      state.pool,
    );
    expect(toQris).toMatchObject({
      ok: true,
      data: {
        booking: { code: 'MET111', paidAmount: 600_000, paymentStatus: 'PAID' },
        payment: {
          id: payCashId,
          method: 'online',
          provider: 'qris_kasir',
          channel: 'qris',
          fromChannel: 'cash',
          amount: 400_000,
        },
      },
    });

    // QRIS -> Transfer (kasir)
    const toTransfer = await updatePaymentMethodByAdmin(
      adminUser,
      { bookingCode: 'MET111', paymentId: payCashId, paymentMethod: 'transfer' },
      {},
      state.pool,
    );
    expect(toTransfer).toMatchObject({
      ok: true,
      data: {
        payment: {
          id: payCashId,
          method: 'online',
          provider: 'manual_transfer_kasir',
          channel: 'transfer',
          fromChannel: 'qris',
        },
      },
    });

    // Transfer -> Tunai
    const backToCash = await updatePaymentMethodByAdmin(
      adminUser,
      { bookingCode: 'MET111', paymentId: payCashId, paymentMethod: 'cash' },
      {},
      state.pool,
    );
    expect(backToCash).toMatchObject({
      ok: true,
      data: {
        payment: {
          id: payCashId,
          method: 'cash',
          provider: null,
          channel: 'cash',
          fromChannel: 'transfer',
        },
      },
    });

    // Pembayaran dengan bukti online pelanggan tetap mempertahankan keluarga provider manual_*
    const proofToQris = await updatePaymentMethodByAdmin(
      adminUser,
      { bookingCode: 'MET111', paymentId: payProofId, paymentMethod: 'qris' },
      {},
      state.pool,
    );
    expect(proofToQris).toMatchObject({
      ok: true,
      data: {
        payment: {
          id: payProofId,
          method: 'online',
          provider: 'manual_qris',
          channel: 'qris',
          fromChannel: 'transfer',
        },
      },
    });

    expect(state.auditLogs.filter((l) => l.action === 'PAYMENT_METHOD_UPDATED')).toHaveLength(4);
    expect(
      state.statusHistory.some((h) => h.reason?.includes('Ubah metode pembayaran Pelunasan')),
    ).toBe(true);
    expect(state.statusHistory.some((h) => h.reason?.includes('Pelanggan scan QRIS'))).toBe(true);
  });
});
