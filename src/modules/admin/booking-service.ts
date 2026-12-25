import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { getAppPool } from '@/db/pool';
import { withDbContext } from '@/db/context';
import type {
  BookingSource,
  BookingStatus,
  PaymentMethod,
  PaymentRecordStatus,
  PaymentStatus,
  PaymentType,
  UserStatus,
} from '@/db/types';
import { writeAuditLog } from '@/lib/audit';
import { generateBookingCode } from '@/lib/booking-code';
import { formatIdr, formatJakartaSchedule } from '@/lib/format';
import { getPaymentTypeLabel } from '@/lib/labels';
import { tryNormalizeIndonesianPhone } from '@/lib/phone';
import type { CustomerSummary } from '@/modules/auth/service';
import type { AuthUser } from '@/modules/auth/session';
import {
  calculateBookingPrice,
  calculateMinimumDp,
  getJakartaParts,
} from '@/modules/booking/pricing';
import { validateBookingRules } from '@/modules/booking/rules';
import {
  addIsoDays,
  buildDayScheduleSlots,
  fetchPublicOccupancies,
  findNearestAvailableSlots,
  jakartaDateHourToDate,
  parseTstzrangeBounds,
  type DayScheduleResponse,
  type LateNightExtensionInfo,
  type PublicOccupancy,
  type SlotDisplayStatus,
  type SuggestedSlot,
} from '@/modules/booking/schedule';
import {
  assertBookingTransition,
  BookingStateTransitionError,
  derivePaymentStatus,
} from '@/modules/booking/state-machine';
import { deductBookingWaterInTx } from '@/modules/inventory/service';
import { getBookingQuoteInputs, getVenueSettings } from '@/modules/venue/service';
import { validateOptionalRefereeName } from './operations-service';

export interface RequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface AdminServiceFailure {
  ok: false;
  status: number;
  code: string;
  error: string;
  fieldErrors?: Record<string, string[]>;
  suggestions?: SuggestedSlot[];
}

export interface AdminServiceSuccess<T> {
  ok: true;
  data: T;
}

export type AdminServiceResult<T> = AdminServiceSuccess<T> | AdminServiceFailure;

export interface AdminBookingItem {
  id: string;
  code: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  source: BookingSource;
  userId: string | null;
  customerName: string;
  customerPhone: string;
  startAt: string;
  endAt: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  plannedPayAmount: number | null;
  expiresAt: string | null;
  needsAdminReview: boolean;
  reviewNote: string | null;
  policyVersion: string;
  refereeName?: string | null;
  refereeAssignedAt?: string | null;
  createdAt: string;
}

export interface AdminBookingPaymentRecord {
  id: string;
  type: PaymentType;
  method: PaymentMethod;
  provider: string | null;
  providerRef: string | null;
  amount: number;
  status: PaymentRecordStatus;
  paidAt: string | null;
  receivedBy: string | null;
  receivedByName: string | null;
  createdAt: string;
  proofSubmittedAt?: string | null;
  proofSenderName?: string | null;
  proofNotes?: string | null;
  proofFileName?: string | null;
  proofMimeType?: string | null;
  proofRejectedReason?: string | null;
  proofViewUrl?: string | null;
  cashierNotes?: string | null;
}

export interface AdminBookingHistoryItem {
  id: string;
  fromStatus: BookingStatus | null;
  toStatus: BookingStatus;
  reason: string | null;
  changedBy: string | null;
  changedByName: string | null;
  createdAt: string;
}

export interface AdminBookingAuditItem {
  id: string;
  action: string;
  actorRole: string | null;
  actorName: string | null;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  createdAt: string;
}

export interface AdminBookingDetail {
  booking: AdminBookingItem;
  payments: AdminBookingPaymentRecord[];
  statusHistory: AdminBookingHistoryItem[];
  auditLogs: AdminBookingAuditItem[];
  whatsappNumber: string;
  venueName?: string;
  venueAddress?: string;
}

export interface AdminSettlementWarning {
  booking: AdminBookingItem;
  deadlineAt: string;
  overdue: boolean;
}

export interface AdminDashboardSummary {
  todayDate: string;
  metrics: {
    todayBookingCount: number;
    nextBooking: AdminBookingItem | null;
    unpaidRemainingTotal: number;
    todayRevenueTotal: number;
  };
  todayBookings: AdminBookingItem[];
  settlementWarnings: AdminSettlementWarning[];
}

export interface AdminScheduleSlot {
  hour: number;
  startIso: string;
  endIso: string;
  label: string;
  status: SlotDisplayStatus;
  pricePerHour: number | null;
  isPeak: boolean;
  reason?: string;
  booking?: AdminBookingItem;
  blackout?: {
    id: string;
    startAt: string;
    endAt: string;
    reason: string;
  };
}

export interface AdminScheduleDay {
  date: string;
  isOpen: boolean;
  slots: AdminScheduleSlot[];
  lateNightExtension?: LateNightExtensionInfo;
}

export interface AdminScheduleRangeResult {
  mode: 'day' | 'week';
  anchorDate: string;
  minBookingHours: number;
  maxBookingHours: number;
  dpMode: 'PERCENT' | 'FIXED';
  dpMinPercent: number;
  dpMinAmount: number;
  dpNightMinAmount?: number;
  days: AdminScheduleDay[];
}

export interface AdminBookingListFilter {
  q?: string;
  date?: string;
  status?: BookingStatus | '';
  paymentStatus?: PaymentStatus | '';
  limit?: number;
}

export interface AdminCustomerWithStats extends CustomerSummary {
  bookingCount: number;
}

export interface AdminCustomerDetail {
  customer: CustomerSummary;
  bookings: AdminBookingItem[];
  whatsappNumber: string;
}

interface BookingRowRaw {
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
  referee_name?: string | null;
  referee_assigned_at?: Date | null;
  created_at: Date;
}

const BOOKING_SELECT_COLUMNS = `
  id, code, status, payment_status, source, user_id,
  customer_name, customer_phone, time_range::text,
  total_amount, paid_amount, planned_pay_amount, expires_at,
  needs_admin_review, review_note, policy_version,
  referee_name, referee_assigned_at, created_at
`;

function mapAdminBookingRow(row: BookingRowRaw): AdminBookingItem {
  const bounds = parseTstzrangeBounds(row.time_range);
  return {
    id: row.id,
    code: row.code,
    status: row.status,
    paymentStatus: row.payment_status,
    source: row.source,
    userId: row.user_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    startAt: bounds ? bounds.startAt.toISOString() : '',
    endAt: bounds ? bounds.endAt.toISOString() : '',
    totalAmount: row.total_amount,
    paidAmount: row.paid_amount,
    remainingAmount: Math.max(0, row.total_amount - row.paid_amount),
    plannedPayAmount: row.planned_pay_amount,
    expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
    needsAdminReview: row.needs_admin_review,
    reviewNote: row.review_note,
    policyVersion: row.policy_version,
    refereeName: row.referee_name ?? null,
    refereeAssignedAt: row.referee_assigned_at ? row.referee_assigned_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

function assertAdminOrOwner(actor: AuthUser): AdminServiceFailure | null {
  if (actor.role !== 'admin' && actor.role !== 'owner') {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Fitur ini hanya dapat diakses oleh Admin atau Owner.',
    };
  }
  return null;
}

function assertAdminOnly(actor: AuthUser): AdminServiceFailure | null {
  if (actor.role !== 'admin') {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Fitur pindah jam booking hanya dapat dilakukan oleh Admin.',
    };
  }
  return null;
}

const rescheduleBookingSchema = z.object({
  bookingCode: z.string().trim().min(4).max(16),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal tujuan harus berformat YYYY-MM-DD'),
  startHour: z.coerce.number().int().min(0).max(23),
  hours: z.coerce.number().int().min(1).max(24),
  reason: z.string().trim().max(240).optional(),
});

const blackoutSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal harus berformat YYYY-MM-DD'),
  startHour: z.coerce.number().int().min(0).max(23),
  hours: z.coerce.number().int().min(1).max(24),
  reason: z.string().trim().min(3, 'Alasan blokir minimal 3 karakter').max(200),
});

export type CashierPaymentChannel = 'cash' | 'transfer' | 'qris';

function resolveCashierPaymentChannel(channel: CashierPaymentChannel): {
  dbMethod: PaymentMethod;
  dbProvider: string | null;
  label: string;
  walkinSource: string;
  adminSource: string;
} {
  if (channel === 'qris') {
    return {
      dbMethod: 'online',
      dbProvider: 'qris_kasir',
      label: 'QRIS',
      walkinSource: 'walkin_qris',
      adminSource: 'admin_qris',
    };
  }
  if (channel === 'transfer') {
    return {
      dbMethod: 'online',
      dbProvider: 'manual_transfer_kasir',
      label: 'Transfer Bank',
      walkinSource: 'walkin_transfer',
      adminSource: 'admin_transfer',
    };
  }
  return {
    dbMethod: 'cash',
    dbProvider: null,
    label: 'Tunai',
    walkinSource: 'walkin_cash',
    adminSource: 'admin_cash',
  };
}

const walkinSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal harus berformat YYYY-MM-DD'),
  startHour: z.coerce.number().int().min(0).max(23),
  hours: z.coerce.number().int().min(1).max(24),
  customerName: z.string().trim().min(2, 'Nama pelanggan wajib diisi').max(120),
  customerPhone: z.string().trim().min(8, 'Nomor HP pelanggan wajib diisi').max(30),
  paymentChoice: z.enum(['DP', 'FULL']),
  paymentMethod: z.enum(['cash', 'transfer', 'qris']).optional().default('cash'),
  cashAmount: z.preprocess(
    (v) => (v === undefined || v === null || v === '' ? undefined : v),
    z.coerce.number().int().positive().optional(),
  ),
  notes: z.string().trim().max(240).optional(),
});

const cashPaymentSchema = z.object({
  bookingCode: z.string().trim().min(4).max(16),
  paymentMethod: z.enum(['cash', 'transfer', 'qris']).optional().default('cash'),
  amount: z.preprocess(
    (v) => (v === undefined || v === null || v === '' ? undefined : v),
    z.coerce.number().int().positive().optional(),
  ),
  markFull: z.boolean().optional(),
  notes: z.string().trim().max(240).optional(),
});

const confirmManualTransferSchema = z.object({
  bookingCode: z.string().trim().min(4).max(16),
  paymentId: z.string().uuid('ID pembayaran tidak valid'),
  notes: z.string().trim().max(240).optional(),
});

const rejectManualTransferSchema = z.object({
  bookingCode: z.string().trim().min(4).max(16),
  paymentId: z.string().uuid('ID pembayaran tidak valid'),
  reason: z.string().trim().min(3, 'Alasan penolakan minimal 3 karakter').max(240),
});

const updatePaymentMethodSchema = z.object({
  bookingCode: z.string().trim().min(4).max(16),
  paymentId: z.string().uuid('ID pembayaran tidak valid'),
  paymentMethod: z.enum(['cash', 'transfer', 'qris']),
  reason: z.string().trim().max(240).optional(),
});

function resolveChannelFromPayment(
  method: PaymentMethod,
  provider: string | null | undefined,
): CashierPaymentChannel {
  if (method === 'cash') return 'cash';
  if (provider === 'manual_qris' || provider === 'qris_kasir') return 'qris';
  return 'transfer';
}

const cancelBookingSchema = z.object({
  bookingCode: z.string().trim().min(4).max(16),
  reason: z.string().trim().min(5, 'Alasan pembatalan minimal 5 karakter').max(240),
  confirmNoRefund: z.literal(true, {
    error: 'Admin wajib mengonfirmasi bahwa DP tidak dikembalikan.',
  }),
});

export async function lookupCustomerByPhone(
  actor: AuthUser,
  rawPhone: string,
  pool: Pool = getAppPool(),
): Promise<AdminServiceResult<CustomerSummary | null>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const normalized = tryNormalizeIndonesianPhone(rawPhone);
  if (!normalized) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PHONE',
      error: 'Format nomor HP Indonesia tidak valid (contoh: 0812... atau +62812...).',
    };
  }

  const res = await pool.query<{
    id: string;
    name: string;
    phone: string;
    address: string | null;
    status: UserStatus;
    must_change_password: boolean;
    created_at: Date;
  }>(
    `SELECT id, name, phone, address, status, must_change_password, created_at
     FROM users
     WHERE phone = $1 AND role = 'customer' AND deleted_at IS NULL
     LIMIT 1`,
    [normalized],
  );

  const row = res.rows[0];
  if (!row) {
    return { ok: true, data: null };
  }

  return {
    ok: true,
    data: {
      id: row.id,
      name: row.name,
      phone: row.phone,
      address: row.address,
      status: row.status,
      mustChangePassword: row.must_change_password,
      createdAt: row.created_at.toISOString(),
    },
  };
}

export async function getAdminDashboardSummary(
  actor: AuthUser,
  pool: Pool = getAppPool(),
  now: Date = new Date(),
): Promise<AdminServiceResult<AdminDashboardSummary>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const todayDate = getJakartaParts(now).localDate;
  const todayStart = jakartaDateHourToDate(todayDate, 0);
  const todayEnd = jakartaDateHourToDate(todayDate, 24);
  const todayRange = `[${todayStart.toISOString()}, ${todayEnd.toISOString()})`;

  const data = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query('SELECT expire_stale_booking_holds(1::smallint, NULL)');

      const [settings, todayBookingsRes, nextBookingRes, unpaidRes, revenueRes, warningsRes] =
        await Promise.all([
          getVenueSettings(client),
          client.query<BookingRowRaw>(
            `SELECT ${BOOKING_SELECT_COLUMNS}
             FROM bookings
             WHERE field_id = 1
               AND time_range && $1::tstzrange
               AND status NOT IN ('CANCELLED', 'EXPIRED')
             ORDER BY lower(time_range) ASC`,
            [todayRange],
          ),
          client.query<BookingRowRaw>(
            `SELECT ${BOOKING_SELECT_COLUMNS}
             FROM bookings
             WHERE field_id = 1
               AND status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN')
               AND upper(time_range) > $1::timestamptz
             ORDER BY lower(time_range) ASC
             LIMIT 1`,
            [now.toISOString()],
          ),
          client.query<{ total_unpaid: string | number | null }>(
            `SELECT COALESCE(SUM(GREATEST(total_amount - paid_amount, 0)), 0) AS total_unpaid
             FROM bookings
             WHERE field_id = 1
               AND time_range && $1::tstzrange
               AND status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN')`,
            [todayRange],
          ),
          client.query<{ total_revenue: string | number | null }>(
            `SELECT COALESCE(SUM(p.amount), 0) AS total_revenue
             FROM payments p
             JOIN bookings b ON b.id = p.booking_id
             WHERE b.field_id = 1
               AND b.status NOT IN ('CANCELLED', 'EXPIRED')
               AND p.status = 'PAID'
               AND p.paid_at >= $1::timestamptz
               AND p.paid_at < $2::timestamptz`,
            [todayStart.toISOString(), todayEnd.toISOString()],
          ),
          client.query<BookingRowRaw>(
            `SELECT ${BOOKING_SELECT_COLUMNS}
             FROM bookings
             WHERE field_id = 1
               AND status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN')
               AND paid_amount < total_amount
               AND upper(time_range) >= $1::timestamptz
             ORDER BY lower(time_range) ASC
             LIMIT 50`,
            [now.toISOString()],
          ),
        ]);

      const todayBookings = todayBookingsRes.rows.map(mapAdminBookingRow);
      const todayBookingCount = todayBookings.filter(
        (b) => b.status !== 'CANCELLED' && b.status !== 'EXPIRED',
      ).length;

      const deadlineHours = settings.settlementDeadlineHours;
      const warnWindowMs = 24 * 3_600_000;
      const settlementWarnings: AdminSettlementWarning[] = [];

      for (const raw of warningsRes.rows) {
        const mapped = mapAdminBookingRow(raw);
        if (!mapped.startAt) continue;
        const startMs = new Date(mapped.startAt).getTime();
        const deadlineMs = startMs - deadlineHours * 3_600_000;
        if (now.getTime() >= deadlineMs - warnWindowMs) {
          settlementWarnings.push({
            booking: mapped,
            deadlineAt: new Date(deadlineMs).toISOString(),
            overdue: now.getTime() >= deadlineMs,
          });
        }
      }

      return {
        todayDate,
        metrics: {
          todayBookingCount,
          nextBooking: nextBookingRes.rows[0] ? mapAdminBookingRow(nextBookingRes.rows[0]) : null,
          unpaidRemainingTotal: Number(unpaidRes.rows[0]?.total_unpaid ?? 0),
          todayRevenueTotal: Number(revenueRes.rows[0]?.total_revenue ?? 0),
        },
        todayBookings,
        settlementWarnings,
      };
    },
    pool,
  );

  return { ok: true, data };
}

export async function getAdminScheduleRange(
  actor: AuthUser,
  mode: 'day' | 'week',
  anchorDate: string,
  pool: Pool = getAppPool(),
  now: Date = new Date(),
): Promise<AdminServiceResult<AdminScheduleRangeResult>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const dayCount = mode === 'week' ? 7 : 1;
  const rangeStart = jakartaDateHourToDate(anchorDate, 0);
  const lastDate = addIsoDays(anchorDate, dayCount - 1);
  const rangeEnd = jakartaDateHourToDate(lastDate, 24);
  const fullRange = `[${rangeStart.toISOString()}, ${rangeEnd.toISOString()})`;

  const result = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query('SELECT expire_stale_booking_holds(1::smallint, $1::tstzrange)', [
        fullRange,
      ]);

      const [
        { settings, operatingHours, pricingRules, holidays, blackouts },
        occupancies,
        bookingsRes,
      ] = await Promise.all([
        getBookingQuoteInputs(client),
        fetchPublicOccupancies(rangeStart, rangeEnd, client),
        client.query<BookingRowRaw>(
          `SELECT ${BOOKING_SELECT_COLUMNS}
             FROM bookings
             WHERE field_id = 1
               AND time_range && $1::tstzrange
               AND status NOT IN ('EXPIRED', 'CANCELLED')
             ORDER BY lower(time_range) ASC`,
          [fullRange],
        ),
      ]);

      const bookings = bookingsRes.rows.map(mapAdminBookingRow);
      const blackoutInputs = blackouts.map((b) => ({
        id: b.id,
        startAt: new Date(b.startAt),
        endAt: new Date(b.endAt),
        reason: b.reason,
      }));

      const days: AdminScheduleDay[] = [];
      for (let i = 0; i < dayCount; i += 1) {
        const dateIso = addIsoDays(anchorDate, i);
        const built = buildDayScheduleSlots({
          date: dateIso,
          now,
          settings: {
            minBookingHours: settings.minBookingHours,
            maxBookingHours: settings.maxBookingHours,
            maxAdvanceDays: 365,
          },
          operatingHours,
          pricingRules,
          holidays,
          blackouts: blackoutInputs,
          occupancies,
        });

        const enrichedSlots: AdminScheduleSlot[] = built.slots.map((slot) => {
          const slotStartMs = new Date(slot.startIso).getTime();
          const slotEndMs = new Date(slot.endIso).getTime();

          const matchedBooking = bookings.find((b) => {
            const bStart = new Date(b.startAt).getTime();
            const bEnd = new Date(b.endAt).getTime();
            return slotStartMs < bEnd && slotEndMs > bStart;
          });

          const matchedBlackout = blackouts.find((b) => {
            const blkStart = new Date(b.startAt).getTime();
            const blkEnd = new Date(b.endAt).getTime();
            return slotStartMs < blkEnd && slotEndMs > blkStart;
          });

          return {
            ...slot,
            booking: matchedBooking,
            blackout: matchedBlackout
              ? {
                  id: matchedBlackout.id,
                  startAt: matchedBlackout.startAt,
                  endAt: matchedBlackout.endAt,
                  reason: matchedBlackout.reason,
                }
              : undefined,
          };
        });

        days.push({
          date: dateIso,
          isOpen: built.isOpen,
          slots: enrichedSlots,
          lateNightExtension: built.lateNightExtension,
        });
      }

      return {
        mode,
        anchorDate,
        minBookingHours: settings.minBookingHours,
        maxBookingHours: settings.maxBookingHours,
        dpMode: settings.dpMode,
        dpMinPercent: settings.dpMinPercent,
        dpMinAmount: settings.dpMinAmount,
        dpNightMinAmount: settings.dpNightMinAmount ?? settings.dpMinAmount,
        days,
      };
    },
    pool,
  );

  return { ok: true, data: result };
}

export async function createBlackoutSlot(
  actor: AuthUser,
  input: unknown,
  meta: RequestMeta = {},
  pool?: Pool,
): Promise<AdminServiceResult<{ id: string; startAt: string; endAt: string; reason: string }>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const parsed = blackoutSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data blokir slot tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const startAt = jakartaDateHourToDate(parsed.data.date, parsed.data.startHour);
  const endAt = new Date(startAt.getTime() + parsed.data.hours * 3_600_000);
  const targetRange = `[${startAt.toISOString()}, ${endAt.toISOString()})`;
  const dbPool = pool ?? getAppPool();

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query('SELECT expire_stale_booking_holds(1::smallint, $1::tstzrange)', [
        targetRange,
      ]);

      const conflictRes = await client.query<{ id: string; code: string; status: BookingStatus }>(
        `SELECT id, code, status
         FROM bookings
         WHERE field_id = 1
           AND time_range && $1::tstzrange
           AND status NOT IN ('EXPIRED', 'CANCELLED')
         LIMIT 1
         FOR UPDATE`,
        [targetRange],
      );

      if (conflictRes.rows[0]) {
        return {
          ok: false as const,
          status: 409,
          code: 'BOOKING_CONFLICT',
          error: `Slot bertumpuk dengan booking aktif (${conflictRes.rows[0].code}). Selesaikan atau batalkan booking tersebut terlebih dahulu.`,
        };
      }

      const insRes = await client.query<{
        id: string;
        start_at: Date;
        end_at: Date;
        reason: string;
      }>(
        `INSERT INTO blackouts (field_id, start_at, end_at, reason, created_by)
         VALUES (1, $1::timestamptz, $2::timestamptz, $3, $4)
         RETURNING id, start_at, end_at, reason`,
        [startAt.toISOString(), endAt.toISOString(), parsed.data.reason, actor.id],
      );
      const row = insRes.rows[0]!;

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'BLACKOUT_CREATED',
          entity: 'blackouts',
          entityId: row.id,
          afterData: {
            startAt: row.start_at.toISOString(),
            endAt: row.end_at.toISOString(),
            reason: row.reason,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: {
          id: row.id,
          startAt: row.start_at.toISOString(),
          endAt: row.end_at.toISOString(),
          reason: row.reason,
        },
      };
    },
    dbPool,
  );
}

export async function deleteBlackoutSlot(
  actor: AuthUser,
  blackoutId: string,
  meta: RequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<AdminServiceResult<{ id: string }>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const delRes = await client.query<{
        id: string;
        start_at: Date;
        end_at: Date;
        reason: string;
      }>(
        `DELETE FROM blackouts
         WHERE id = $1
         RETURNING id, start_at, end_at, reason`,
        [blackoutId],
      );
      const row = delRes.rows[0];
      if (!row) {
        return {
          ok: false as const,
          status: 404,
          code: 'BLACKOUT_NOT_FOUND',
          error: 'Data blokir slot tidak ditemukan.',
        };
      }

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'BLACKOUT_DELETED',
          entity: 'blackouts',
          entityId: row.id,
          beforeData: {
            startAt: row.start_at.toISOString(),
            endAt: row.end_at.toISOString(),
            reason: row.reason,
          },
          afterData: null,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return { ok: true as const, data: { id: row.id } };
    },
    pool,
  );
}

export async function createWalkinBooking(
  actor: AuthUser,
  input: unknown,
  meta: RequestMeta = {},
  options: { pool?: Pool; now?: Date } = {},
): Promise<AdminServiceResult<AdminBookingItem>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const parsed = walkinSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Periksa kembali data booking di tempat.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const normalizedPhone = tryNormalizeIndonesianPhone(parsed.data.customerPhone);
  if (!normalizedPhone) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: 'Format nomor HP pelanggan tidak valid.',
      fieldErrors: { customerPhone: ['Format nomor HP Indonesia tidak valid.'] },
    };
  }

  const { date, startHour, hours, customerName, paymentChoice, paymentMethod, cashAmount, notes } =
    parsed.data;
  const startAt = jakartaDateHourToDate(date, startHour);
  const endAt = new Date(startAt.getTime() + hours * 3_600_000);
  const targetRange = `[${startAt.toISOString()}, ${endAt.toISOString()})`;
  const now = options.now ?? new Date();
  const dbPool = options.pool ?? getAppPool();

  try {
    const result = await withDbContext(
      { userId: actor.id, role: actor.role },
      async (client) => {
        await client.query('SELECT expire_stale_booking_holds(1::smallint, $1::tstzrange)', [
          targetRange,
        ]);

        const { settings, operatingHours, pricingRules, holidays, blackouts } =
          await getBookingQuoteInputs(client);

        // Izinkan walk-in untuk jam berjalan dengan membulatkan `now` ke awal jam saat ini
        const currentHourFloor = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);
        const ruleCheck = validateBookingRules({
          startAt,
          endAt,
          now: currentHourFloor,
          settings: {
            minBookingHours: settings.minBookingHours,
            maxBookingHours: settings.maxBookingHours,
            maxAdvanceDays: settings.maxAdvanceDays,
          },
          operatingHours,
          blackouts: blackouts.map((b) => ({
            id: b.id,
            startAt: new Date(b.startAt),
            endAt: new Date(b.endAt),
            reason: b.reason,
          })),
        });

        if (!ruleCheck.valid) {
          return {
            ok: false as const,
            status: 400,
            code: ruleCheck.code,
            error: ruleCheck.message,
          };
        }

        const priceQuote = calculateBookingPrice({
          startAt,
          endAt,
          rules: pricingRules,
          holidays,
        });

        const minDpAmount = calculateMinimumDp(
          priceQuote.totalAmount,
          {
            mode: settings.dpMode,
            minPercent: settings.dpMinPercent,
            minAmount: settings.dpMinAmount,
            nightMinAmount: settings.dpNightMinAmount,
          },
          { startAt, endAt },
        );

        const receivedCash =
          paymentChoice === 'FULL' ? priceQuote.totalAmount : (cashAmount ?? minDpAmount);
        const channelMeta = resolveCashierPaymentChannel(paymentMethod);

        if (receivedCash < minDpAmount || receivedCash > priceQuote.totalAmount) {
          return {
            ok: false as const,
            status: 400,
            code: 'INVALID_PAYMENT_AMOUNT',
            error: `Pembayaran awal (${channelMeta.label}) harus antara Rp${minDpAmount.toLocaleString('id-ID')} dan Rp${priceQuote.totalAmount.toLocaleString('id-ID')}.`,
          };
        }

        const customerLookup = await client.query<{ id: string }>(
          `SELECT id FROM users WHERE phone = $1 AND role = 'customer' AND deleted_at IS NULL LIMIT 1`,
          [normalizedPhone],
        );
        const linkedUserId = customerLookup.rows[0]?.id ?? null;

        const paymentStatus = derivePaymentStatus(priceQuote.totalAmount, receivedCash);
        let insertedRow: BookingRowRaw | undefined;

        for (let attempt = 0; attempt < 5; attempt += 1) {
          const code = generateBookingCode(7);
          const savepoint = `sp_walkin_code_${attempt}`;
          await client.query(`SAVEPOINT ${savepoint}`);
          try {
            const ins = await client.query<BookingRowRaw>(
              `INSERT INTO bookings (
                 code, field_id, user_id, customer_name, customer_phone,
                 time_range, status, total_amount, paid_amount, planned_pay_amount,
                 payment_status, expires_at, source, created_by,
                 policy_version, policy_accepted_at
               )
               VALUES (
                 $1, 1, $2, $3, $4,
                 $5::tstzrange, 'CONFIRMED', $6, $7, $7,
                 $8, NULL, 'offline', $9,
                 $10, $11
               )
               RETURNING ${BOOKING_SELECT_COLUMNS}`,
              [
                code,
                linkedUserId,
                customerName,
                normalizedPhone,
                targetRange,
                priceQuote.totalAmount,
                receivedCash,
                paymentStatus,
                actor.id,
                settings.policyVersion,
                now.toISOString(),
              ],
            );
            insertedRow = ins.rows[0];
            await client.query(`RELEASE SAVEPOINT ${savepoint}`);
            break;
          } catch (err) {
            await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
            const pgErr = err as { code?: string; constraint?: string };
            if (pgErr.code === '23505' && pgErr.constraint === 'bookings_code_key') {
              continue;
            }
            throw err;
          }
        }

        if (!insertedRow) {
          throw new Error('Gagal menghasilkan kode booking di tempat yang unik.');
        }

        const payType: PaymentType = receivedCash >= priceQuote.totalAmount ? 'PELUNASAN' : 'DP';
        const payRes = await client.query<{ id: string }>(
          `INSERT INTO payments (
             booking_id, type, method, provider, provider_ref,
             amount, status, paid_at, received_by, raw_payload
           )
           VALUES ($1, $2, $3, $4, NULL, $5, 'PAID', $6, $7, $8::jsonb)
           RETURNING id`,
          [
            insertedRow.id,
            payType,
            channelMeta.dbMethod,
            channelMeta.dbProvider,
            receivedCash,
            now.toISOString(),
            actor.id,
            JSON.stringify({
              source: channelMeta.walkinSource,
              channel: paymentMethod,
              notes: notes ?? null,
            }),
          ],
        );

        await client.query(
          `INSERT INTO booking_status_history (booking_id, from_status, to_status, reason, changed_by)
           VALUES ($1, NULL, 'CONFIRMED', 'WALKIN_CREATED', $2)`,
          [insertedRow.id, actor.id],
        );

        await writeAuditLog(
          {
            actorId: actor.id,
            actorRole: actor.role,
            action: 'WALKIN_BOOKING_CREATED',
            entity: 'bookings',
            entityId: insertedRow.id,
            afterData: {
              code: insertedRow.code,
              customerName,
              customerPhone: normalizedPhone,
              linkedUserId,
              startAt: startAt.toISOString(),
              endAt: endAt.toISOString(),
              totalAmount: priceQuote.totalAmount,
              paidAmount: receivedCash,
              paymentStatus,
              paymentId: payRes.rows[0]?.id,
              receivedBy: actor.id,
            },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          client,
        );

        await deductBookingWaterInTx({
          client,
          bookingId: insertedRow.id,
          bookingCode: insertedRow.code,
          timeRange: insertedRow.time_range,
          bookingStatus: insertedRow.status,
          paymentStatus: insertedRow.payment_status,
          triggerEvent: 'PAID',
          actorId: actor.id,
          actorRole: actor.role,
        });

        return { ok: true as const, data: mapAdminBookingRow(insertedRow) };
      },
      dbPool,
    );

    return result;
  } catch (error) {
    const pgCode = (error as { code?: string }).code;
    if (pgCode === '23P01') {
      const dayStart = jakartaDateHourToDate(date, 0);
      const dayEnd = jakartaDateHourToDate(date, 24);
      const [{ settings, operatingHours, pricingRules, holidays, blackouts }, occupancies] =
        await Promise.all([
          getBookingQuoteInputs(dbPool),
          fetchPublicOccupancies(dayStart, dayEnd, dbPool),
        ]);

      const suggestions = findNearestAvailableSlots({
        date,
        desiredHours: hours,
        now,
        settings: {
          minBookingHours: settings.minBookingHours,
          maxBookingHours: settings.maxBookingHours,
          maxAdvanceDays: settings.maxAdvanceDays,
        },
        operatingHours,
        pricingRules,
        holidays,
        blackouts: blackouts.map((b) => ({
          id: b.id,
          startAt: new Date(b.startAt),
          endAt: new Date(b.endAt),
          reason: b.reason,
        })),
        occupancies,
        excludeStartHour: startHour,
      });

      return {
        ok: false,
        status: 409,
        code: 'SLOT_TAKEN',
        error: 'Slot waktu tersebut sudah terisi atau sedang ditahan.',
        suggestions,
      };
    }
    throw error;
  }
}

async function lockBookingByCode(
  client: PoolClient,
  bookingCode: string,
): Promise<BookingRowRaw | null> {
  const res = await client.query<BookingRowRaw>(
    `SELECT ${BOOKING_SELECT_COLUMNS}
     FROM bookings
     WHERE upper(code) = upper($1)
     FOR UPDATE`,
    [bookingCode],
  );
  return res.rows[0] ?? null;
}

async function applyCashPaymentInTx(params: {
  client: PoolClient;
  actor: AuthUser;
  booking: BookingRowRaw;
  payAmount: number;
  paymentMethod?: CashierPaymentChannel;
  notes?: string;
  meta: RequestMeta;
}): Promise<
  AdminServiceResult<{
    booking: AdminBookingItem;
    paymentId: string;
  }>
> {
  const { client, actor, booking, payAmount, paymentMethod = 'cash', notes, meta } = params;

  if (
    booking.status === 'EXPIRED' ||
    booking.status === 'CANCELLED' ||
    booking.status === 'NO_SHOW' ||
    booking.status === 'COMPLETED'
  ) {
    return {
      ok: false,
      status: 409,
      code: 'INVALID_BOOKING_STATE',
      error: `Pembayaran tidak dapat dicatat pada booking berstatus ${booking.status}.`,
    };
  }

  const remaining = Math.max(0, booking.total_amount - booking.paid_amount);
  if (remaining <= 0) {
    return {
      ok: false,
      status: 400,
      code: 'ALREADY_PAID',
      error: 'Booking ini sudah lunas sepenuhnya.',
    };
  }

  if (!Number.isInteger(payAmount) || payAmount <= 0 || payAmount > remaining) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PAYMENT_AMOUNT',
      error: `Nominal pembayaran harus antara Rp1 dan Rp${remaining.toLocaleString('id-ID')}.`,
    };
  }

  const newPaidAmount = booking.paid_amount + payAmount;
  const newPaymentStatus = derivePaymentStatus(booking.total_amount, newPaidAmount);
  const paymentType: PaymentType =
    newPaidAmount >= booking.total_amount || booking.paid_amount > 0 ? 'PELUNASAN' : 'DP';

  const channelMeta = resolveCashierPaymentChannel(paymentMethod);
  const payIns = await client.query<{ id: string }>(
    `INSERT INTO payments (
       booking_id, type, method, provider, provider_ref,
       amount, status, paid_at, received_by, raw_payload
     )
     VALUES ($1, $2, $3, $4, NULL, $5, 'PAID', now(), $6, $7::jsonb)
     RETURNING id`,
    [
      booking.id,
      paymentType,
      channelMeta.dbMethod,
      channelMeta.dbProvider,
      payAmount,
      actor.id,
      JSON.stringify({
        source: channelMeta.adminSource,
        channel: paymentMethod,
        notes: notes ?? null,
      }),
    ],
  );
  const paymentId = payIns.rows[0]!.id;

  let nextStatus: BookingStatus = booking.status;
  let clearExpires = false;

  if (booking.status === 'PENDING_PAYMENT') {
    const settings = await getVenueSettings(client);
    const bounds = parseTstzrangeBounds(booking.time_range);
    const minDp = calculateMinimumDp(
      booking.total_amount,
      {
        mode: settings.dpMode,
        minPercent: settings.dpMinPercent,
        minAmount: settings.dpMinAmount,
        nightMinAmount: settings.dpNightMinAmount,
      },
      bounds ?? undefined,
    );
    if (newPaidAmount >= minDp) {
      assertBookingTransition('PENDING_PAYMENT', 'CONFIRMED');
      nextStatus = 'CONFIRMED';
      clearExpires = true;
    }
  }

  const updatedRes = await client.query<BookingRowRaw>(
    `UPDATE bookings
     SET paid_amount = $1,
         payment_status = $2,
         status = $3,
         expires_at = CASE WHEN $4 THEN NULL ELSE expires_at END,
         version = version + 1
     WHERE id = $5
     RETURNING ${BOOKING_SELECT_COLUMNS}`,
    [newPaidAmount, newPaymentStatus, nextStatus, clearExpires, booking.id],
  );
  const updated = updatedRes.rows[0]!;

  if (nextStatus !== booking.status) {
    await client.query(
      `INSERT INTO booking_status_history (booking_id, from_status, to_status, reason, changed_by)
       VALUES ($1, $2, $3, 'CASH_PAYMENT_CONFIRMED', $4)`,
      [booking.id, booking.status, nextStatus, actor.id],
    );
  }

  await writeAuditLog(
    {
      actorId: actor.id,
      actorRole: actor.role,
      action: 'CASH_PAYMENT_RECORDED',
      entity: 'payments',
      entityId: paymentId,
      beforeData: {
        bookingCode: booking.code,
        status: booking.status,
        paidAmount: booking.paid_amount,
        paymentStatus: booking.payment_status,
      },
      afterData: {
        bookingCode: booking.code,
        status: updated.status,
        paidAmount: updated.paid_amount,
        paymentStatus: updated.payment_status,
        cashAmount: payAmount,
        paymentType,
        receivedBy: actor.id,
        notes: notes ?? null,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
    client,
  );

  await deductBookingWaterInTx({
    client,
    bookingId: updated.id,
    bookingCode: updated.code,
    timeRange: updated.time_range,
    bookingStatus: updated.status,
    paymentStatus: updated.payment_status,
    triggerEvent: 'PAID',
    actorId: actor.id,
    actorRole: actor.role,
  });

  return {
    ok: true,
    data: {
      booking: mapAdminBookingRow(updated),
      paymentId,
    },
  };
}

export async function recordCashPayment(
  actor: AuthUser,
  input: unknown,
  meta: RequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<AdminServiceResult<{ booking: AdminBookingItem; paymentId: string }>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const parsed = cashPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data pembayaran tidak valid.',
    };
  }

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const booking = await lockBookingByCode(client, parsed.data.bookingCode);
      if (!booking) {
        return {
          ok: false as const,
          status: 404,
          code: 'BOOKING_NOT_FOUND',
          error: 'Booking tidak ditemukan.',
        };
      }

      const remaining = Math.max(0, booking.total_amount - booking.paid_amount);
      const payAmount = parsed.data.markFull ? remaining : (parsed.data.amount ?? remaining);

      try {
        return await applyCashPaymentInTx({
          client,
          actor,
          booking,
          payAmount,
          paymentMethod: parsed.data.paymentMethod,
          notes: parsed.data.notes,
          meta,
        });
      } catch (err) {
        if (err instanceof BookingStateTransitionError) {
          return {
            ok: false as const,
            status: 409,
            code: err.code,
            error: err.message,
          };
        }
        throw err;
      }
    },
    pool,
  );
}

export async function confirmManualTransferPayment(
  actor: AuthUser,
  input: unknown,
  meta: RequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<AdminServiceResult<{ booking: AdminBookingItem; paymentId: string }>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const parsed = confirmManualTransferSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data konfirmasi transfer tidak valid.',
    };
  }

  const { bookingCode, paymentId, notes } = parsed.data;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const booking = await lockBookingByCode(client, bookingCode);
      if (!booking) {
        return {
          ok: false as const,
          status: 404,
          code: 'BOOKING_NOT_FOUND',
          error: 'Booking tidak ditemukan.',
        };
      }

      if (
        booking.status === 'EXPIRED' ||
        booking.status === 'CANCELLED' ||
        booking.status === 'NO_SHOW' ||
        booking.status === 'COMPLETED'
      ) {
        return {
          ok: false as const,
          status: 409,
          code: 'INVALID_BOOKING_STATE',
          error: `Transfer tidak dapat dikonfirmasi pada booking berstatus ${booking.status}.`,
        };
      }

      const payRes = await client.query<{
        id: string;
        type: PaymentType;
        amount: number;
        status: PaymentRecordStatus;
      }>(
        `SELECT id, type, amount, status
         FROM payments
         WHERE id = $1 AND booking_id = $2
         FOR UPDATE`,
        [paymentId, booking.id],
      );
      const payment = payRes.rows[0];
      if (!payment) {
        return {
          ok: false as const,
          status: 404,
          code: 'PAYMENT_NOT_FOUND',
          error: 'Catatan pembayaran tidak ditemukan.',
        };
      }
      if (payment.status !== 'PENDING') {
        return {
          ok: false as const,
          status: 409,
          code: 'PAYMENT_NOT_PENDING',
          error: 'Pembayaran ini sudah diproses sebelumnya.',
        };
      }

      const remaining = Math.max(0, booking.total_amount - booking.paid_amount);
      if (payment.amount > remaining) {
        return {
          ok: false as const,
          status: 409,
          code: 'AMOUNT_EXCEEDS_REMAINING',
          error: 'Nominal transfer melebihi sisa tagihan booking.',
        };
      }

      await client.query(
        `UPDATE payments
         SET status = 'PAID',
             paid_at = now(),
             received_by = $2,
             proof_rejected_reason = NULL,
             raw_payload = COALESCE(raw_payload, '{}'::jsonb) || $3::jsonb,
             updated_at = now()
         WHERE id = $1`,
        [
          payment.id,
          actor.id,
          JSON.stringify({
            confirmedBy: actor.id,
            confirmNotes: notes ?? null,
          }),
        ],
      );

      const newPaidAmount = booking.paid_amount + payment.amount;
      const newPaymentStatus = derivePaymentStatus(booking.total_amount, newPaidAmount);

      let nextStatus: BookingStatus = booking.status;
      let clearExpires = false;
      if (booking.status === 'PENDING_PAYMENT') {
        const settings = await getVenueSettings(client);
        const bounds = parseTstzrangeBounds(booking.time_range);
        const minDp = calculateMinimumDp(
          booking.total_amount,
          {
            mode: settings.dpMode,
            minPercent: settings.dpMinPercent,
            minAmount: settings.dpMinAmount,
            nightMinAmount: settings.dpNightMinAmount,
          },
          bounds ?? undefined,
        );
        if (newPaidAmount >= minDp) {
          assertBookingTransition('PENDING_PAYMENT', 'CONFIRMED');
          nextStatus = 'CONFIRMED';
          clearExpires = true;
        }
      }

      if (newPaymentStatus === 'PAID') {
        await client.query(
          `UPDATE payments
           SET status = 'CANCELLED',
               expires_at = NULL,
               updated_at = now()
           WHERE booking_id = $1 AND id <> $2 AND status = 'PENDING'`,
          [booking.id, payment.id],
        );
      } else if (payment.type === 'DP' && nextStatus === 'CONFIRMED') {
        await client.query(
          `UPDATE payments
           SET status = 'CANCELLED',
               expires_at = NULL,
               updated_at = now()
           WHERE booking_id = $1 AND id <> $2 AND type = 'DP' AND status = 'PENDING'`,
          [booking.id, payment.id],
        );
      }

      const otherPendingProofRes = await client.query<{ cnt: number }>(
        `SELECT count(*)::int AS cnt
         FROM payments
         WHERE booking_id = $1 AND id <> $2 AND status = 'PENDING' AND proof_submitted_at IS NOT NULL`,
        [booking.id, payment.id],
      );
      const hasOtherReview = (otherPendingProofRes.rows[0]?.cnt ?? 0) > 0;

      const updatedRes = await client.query<BookingRowRaw>(
        `UPDATE bookings
         SET paid_amount = $1,
             payment_status = $2,
             status = $3,
             expires_at = CASE WHEN $4 THEN NULL ELSE expires_at END,
             needs_admin_review = $5,
             review_note = CASE WHEN $5 THEN review_note ELSE NULL END,
             version = version + 1
         WHERE id = $6
         RETURNING ${BOOKING_SELECT_COLUMNS}`,
        [newPaidAmount, newPaymentStatus, nextStatus, clearExpires, hasOtherReview, booking.id],
      );
      const updated = updatedRes.rows[0]!;

      if (nextStatus !== booking.status) {
        await client.query(
          `INSERT INTO booking_status_history (booking_id, from_status, to_status, reason, changed_by)
           VALUES ($1, $2, $3, 'MANUAL_TRANSFER_CONFIRMED', $4)`,
          [booking.id, booking.status, nextStatus, actor.id],
        );
      }

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'MANUAL_TRANSFER_CONFIRMED',
          entity: 'payments',
          entityId: payment.id,
          beforeData: {
            bookingCode: booking.code,
            status: booking.status,
            paidAmount: booking.paid_amount,
            paymentStatus: booking.payment_status,
          },
          afterData: {
            bookingCode: booking.code,
            status: updated.status,
            paidAmount: updated.paid_amount,
            paymentStatus: updated.payment_status,
            confirmedAmount: payment.amount,
            notes: notes ?? null,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      await deductBookingWaterInTx({
        client,
        bookingId: updated.id,
        bookingCode: updated.code,
        timeRange: updated.time_range,
        bookingStatus: updated.status,
        paymentStatus: updated.payment_status,
        triggerEvent: 'PAID',
        actorId: actor.id,
        actorRole: actor.role,
      });

      return {
        ok: true as const,
        data: {
          booking: mapAdminBookingRow(updated),
          paymentId: payment.id,
        },
      };
    },
    pool,
  );
}

export async function rejectManualTransferProof(
  actor: AuthUser,
  input: unknown,
  meta: RequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<AdminServiceResult<{ booking: AdminBookingItem; paymentId: string }>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const parsed = rejectManualTransferSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Alasan penolakan bukti tidak valid.',
    };
  }

  const { bookingCode, paymentId, reason } = parsed.data;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const booking = await lockBookingByCode(client, bookingCode);
      if (!booking) {
        return {
          ok: false as const,
          status: 404,
          code: 'BOOKING_NOT_FOUND',
          error: 'Booking tidak ditemukan.',
        };
      }

      const payRes = await client.query<{ id: string; status: PaymentRecordStatus }>(
        `SELECT id, status
         FROM payments
         WHERE id = $1 AND booking_id = $2
         FOR UPDATE`,
        [paymentId, booking.id],
      );
      const payment = payRes.rows[0];
      if (!payment || payment.status !== 'PENDING') {
        return {
          ok: false as const,
          status: 409,
          code: 'PAYMENT_NOT_PENDING',
          error: 'Bukti transfer yang menunggu konfirmasi tidak ditemukan.',
        };
      }

      await client.query(
        `UPDATE payments
         SET status = 'FAILED',
             proof_rejected_reason = $2,
             received_by = $3,
             updated_at = now()
         WHERE id = $1`,
        [payment.id, reason, actor.id],
      );

      const settings = await getVenueSettings(client);
      const nextHoldExpiresAt =
        booking.status === 'PENDING_PAYMENT'
          ? new Date(Date.now() + settings.holdMinutes * 60_000).toISOString()
          : null;

      const updatedRes = await client.query<BookingRowRaw>(
        `UPDATE bookings
         SET needs_admin_review = false,
             review_note = $2,
             expires_at = CASE WHEN status = 'PENDING_PAYMENT' THEN $3::timestamptz ELSE expires_at END,
             version = version + 1
         WHERE id = $1
         RETURNING ${BOOKING_SELECT_COLUMNS}`,
        [booking.id, `Bukti transfer ditolak: ${reason}`, nextHoldExpiresAt],
      );
      const updated = updatedRes.rows[0]!;

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'MANUAL_TRANSFER_REJECTED',
          entity: 'payments',
          entityId: payment.id,
          beforeData: {
            bookingCode: booking.code,
            status: booking.status,
          },
          afterData: {
            bookingCode: booking.code,
            reason,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: {
          booking: mapAdminBookingRow(updated),
          paymentId: payment.id,
        },
      };
    },
    pool,
  );
}

async function transitionBookingStatus(params: {
  actor: AuthUser;
  bookingCode: string;
  targetStatus: BookingStatus;
  reason: string;
  auditAction: string;
  clearExpires?: boolean;
  refereeName?: string | null;
  extraAuditData?: Record<string, unknown>;
  meta: RequestMeta;
  pool: Pool;
}): Promise<AdminServiceResult<AdminBookingItem>> {
  const denied = assertAdminOrOwner(params.actor);
  if (denied) return denied;

  const refereeCheck = validateOptionalRefereeName(params.refereeName);
  if (!refereeCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: refereeCheck.error,
      fieldErrors: { refereeName: [refereeCheck.error] },
    };
  }
  const normalizedReferee = refereeCheck.value;

  return withDbContext(
    { userId: params.actor.id, role: params.actor.role },
    async (client) => {
      const booking = await lockBookingByCode(client, params.bookingCode);
      if (!booking) {
        return {
          ok: false as const,
          status: 404,
          code: 'BOOKING_NOT_FOUND',
          error: 'Booking tidak ditemukan.',
        };
      }

      try {
        assertBookingTransition(booking.status, params.targetStatus);
      } catch (err) {
        if (err instanceof BookingStateTransitionError) {
          return {
            ok: false as const,
            status: 409,
            code: err.code,
            error: err.message,
          };
        }
        throw err;
      }

      const updatedRes = await client.query<BookingRowRaw>(
        `UPDATE bookings
         SET status = $1,
             expires_at = CASE WHEN $2 THEN NULL ELSE expires_at END,
             version = version + 1
         WHERE id = $3
         RETURNING ${BOOKING_SELECT_COLUMNS}`,
        [params.targetStatus, Boolean(params.clearExpires), booking.id],
      );
      let updated = updatedRes.rows[0]!;

      if (normalizedReferee) {
        const refRes = await client.query<BookingRowRaw>(
          `UPDATE bookings
           SET referee_name = $1::text,
               referee_assigned_at = now(),
               version = version + 1
           WHERE id = $2
           RETURNING ${BOOKING_SELECT_COLUMNS}`,
          [normalizedReferee, booking.id],
        );
        updated = refRes.rows[0] ?? updated;
      }

      await client.query(
        `INSERT INTO booking_status_history (booking_id, from_status, to_status, reason, changed_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [booking.id, booking.status, params.targetStatus, params.reason, params.actor.id],
      );

      await writeAuditLog(
        {
          actorId: params.actor.id,
          actorRole: params.actor.role,
          action: params.auditAction,
          entity: 'bookings',
          entityId: booking.id,
          beforeData: {
            code: booking.code,
            status: booking.status,
            paidAmount: booking.paid_amount,
            paymentStatus: booking.payment_status,
            refereeName: booking.referee_name ?? null,
          },
          afterData: {
            code: updated.code,
            status: updated.status,
            paidAmount: updated.paid_amount,
            paymentStatus: updated.payment_status,
            refereeName: updated.referee_name ?? normalizedReferee ?? null,
            reason: params.reason,
            ...(params.extraAuditData ?? {}),
          },
          ipAddress: params.meta.ipAddress,
          userAgent: params.meta.userAgent,
        },
        client,
      );

      if (updated.status === 'CHECKED_IN') {
        await deductBookingWaterInTx({
          client,
          bookingId: updated.id,
          bookingCode: updated.code,
          timeRange: updated.time_range,
          bookingStatus: updated.status,
          paymentStatus: updated.payment_status,
          triggerEvent: 'CHECKED_IN',
          actorId: params.actor.id,
          actorRole: params.actor.role,
        });
      }

      return { ok: true as const, data: mapAdminBookingRow(updated) };
    },
    params.pool,
  );
}

export async function checkInBooking(
  actor: AuthUser,
  bookingCode: string,
  meta: RequestMeta = {},
  pool: Pool = getAppPool(),
  refereeNameInput?: string | null,
): Promise<AdminServiceResult<AdminBookingItem>> {
  return transitionBookingStatus({
    actor,
    bookingCode,
    targetStatus: 'CHECKED_IN',
    reason: 'ADMIN_CHECKIN',
    auditAction: 'BOOKING_CHECKED_IN',
    refereeName: refereeNameInput,
    meta,
    pool,
  });
}

export async function settleCashAndCheckIn(
  actor: AuthUser,
  bookingCode: string,
  cashAmount: number | undefined,
  meta: RequestMeta = {},
  pool: Pool = getAppPool(),
  paymentMethod: CashierPaymentChannel = 'cash',
  refereeNameInput?: string | null,
): Promise<AdminServiceResult<AdminBookingItem>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const refereeCheck = validateOptionalRefereeName(refereeNameInput);
  if (!refereeCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: refereeCheck.error,
      fieldErrors: { refereeName: [refereeCheck.error] },
    };
  }
  const normalizedReferee = refereeCheck.value;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const booking = await lockBookingByCode(client, bookingCode);
      if (!booking) {
        return {
          ok: false as const,
          status: 404,
          code: 'BOOKING_NOT_FOUND',
          error: 'Booking tidak ditemukan.',
        };
      }

      const remaining = Math.max(0, booking.total_amount - booking.paid_amount);
      if (remaining > 0) {
        const payAmount = cashAmount ?? remaining;
        const payResult = await applyCashPaymentInTx({
          client,
          actor,
          booking,
          payAmount,
          paymentMethod,
          notes:
            paymentMethod === 'transfer'
              ? 'Pelunasan Transfer Manual saat check-in'
              : paymentMethod === 'qris'
                ? 'Pelunasan QRIS saat check-in'
                : 'Pelunasan saat check-in',
          meta,
        });
        if (!payResult.ok) {
          return payResult;
        }
      }

      const reloaded = (await lockBookingByCode(client, bookingCode))!;
      try {
        assertBookingTransition(reloaded.status, 'CHECKED_IN');
      } catch (err) {
        if (err instanceof BookingStateTransitionError) {
          return {
            ok: false as const,
            status: 409,
            code: err.code,
            error: err.message,
          };
        }
        throw err;
      }

      const updatedRes = await client.query<BookingRowRaw>(
        `UPDATE bookings
         SET status = 'CHECKED_IN',
             version = version + 1
         WHERE id = $1
         RETURNING ${BOOKING_SELECT_COLUMNS}`,
        [reloaded.id],
      );
      let updated = updatedRes.rows[0]!;

      if (normalizedReferee) {
        const refRes = await client.query<BookingRowRaw>(
          `UPDATE bookings
           SET referee_name = $1::text,
               referee_assigned_at = now(),
               version = version + 1
           WHERE id = $2
           RETURNING ${BOOKING_SELECT_COLUMNS}`,
          [normalizedReferee, reloaded.id],
        );
        updated = refRes.rows[0] ?? updated;
      }

      await client.query(
        `INSERT INTO booking_status_history (booking_id, from_status, to_status, reason, changed_by)
         VALUES ($1, $2, 'CHECKED_IN', 'SETTLE_AND_CHECKIN', $3)`,
        [reloaded.id, reloaded.status, actor.id],
      );

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'BOOKING_SETTLED_AND_CHECKED_IN',
          entity: 'bookings',
          entityId: reloaded.id,
          beforeData: {
            code: reloaded.code,
            status: reloaded.status,
            paidAmount: booking.paid_amount,
            refereeName: reloaded.referee_name ?? null,
          },
          afterData: {
            code: updated.code,
            status: updated.status,
            paidAmount: updated.paid_amount,
            paymentStatus: updated.payment_status,
            refereeName: updated.referee_name ?? normalizedReferee ?? null,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      await deductBookingWaterInTx({
        client,
        bookingId: updated.id,
        bookingCode: updated.code,
        timeRange: updated.time_range,
        bookingStatus: updated.status,
        paymentStatus: updated.payment_status,
        triggerEvent: 'CHECKED_IN',
        actorId: actor.id,
        actorRole: actor.role,
      });

      return { ok: true as const, data: mapAdminBookingRow(updated) };
    },
    pool,
  );
}

export async function updateBookingReferee(
  actor: AuthUser,
  bookingCode: string,
  refereeNameInput: string | null | undefined,
  meta: RequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<AdminServiceResult<AdminBookingItem>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const refereeCheck = validateOptionalRefereeName(refereeNameInput);
  if (!refereeCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: refereeCheck.error,
      fieldErrors: { refereeName: [refereeCheck.error] },
    };
  }
  const normalizedReferee = refereeCheck.value;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const booking = await lockBookingByCode(client, bookingCode);
      if (!booking) {
        return {
          ok: false as const,
          status: 404,
          code: 'BOOKING_NOT_FOUND',
          error: 'Booking tidak ditemukan.',
        };
      }

      if (
        booking.status === 'CANCELLED' ||
        booking.status === 'EXPIRED' ||
        booking.status === 'NO_SHOW'
      ) {
        return {
          ok: false as const,
          status: 409,
          code: 'INVALID_STATUS_FOR_REFEREE',
          error: 'Nama wasit tidak dapat diubah pada booking yang sudah batal/tidak hadir.',
        };
      }

      const updatedRes = await client.query<BookingRowRaw>(
        `UPDATE bookings
         SET referee_name = $1::text,
             referee_assigned_at = CASE WHEN $1::text IS NULL THEN NULL ELSE now() END,
             version = version + 1
         WHERE id = $2
         RETURNING ${BOOKING_SELECT_COLUMNS}`,
        [normalizedReferee, booking.id],
      );
      const updated = updatedRes.rows[0]!;

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'BOOKING_REFEREE_UPDATED',
          entity: 'bookings',
          entityId: booking.id,
          beforeData: {
            code: booking.code,
            refereeName: booking.referee_name ?? null,
          },
          afterData: {
            code: updated.code,
            refereeName: updated.referee_name ?? normalizedReferee ?? null,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return { ok: true as const, data: mapAdminBookingRow(updated) };
    },
    pool,
  );
}

export async function markNoShowBooking(
  actor: AuthUser,
  bookingCode: string,
  reason = 'Pelanggan tidak hadir',
  meta: RequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<AdminServiceResult<AdminBookingItem>> {
  return transitionBookingStatus({
    actor,
    bookingCode,
    targetStatus: 'NO_SHOW',
    reason: reason.trim() || 'Pelanggan tidak hadir',
    auditAction: 'BOOKING_NO_SHOW',
    meta,
    pool,
  });
}

export async function completeBookingByAdmin(
  actor: AuthUser,
  bookingCode: string,
  meta: RequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<AdminServiceResult<AdminBookingItem>> {
  return transitionBookingStatus({
    actor,
    bookingCode,
    targetStatus: 'COMPLETED',
    reason: 'SESSION_COMPLETED',
    auditAction: 'BOOKING_COMPLETED',
    meta,
    pool,
  });
}

export async function cancelBookingByAdmin(
  actor: AuthUser,
  input: unknown,
  meta: RequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<AdminServiceResult<AdminBookingItem>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const parsed = cancelBookingSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data pembatalan booking tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  return transitionBookingStatus({
    actor,
    bookingCode: parsed.data.bookingCode,
    targetStatus: 'CANCELLED',
    reason: `[Tanpa Refund] ${parsed.data.reason}`,
    auditAction: 'BOOKING_CANCELLED_BY_ADMIN',
    clearExpires: true,
    extraAuditData: { noRefundApplied: true },
    meta,
    pool,
  });
}

export async function listAdminBookings(
  actor: AuthUser,
  filter: AdminBookingListFilter = {},
  pool: Pool = getAppPool(),
): Promise<AdminServiceResult<AdminBookingItem[]>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const data = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query('SELECT expire_stale_booking_holds(1::smallint, NULL)');

      const conditions: string[] = [
        'field_id = 1',
        "status NOT IN ('CANCELLED', 'EXPIRED')",
      ];
      const params: unknown[] = [];

      const q = filter.q?.trim();
      if (q) {
        const normalizedPhone = tryNormalizeIndonesianPhone(q);
        params.push(`%${q}%`);
        const qIdx = params.length;
        if (normalizedPhone) {
          params.push(`%${normalizedPhone}%`);
          const pIdx = params.length;
          conditions.push(
            `(code ILIKE $${qIdx} OR customer_name ILIKE $${qIdx} OR customer_phone ILIKE $${qIdx} OR customer_phone ILIKE $${pIdx})`,
          );
        } else {
          conditions.push(
            `(code ILIKE $${qIdx} OR customer_name ILIKE $${qIdx} OR customer_phone ILIKE $${qIdx})`,
          );
        }
      }

      if (filter.date && /^\d{4}-\d{2}-\d{2}$/.test(filter.date)) {
        const dayStart = jakartaDateHourToDate(filter.date, 0);
        const dayEnd = jakartaDateHourToDate(filter.date, 24);
        params.push(`[${dayStart.toISOString()}, ${dayEnd.toISOString()})`);
        conditions.push(`time_range && $${params.length}::tstzrange`);
      }

      if (filter.status) {
        params.push(filter.status);
        conditions.push(`status = $${params.length}`);
      }

      if (filter.paymentStatus) {
        params.push(filter.paymentStatus);
        conditions.push(`payment_status = $${params.length}`);
      }

      const limit = Math.min(Math.max(filter.limit ?? 100, 1), 300);
      params.push(limit);

      const res = await client.query<BookingRowRaw>(
        `SELECT ${BOOKING_SELECT_COLUMNS}
         FROM bookings
         WHERE ${conditions.join(' AND ')}
         ORDER BY lower(time_range) DESC
         LIMIT $${params.length}`,
        params,
      );

      return res.rows.map(mapAdminBookingRow);
    },
    pool,
  );

  return { ok: true, data };
}

export async function getAdminBookingDetail(
  actor: AuthUser,
  code: string,
  pool: Pool = getAppPool(),
): Promise<AdminServiceResult<AdminBookingDetail | null>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const data = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const bookingRes = await client.query<BookingRowRaw>(
        `SELECT ${BOOKING_SELECT_COLUMNS}
         FROM bookings
         WHERE upper(code) = upper($1)
         LIMIT 1`,
        [code],
      );
      const row = bookingRes.rows[0];
      if (!row) return null;

      const [settings, paymentsRes, historyRes, auditRes] = await Promise.all([
        getVenueSettings(client),
        client.query<{
          id: string;
          type: PaymentType;
          method: PaymentMethod;
          provider: string | null;
          provider_ref: string | null;
          amount: number;
          status: PaymentRecordStatus;
          paid_at: Date | null;
          received_by: string | null;
          received_by_name: string | null;
          created_at: Date;
          proof_submitted_at: Date | null;
          proof_sender_name: string | null;
          proof_notes: string | null;
          proof_file_name: string | null;
          proof_mime_type: string | null;
          proof_rejected_reason: string | null;
          cashier_notes?: string | null;
        }>(
          `SELECT
             p.id, p.type, p.method, p.provider, p.provider_ref,
             p.amount, p.status, p.paid_at, p.received_by,
             u.name AS received_by_name,
             p.created_at,
             p.proof_submitted_at, p.proof_sender_name, p.proof_notes,
             p.proof_file_name, p.proof_mime_type, p.proof_rejected_reason,
             p.raw_payload->>'notes' AS cashier_notes
           FROM payments p
           LEFT JOIN users u ON u.id = p.received_by
           WHERE p.booking_id = $1
           ORDER BY p.created_at DESC`,
          [row.id],
        ),
        client.query<{
          id: string;
          from_status: BookingStatus | null;
          to_status: BookingStatus;
          reason: string | null;
          changed_by: string | null;
          changed_by_name: string | null;
          created_at: Date;
        }>(
          `SELECT
             h.id, h.from_status, h.to_status, h.reason, h.changed_by,
             u.name AS changed_by_name,
             h.created_at
           FROM booking_status_history h
           LEFT JOIN users u ON u.id = h.changed_by
           WHERE h.booking_id = $1
           ORDER BY h.created_at DESC`,
          [row.id],
        ),
        client.query<{
          id: string;
          action: string;
          actor_role: string | null;
          actor_name: string | null;
          before_data: Record<string, unknown> | null;
          after_data: Record<string, unknown> | null;
          created_at: Date;
        }>(
          `SELECT
             a.id, a.action, a.actor_role,
             u.name AS actor_name,
             a.before_data, a.after_data, a.created_at
           FROM audit_logs a
           LEFT JOIN users u ON u.id = a.actor_id
           WHERE a.entity = 'bookings' AND a.entity_id = $1
           ORDER BY a.created_at DESC
           LIMIT 30`,
          [row.id],
        ),
      ]);

      return {
        booking: mapAdminBookingRow(row),
        payments: paymentsRes.rows.map((p) => ({
          id: p.id,
          type: p.type,
          method: p.method,
          provider: p.provider,
          providerRef: p.provider_ref,
          amount: p.amount,
          status: p.status,
          paidAt: p.paid_at ? p.paid_at.toISOString() : null,
          receivedBy: p.received_by,
          receivedByName: p.received_by_name,
          createdAt: p.created_at.toISOString(),
          proofSubmittedAt: p.proof_submitted_at ? p.proof_submitted_at.toISOString() : null,
          proofSenderName: p.proof_sender_name,
          proofNotes: p.proof_notes,
          proofFileName: p.proof_file_name,
          proofMimeType: p.proof_mime_type,
          proofRejectedReason: p.proof_rejected_reason,
          proofViewUrl: p.proof_file_name
            ? `/api/payments/${encodeURIComponent(p.id)}/proof`
            : null,
          cashierNotes: p.cashier_notes ?? null,
        })),
        statusHistory: historyRes.rows.map((h) => ({
          id: h.id,
          fromStatus: h.from_status,
          toStatus: h.to_status,
          reason: h.reason,
          changedBy: h.changed_by,
          changedByName: h.changed_by_name,
          createdAt: h.created_at.toISOString(),
        })),
        auditLogs: auditRes.rows.map((a) => ({
          id: a.id,
          action: a.action,
          actorRole: a.actor_role,
          actorName: a.actor_name,
          beforeData: a.before_data,
          afterData: a.after_data,
          createdAt: a.created_at.toISOString(),
        })),
        whatsappNumber: settings.whatsappNumber,
        venueName: settings.name,
        venueAddress: settings.address,
      };
    },
    pool,
  );

  return { ok: true, data };
}

export async function listAdminCustomers(
  actor: AuthUser,
  searchQuery?: string,
  pool?: Pool,
): Promise<AdminServiceResult<AdminCustomerWithStats[]>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const dbPool = pool ?? getAppPool();
  const q = searchQuery?.trim();
  const normalizedPhone = q ? tryNormalizeIndonesianPhone(q) : null;
  const params: unknown[] = [];
  let searchClause = '';

  if (q) {
    params.push(`%${q}%`);
    const qIdx = params.length;
    if (normalizedPhone) {
      params.push(`%${normalizedPhone}%`);
      const pIdx = params.length;
      searchClause = `AND (u.name ILIKE $${qIdx} OR u.phone ILIKE $${qIdx} OR u.phone ILIKE $${pIdx} OR COALESCE(u.address, '') ILIKE $${qIdx})`;
    } else {
      searchClause = `AND (u.name ILIKE $${qIdx} OR u.phone ILIKE $${qIdx} OR COALESCE(u.address, '') ILIKE $${qIdx})`;
    }
  }

  const rows = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const res = await client.query<{
        id: string;
        name: string;
        phone: string;
        address: string | null;
        status: UserStatus;
        must_change_password: boolean;
        created_at: Date;
        booking_count: string | number;
      }>(
        `SELECT
           u.id, u.name, u.phone, u.address, u.status, u.must_change_password, u.created_at,
           (
             SELECT count(*)::int
             FROM bookings b
             WHERE b.user_id = u.id OR b.customer_phone = u.phone
           ) AS booking_count
         FROM users u
         WHERE u.role = 'customer' AND u.deleted_at IS NULL
         ${searchClause}
         ORDER BY u.created_at DESC
         LIMIT 200`,
        params,
      );
      return res.rows;
    },
    dbPool,
  );

  return {
    ok: true,
    data: rows.map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone,
      address: r.address,
      status: r.status,
      mustChangePassword: r.must_change_password,
      createdAt: r.created_at.toISOString(),
      bookingCount: Number(r.booking_count),
    })),
  };
}

export async function getAdminCustomerDetail(
  actor: AuthUser,
  customerId: string,
  pool: Pool = getAppPool(),
): Promise<AdminServiceResult<AdminCustomerDetail | null>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const data = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const custRes = await client.query<{
        id: string;
        name: string;
        phone: string;
        address: string | null;
        status: UserStatus;
        must_change_password: boolean;
        created_at: Date;
      }>(
        `SELECT id, name, phone, address, status, must_change_password, created_at
         FROM users
         WHERE id = $1 AND role = 'customer' AND deleted_at IS NULL
         LIMIT 1`,
        [customerId],
      );

      const cust = custRes.rows[0];
      if (!cust) return null;

      const [settings, bookingsRes] = await Promise.all([
        getVenueSettings(client),
        client.query<BookingRowRaw>(
          `SELECT ${BOOKING_SELECT_COLUMNS}
           FROM bookings
           WHERE user_id = $1 OR customer_phone = $2
           ORDER BY lower(time_range) DESC
           LIMIT 100`,
          [cust.id, cust.phone],
        ),
      ]);

      return {
        customer: {
          id: cust.id,
          name: cust.name,
          phone: cust.phone,
          address: cust.address,
          status: cust.status,
          mustChangePassword: cust.must_change_password,
          createdAt: cust.created_at.toISOString(),
        },
        bookings: bookingsRes.rows.map(mapAdminBookingRow),
        whatsappNumber: settings.whatsappNumber,
      };
    },
    pool,
  );

  return { ok: true, data };
}

export type AdminNotificationKind =
  'NEEDS_REVIEW' | 'STARTING_SOON' | 'NEW_BOOKING' | 'PENDING_PAYMENT' | 'UNPAID_BALANCE';

export interface AdminCheckinNotification {
  id: string;
  bookingCode: string;
  kind: AdminNotificationKind;
  title: string;
  message: string;
  customerName: string;
  customerPhone: string;
  startAt: string;
  endAt: string;
  createdAt: string;
  remainingAmount: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  source: BookingSource;
}

export interface AdminNotificationsOverview {
  generatedAt: string;
  counts: {
    totalAttention: number;
    newBookings: number;
    startingSoon: number;
    pendingPayment: number;
    unpaidBalance: number;
    needsReview: number;
  };
  notifications: AdminCheckinNotification[];
  actionableBookings: AdminBookingItem[];
  checkedInBookings?: AdminBookingItem[];
}

export async function getAdminCheckinNotifications(
  actor: AuthUser,
  pool: Pool = getAppPool(),
  now: Date = new Date(),
): Promise<AdminServiceResult<AdminNotificationsOverview>> {
  const denied = assertAdminOrOwner(actor);
  if (denied) return denied;

  const todayDate = getJakartaParts(now).localDate;
  const todayStart = jakartaDateHourToDate(todayDate, 0);
  const todayEnd = jakartaDateHourToDate(todayDate, 24);

  const data = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query('SELECT expire_stale_booking_holds(1::smallint, NULL)');

      const res = await client.query<BookingRowRaw>(
        `SELECT ${BOOKING_SELECT_COLUMNS}
         FROM bookings
         WHERE field_id = 1
           AND status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN')
           AND upper(time_range) >= $1::timestamptz
         ORDER BY lower(time_range) ASC
         LIMIT 120`,
        [todayStart.toISOString()],
      );

      const rows = res.rows.map(mapAdminBookingRow);
      const actionableBookings = rows.filter(
        (b) => b.status === 'CONFIRMED' || b.status === 'PENDING_PAYMENT',
      );
      const checkedInBookings = rows.filter((b) => b.status === 'CHECKED_IN');

      const priorityOrder: Record<AdminNotificationKind, number> = {
        NEEDS_REVIEW: 0,
        STARTING_SOON: 1,
        NEW_BOOKING: 2,
        PENDING_PAYMENT: 3,
        UNPAID_BALANCE: 4,
      };

      const notifications: AdminCheckinNotification[] = [];
      let newBookings = 0;
      let startingSoon = 0;
      let pendingPayment = 0;
      let unpaidBalance = 0;
      let needsReview = 0;

      for (const b of rows) {
        if (!b.startAt) continue;
        const createdMs = new Date(b.createdAt).getTime();
        const startMs = new Date(b.startAt).getTime();
        const isNew = now.getTime() - createdMs <= 2 * 3_600_000 && b.status !== 'CHECKED_IN';
        const isToday = startMs >= todayStart.getTime() && startMs < todayEnd.getTime();
        const minsUntilStart = (startMs - now.getTime()) / 60_000;
        const isStartingSoon =
          b.status === 'CONFIRMED' && minsUntilStart <= 60 && minsUntilStart >= -45;

        if (isNew) newBookings += 1;
        if (isStartingSoon) startingSoon += 1;
        if (b.status === 'PENDING_PAYMENT') pendingPayment += 1;
        if (b.remainingAmount > 0 && b.status !== 'CHECKED_IN') unpaidBalance += 1;
        if (b.needsAdminReview) needsReview += 1;

        let kind: AdminNotificationKind | null = null;
        let title = '';
        let message = '';

        if (b.needsAdminReview) {
          kind = 'NEEDS_REVIEW';
          title = 'Bukti Transfer Menunggu Konfirmasi';
          message =
            b.reviewNote ??
            'Pelanggan mengunggah bukti transfer manual. Periksa mutasi & konfirmasi pembayaran.';
        } else if (isStartingSoon) {
          kind = 'STARTING_SOON';
          title = minsUntilStart <= 0 ? 'Sudah Waktunya Check-in' : 'Segera Main (< 1 Jam)';
          message =
            b.remainingAmount > 0
              ? 'Jadwal hampir dimulai dan masih memiliki sisa tagihan DP.'
              : 'Pelanggan sudah lunas dan siap melakukan check-in di loket.';
        } else if (isNew) {
          kind = 'NEW_BOOKING';
          title = b.source === 'offline' ? 'Booking di Tempat Baru' : 'Booking Online Baru Masuk';
          message = `Pesanan baru atas nama ${b.customerName}${
            b.status === 'PENDING_PAYMENT' ? ' (menunggu pembayaran)' : ' (sudah terkonfirmasi)'
          }.`;
        } else if (b.status === 'PENDING_PAYMENT') {
          kind = 'PENDING_PAYMENT';
          title = 'Menunggu Pembayaran';
          message = 'Pelanggan belum menyelesaikan pembayaran DP/Lunas sebelum batas waktu.';
        } else if (isToday && b.status === 'CONFIRMED' && b.remainingAmount > 0) {
          kind = 'UNPAID_BALANCE';
          title = 'Jadwal Hari Ini · Masih Ada Sisa DP';
          message = 'Perlu pelunasan di loket sebelum jam bermain dimulai.';
        }

        if (kind) {
          notifications.push({
            id: `${kind}:${b.id}`,
            bookingCode: b.code,
            kind,
            title,
            message,
            customerName: b.customerName,
            customerPhone: b.customerPhone,
            startAt: b.startAt,
            endAt: b.endAt,
            createdAt: b.createdAt,
            remainingAmount: b.remainingAmount,
            status: b.status,
            paymentStatus: b.paymentStatus,
            source: b.source,
          });
        }
      }

      notifications.sort((a, b) => {
        const pDiff = priorityOrder[a.kind] - priorityOrder[b.kind];
        if (pDiff !== 0) return pDiff;
        if (a.kind === 'NEW_BOOKING') {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return new Date(a.startAt).getTime() - new Date(b.startAt).getTime();
      });

      return {
        generatedAt: now.toISOString(),
        counts: {
          totalAttention: notifications.length,
          newBookings,
          startingSoon,
          pendingPayment,
          unpaidBalance,
          needsReview,
        },
        notifications: notifications.slice(0, 30),
        actionableBookings,
        checkedInBookings,
      };
    },
    pool,
  );

  return { ok: true, data };
}

export async function getRescheduleSlotsForAdmin(
  actor: AuthUser,
  bookingCode: string,
  dateIso: string,
  options: { pool?: Pool; now?: Date } = {},
): Promise<AdminServiceResult<DayScheduleResponse>> {
  const denied = assertAdminOnly(actor);
  if (denied) return denied;

  const code = bookingCode.trim().toUpperCase();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_DATE',
      error: 'Format tanggal harus YYYY-MM-DD.',
    };
  }

  const now = options.now ?? new Date();
  const dbPool = options.pool ?? getAppPool();
  const currentHourFloor = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);
  const dayStart = jakartaDateHourToDate(dateIso, 0);
  const dayEnd = jakartaDateHourToDate(addIsoDays(dateIso, 1), 1);

  const data = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query('SELECT expire_stale_booking_holds(1::smallint, NULL)');

      const [{ settings, operatingHours, pricingRules, holidays, blackouts }, activeBookingsRes] =
        await Promise.all([
          getBookingQuoteInputs(client),
          client.query<{ time_range: string; status: BookingStatus }>(
            `SELECT time_range::text, status
             FROM bookings
             WHERE field_id = 1
               AND code <> $1
               AND status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED')
               AND NOT (status = 'PENDING_PAYMENT' AND expires_at IS NOT NULL AND expires_at <= $4::timestamptz)
               AND time_range && tstzrange($2::timestamptz, $3::timestamptz, '[)')`,
            [code, dayStart.toISOString(), dayEnd.toISOString(), now.toISOString()],
          ),
        ]);

      const occupancies: PublicOccupancy[] = [];
      for (const row of activeBookingsRes.rows) {
        const bounds = parseTstzrangeBounds(row.time_range);
        if (bounds) {
          occupancies.push({
            startAt: bounds.startAt,
            endAt: bounds.endAt,
            status: row.status === 'PENDING_PAYMENT' ? 'HOLD' : 'BOOKED',
          });
        }
      }

      const { isOpen, slots, lateNightExtension } = buildDayScheduleSlots({
        date: dateIso,
        now: currentHourFloor,
        settings,
        operatingHours,
        pricingRules,
        holidays,
        blackouts: blackouts.map((b) => ({
          id: b.id,
          startAt: new Date(b.startAt),
          endAt: new Date(b.endAt),
          reason: b.reason,
        })),
        occupancies,
      });

      return {
        date: dateIso,
        isOpen,
        minBookingHours: settings.minBookingHours,
        maxBookingHours: settings.maxBookingHours,
        maxAdvanceDays: settings.maxAdvanceDays,
        dpMode: settings.dpMode,
        dpMinPercent: settings.dpMinPercent,
        dpMinAmount: settings.dpMinAmount,
        dpNightMinAmount: settings.dpNightMinAmount ?? settings.dpMinAmount,
        holdMinutes: settings.holdMinutes,
        slots,
        lateNightExtension,
      };
    },
    dbPool,
  );

  return { ok: true, data };
}

export async function rescheduleBookingByAdmin(
  actor: AuthUser,
  input: unknown,
  meta: RequestMeta = {},
  options: { pool?: Pool; now?: Date } = {},
): Promise<AdminServiceResult<AdminBookingItem>> {
  const denied = assertAdminOnly(actor);
  if (denied) return denied;

  const parsed = rescheduleBookingSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Periksa kembali data pindah jam booking.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const code = parsed.data.bookingCode.trim().toUpperCase();
  const { date, startHour, hours, reason } = parsed.data;
  const newStartAt = jakartaDateHourToDate(date, startHour);
  const newEndAt = new Date(newStartAt.getTime() + hours * 3_600_000);
  const targetRange = `[${newStartAt.toISOString()}, ${newEndAt.toISOString()})`;
  const now = options.now ?? new Date();
  const todayDate = getJakartaParts(now).localDate;
  const dbPool = options.pool ?? getAppPool();

  if (date < todayDate) {
    return {
      ok: false,
      status: 400,
      code: 'PAST_DATE',
      error: 'Pindah jam hanya bisa dilakukan ke hari yang sama, hari besok, atau hari ke depannya.',
    };
  }

  try {
    const result = await withDbContext(
      { userId: actor.id, role: actor.role },
      async (client) => {
        await client.query('SELECT expire_stale_booking_holds(1::smallint, $1::tstzrange)', [
          targetRange,
        ]);

        const currentRes = await client.query<BookingRowRaw>(
          `SELECT ${BOOKING_SELECT_COLUMNS}
           FROM bookings
           WHERE code = $1
           FOR UPDATE`,
          [code],
        );
        const current = currentRes.rows[0];
        if (!current) {
          return {
            ok: false as const,
            status: 404,
            code: 'NOT_FOUND',
            error: `Booking ${code} tidak ditemukan.`,
          };
        }

        if (current.status !== 'CONFIRMED' && current.status !== 'PENDING_PAYMENT') {
          return {
            ok: false as const,
            status: 400,
            code: 'INVALID_BOOKING_STATUS',
            error:
              'Hanya booking berstatus Menunggu Pembayaran atau Terkonfirmasi yang dapat dipindah jam.',
          };
        }

        const oldBounds = parseTstzrangeBounds(current.time_range);
        if (
          oldBounds &&
          oldBounds.startAt.getTime() === newStartAt.getTime() &&
          oldBounds.endAt.getTime() === newEndAt.getTime()
        ) {
          return {
            ok: false as const,
            status: 400,
            code: 'SAME_SCHEDULE',
            error: 'Jadwal tujuan sama persis dengan jadwal booking saat ini.',
          };
        }

        const { settings, operatingHours, pricingRules, holidays, blackouts } =
          await getBookingQuoteInputs(client);

        const currentHourFloor = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);
        const ruleCheck = validateBookingRules({
          startAt: newStartAt,
          endAt: newEndAt,
          now: currentHourFloor,
          settings: {
            minBookingHours: settings.minBookingHours,
            maxBookingHours: settings.maxBookingHours,
            maxAdvanceDays: settings.maxAdvanceDays,
          },
          operatingHours,
          blackouts: blackouts.map((b) => ({
            id: b.id,
            startAt: new Date(b.startAt),
            endAt: new Date(b.endAt),
            reason: b.reason,
          })),
        });

        if (!ruleCheck.valid) {
          return {
            ok: false as const,
            status: 400,
            code: ruleCheck.code,
            error: ruleCheck.message,
          };
        }

        const conflictRes = await client.query<{ code: string }>(
          `SELECT code
           FROM bookings
           WHERE field_id = 1
             AND id <> $1
             AND status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED')
             AND NOT (status = 'PENDING_PAYMENT' AND expires_at IS NOT NULL AND expires_at <= $3::timestamptz)
             AND time_range && $2::tstzrange
           LIMIT 1`,
          [current.id, targetRange, now.toISOString()],
        );
        if (conflictRes.rows[0]) {
          return {
            ok: false as const,
            status: 409,
            code: 'SLOT_CONFLICT',
            error: `Jam tujuan sudah terisi oleh booking ${conflictRes.rows[0].code}. Pilih jam yang masih kosong.`,
          };
        }

        const priceQuote = calculateBookingPrice({
          startAt: newStartAt,
          endAt: newEndAt,
          rules: pricingRules,
          holidays,
        });
        const nextTotalAmount = priceQuote.totalAmount;
        const nextPaymentStatus = derivePaymentStatus(nextTotalAmount, current.paid_amount);

        const updatedRes = await client.query<BookingRowRaw>(
          `UPDATE bookings
           SET time_range = $1::tstzrange,
               total_amount = $2,
               payment_status = $3,
               version = version + 1
           WHERE id = $4
           RETURNING ${BOOKING_SELECT_COLUMNS}`,
          [targetRange, nextTotalAmount, nextPaymentStatus, current.id],
        );
        const updated = updatedRes.rows[0]!;

        const oldScheduleText = oldBounds
          ? formatJakartaSchedule(oldBounds.startAt.toISOString(), oldBounds.endAt.toISOString())
          : current.time_range;
        const newScheduleText = formatJakartaSchedule(
          newStartAt.toISOString(),
          newEndAt.toISOString(),
        );
        const historyReason = reason
          ? `Pindah jam: ${oldScheduleText} -> ${newScheduleText} (${reason})`
          : `Pindah jam: ${oldScheduleText} -> ${newScheduleText}`;

        await client.query(
          `INSERT INTO booking_status_history (booking_id, from_status, to_status, reason, changed_by)
           VALUES ($1, $2, $3, $4, $5)`,
          [current.id, current.status, current.status, historyReason, actor.id],
        );

        await writeAuditLog(
          {
            actorId: actor.id,
            actorRole: actor.role,
            action: 'BOOKING_RESCHEDULED',
            entity: 'bookings',
            entityId: current.id,
            beforeData: {
              code: current.code,
              startAt: oldBounds?.startAt.toISOString() ?? null,
              endAt: oldBounds?.endAt.toISOString() ?? null,
              totalAmount: current.total_amount,
              paymentStatus: current.payment_status,
            },
            afterData: {
              code: updated.code,
              startAt: newStartAt.toISOString(),
              endAt: newEndAt.toISOString(),
              totalAmount: updated.total_amount,
              paymentStatus: updated.payment_status,
              reason: reason ?? null,
            },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          client,
        );

        return { ok: true as const, data: mapAdminBookingRow(updated) };
      },
      dbPool,
    );

    return result;
  } catch (error) {
    const pgErr = error as { code?: string };
    if (pgErr?.code === '23P01') {
      return {
        ok: false,
        status: 409,
        code: 'SLOT_CONFLICT',
        error: 'Slot jam tujuan baru saja terisi oleh booking lain. Silakan pilih jam kosong lainnya.',
      };
    }
    throw error;
  }
}

export async function updatePaymentMethodByAdmin(
  actor: AuthUser,
  input: unknown,
  meta: RequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<
  AdminServiceResult<{
    booking: AdminBookingItem;
    payment: {
      id: string;
      type: PaymentType;
      method: PaymentMethod;
      provider: string | null;
      channel: CashierPaymentChannel;
      fromChannel: CashierPaymentChannel;
      amount: number;
    };
  }>
> {
  const denied = assertAdminOnly(actor);
  if (denied) return denied;

  const parsed = updatePaymentMethodSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data perubahan metode pembayaran tidak valid.',
    };
  }

  const { bookingCode, paymentId, paymentMethod: targetChannel, reason } = parsed.data;
  const targetMeta = resolveCashierPaymentChannel(targetChannel);
  const nowIso = new Date().toISOString();

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const booking = await lockBookingByCode(client, bookingCode);
      if (!booking) {
        return {
          ok: false as const,
          status: 404,
          code: 'BOOKING_NOT_FOUND',
          error: 'Booking tidak ditemukan.',
        };
      }

      if (booking.status === 'CANCELLED' || booking.status === 'EXPIRED') {
        return {
          ok: false as const,
          status: 409,
          code: 'INVALID_BOOKING_STATE',
          error: 'Metode pembayaran tidak dapat diubah pada booking yang dibatalkan atau kedaluwarsa.',
        };
      }

      const payRes = await client.query<{
        id: string;
        type: PaymentType;
        method: PaymentMethod;
        provider: string | null;
        amount: number;
        status: PaymentRecordStatus;
        proof_submitted_at: Date | null;
      }>(
        `SELECT id, type, method, provider, amount, status, proof_submitted_at
         FROM payments
         WHERE id = $1 AND booking_id = $2
         FOR UPDATE`,
        [paymentId, booking.id],
      );
      const payment = payRes.rows[0];
      if (!payment) {
        return {
          ok: false as const,
          status: 404,
          code: 'PAYMENT_NOT_FOUND',
          error: 'Catatan pembayaran tidak ditemukan.',
        };
      }

      if (payment.status !== 'PAID' && payment.status !== 'PENDING') {
        return {
          ok: false as const,
          status: 409,
          code: 'PAYMENT_STATUS_INVALID',
          error:
            'Metode pembayaran hanya dapat diubah untuk transaksi berstatus Berhasil atau Menunggu Konfirmasi.',
        };
      }

      const currentChannel = resolveChannelFromPayment(payment.method, payment.provider);
      if (currentChannel === targetChannel) {
        return {
          ok: false as const,
          status: 400,
          code: 'SAME_PAYMENT_METHOD',
          error: `Metode pembayaran sudah tercatat sebagai ${targetMeta.label}.`,
        };
      }

      const isCustomerOnline =
        Boolean(payment.proof_submitted_at) ||
        payment.provider === 'manual_transfer' ||
        payment.provider === 'manual_qris';
      const nextMethod: PaymentMethod = targetChannel === 'cash' ? 'cash' : 'online';
      const nextProvider: string | null =
        targetChannel === 'cash'
          ? null
          : targetChannel === 'qris'
            ? isCustomerOnline
              ? 'manual_qris'
              : 'qris_kasir'
            : isCustomerOnline
              ? 'manual_transfer'
              : 'manual_transfer_kasir';

      const currentMeta = resolveCashierPaymentChannel(currentChannel);

      const updatedPayRes = await client.query<{
        id: string;
        type: PaymentType;
        method: PaymentMethod;
        provider: string | null;
        amount: number;
      }>(
        `UPDATE payments
         SET method = $1,
             provider = $2,
             raw_payload = CASE
               WHEN jsonb_typeof(raw_payload) = 'object' THEN raw_payload
               ELSE '{}'::jsonb
             END || $3::jsonb,
             updated_at = now()
         WHERE id = $4
         RETURNING id, type, method, provider, amount`,
        [
          nextMethod,
          nextProvider,
          JSON.stringify({
            channel: targetChannel,
            lastMethodChange: {
              fromChannel: currentChannel,
              fromMethod: payment.method,
              fromProvider: payment.provider,
              toChannel: targetChannel,
              toMethod: nextMethod,
              toProvider: nextProvider,
              reason: reason || null,
              changedBy: actor.id,
              changedAt: nowIso,
            },
          }),
          payment.id,
        ],
      );
      const updatedPay = updatedPayRes.rows[0]!;

      const typeLabel = getPaymentTypeLabel(payment.type);
      const historyReason = reason
        ? `Ubah metode pembayaran ${typeLabel} (${formatIdr(payment.amount)}): ${currentMeta.label} -> ${targetMeta.label} (${reason})`
        : `Ubah metode pembayaran ${typeLabel} (${formatIdr(payment.amount)}): ${currentMeta.label} -> ${targetMeta.label}`;

      await client.query(
        `INSERT INTO booking_status_history (booking_id, from_status, to_status, reason, changed_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [booking.id, booking.status, booking.status, historyReason, actor.id],
      );

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'PAYMENT_METHOD_UPDATED',
          entity: 'payments',
          entityId: payment.id,
          beforeData: {
            bookingCode: booking.code,
            paymentType: payment.type,
            amount: payment.amount,
            method: payment.method,
            provider: payment.provider,
            channel: currentChannel,
          },
          afterData: {
            bookingCode: booking.code,
            paymentType: updatedPay.type,
            amount: updatedPay.amount,
            method: updatedPay.method,
            provider: updatedPay.provider,
            channel: targetChannel,
            reason: reason || null,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: {
          booking: mapAdminBookingRow(booking),
          payment: {
            id: updatedPay.id,
            type: updatedPay.type,
            method: updatedPay.method,
            provider: updatedPay.provider,
            channel: targetChannel,
            fromChannel: currentChannel,
            amount: updatedPay.amount,
          },
        },
      };
    },
    pool,
  );
}
