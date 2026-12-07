import type { Pool } from 'pg';
import { z } from 'zod';
import { getAppPool } from '@/db/pool';
import { withDbContext } from '@/db/context';
import type { BookingSource, BookingStatus, PaymentStatus, PaymentType } from '@/db/types';
import { writeAuditLog } from '@/lib/audit';
import { generateBookingCode } from '@/lib/booking-code';
import type { AuthUser } from '@/modules/auth/session';
import { getBookingQuoteInputs } from '@/modules/venue/service';
import { calculateBookingPrice, calculateMinimumDp } from './pricing';
import { validateBookingRules } from './rules';
import {
  fetchPublicOccupancies,
  findNearestAvailableSlots,
  jakartaDateHourToDate,
  parseTstzrangeBounds,
  type SuggestedSlot,
} from './schedule';

export const createBookingSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal harus format YYYY-MM-DD'),
  startHour: z.coerce.number().int().min(0).max(23),
  hours: z.coerce.number().int().min(1).max(24),
  paymentChoice: z.enum(['DP', 'FULL']),
  dpAmount: z.preprocess(
    (v) => (v === undefined || v === null || v === '' ? undefined : v),
    z.coerce.number().int().optional(),
  ),
  acceptNoRefundPolicy: z.literal(true, {
    error: 'Anda wajib menyetujui kebijakan DP & tanpa refund',
  }),
});

export interface CreatedBookingResult {
  ok: true;
  booking: {
    id: string;
    code: string;
    status: BookingStatus;
    startAt: string;
    endAt: string;
    totalAmount: number;
    minDpAmount: number;
    plannedPayAmount: number;
    expiresAt: string;
    policyVersion: string;
  };
}

export interface CreateBookingFailure {
  ok: false;
  status: number;
  code: 'VALIDATION_ERROR' | 'RULE_VIOLATION' | 'SLOT_TAKEN';
  error: string;
  suggestions?: SuggestedSlot[];
}

export interface CustomerBookingItem {
  id: string;
  code: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  source: BookingSource;
  startAt: string;
  endAt: string;
  totalAmount: number;
  paidAmount: number;
  plannedPayAmount: number | null;
  expiresAt: string | null;
  policyVersion: string;
  createdAt: string;
  needsAdminReview?: boolean;
  reviewNote?: string | null;
  pendingProofSubmitted?: boolean;
  rejectedProofReason?: string | null;
  rejectedPaymentType?: PaymentType | null;
}

export async function createCustomerBooking(
  actor: AuthUser,
  input: unknown,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  options: { pool?: Pool; now?: Date } = {},
): Promise<CreatedBookingResult | CreateBookingFailure> {
  const parsed = createBookingSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Periksa kembali data pesanan Anda.',
    };
  }

  const { date, startHour, hours, paymentChoice, dpAmount } = parsed.data;
  const startAt = jakartaDateHourToDate(date, startHour);
  const endAt = new Date(startAt.getTime() + hours * 3_600_000);
  const targetRange = `[${startAt.toISOString()}, ${endAt.toISOString()})`;
  const now = options.now ?? new Date();
  const dbPool = options.pool ?? getAppPool();

  try {
    const created = await withDbContext(
      { userId: actor.id, role: actor.role },
      async (client) => {
        // Lepaskan hold kedaluwarsa di dalam transaksi yang sama sebelum INSERT
        await client.query('SELECT expire_stale_booking_holds(1::smallint, $1::tstzrange)', [
          targetRange,
        ]);

        const { settings, operatingHours, pricingRules, holidays, blackouts } =
          await getBookingQuoteInputs(client);

        const ruleCheck = validateBookingRules({
          startAt,
          endAt,
          now,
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
            kind: 'failure' as const,
            failure: {
              ok: false as const,
              status: 400,
              code: 'RULE_VIOLATION' as const,
              error: ruleCheck.message,
            },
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

        const plannedPayAmount =
          paymentChoice === 'FULL' ? priceQuote.totalAmount : (dpAmount ?? minDpAmount);

        if (plannedPayAmount < minDpAmount || plannedPayAmount > priceQuote.totalAmount) {
          return {
            kind: 'failure' as const,
            failure: {
              ok: false as const,
              status: 400,
              code: 'VALIDATION_ERROR' as const,
              error: `Nominal pembayaran harus antara Rp${minDpAmount.toLocaleString('id-ID')} dan Rp${priceQuote.totalAmount.toLocaleString('id-ID')}.`,
            },
          };
        }

        const expiresAt = new Date(now.getTime() + settings.holdMinutes * 60_000);
        let insertedRow:
          | {
              id: string;
              code: string;
              status: BookingStatus;
              total_amount: number;
              planned_pay_amount: number;
              expires_at: Date;
              policy_version: string;
            }
          | undefined;

        for (let attempt = 0; attempt < 5; attempt += 1) {
          const code = generateBookingCode(7);
          const savepoint = `sp_booking_code_${attempt}`;
          await client.query(`SAVEPOINT ${savepoint}`);
          try {
            const res = await client.query<{
              id: string;
              code: string;
              status: BookingStatus;
              total_amount: number;
              planned_pay_amount: number;
              expires_at: Date;
              policy_version: string;
            }>(
              `INSERT INTO bookings (
                 code, field_id, user_id, customer_name, customer_phone,
                 time_range, status, total_amount, paid_amount, planned_pay_amount,
                 payment_status, expires_at, source, created_by,
                 policy_version, policy_accepted_at
               )
               VALUES (
                 $1, 1, $2, $3, $4,
                 $5::tstzrange, 'PENDING_PAYMENT', $6, 0, $7,
                 'UNPAID', $8, 'online', $2,
                 $9, $10
               )
               RETURNING id, code, status, total_amount, planned_pay_amount, expires_at, policy_version`,
              [
                code,
                actor.id,
                actor.name,
                actor.phone,
                targetRange,
                priceQuote.totalAmount,
                plannedPayAmount,
                expiresAt.toISOString(),
                settings.policyVersion,
                now.toISOString(),
              ],
            );
            insertedRow = res.rows[0];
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
          throw new Error('Gagal menghasilkan kode booking unik.');
        }

        await client.query(
          `INSERT INTO booking_status_history (booking_id, from_status, to_status, reason, changed_by)
           VALUES ($1, NULL, 'PENDING_PAYMENT', 'CUSTOMER_CHECKOUT', $2)`,
          [insertedRow.id, actor.id],
        );

        await writeAuditLog(
          {
            actorId: actor.id,
            actorRole: actor.role,
            action: 'BOOKING_CREATED',
            entity: 'bookings',
            entityId: insertedRow.id,
            afterData: {
              code: insertedRow.code,
              startAt: startAt.toISOString(),
              endAt: endAt.toISOString(),
              totalAmount: insertedRow.total_amount,
              plannedPayAmount: insertedRow.planned_pay_amount,
              minDpAmount,
              policyVersion: insertedRow.policy_version,
            },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          client,
        );

        return {
          kind: 'success' as const,
          booking: {
            id: insertedRow.id,
            code: insertedRow.code,
            status: insertedRow.status,
            startAt: startAt.toISOString(),
            endAt: endAt.toISOString(),
            totalAmount: insertedRow.total_amount,
            minDpAmount,
            plannedPayAmount: insertedRow.planned_pay_amount,
            expiresAt: insertedRow.expires_at.toISOString(),
            policyVersion: insertedRow.policy_version,
          },
        };
      },
      dbPool,
    );

    if (created.kind === 'failure') {
      return created.failure;
    }

    return { ok: true, booking: created.booking };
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
        error: 'Maaf, slot waktu tersebut baru saja diambil atau sedang ditahan pengguna lain.',
        suggestions,
      };
    }
    throw error;
  }
}

interface CustomerBookingQueryRow {
  id: string;
  code: string;
  status: BookingStatus;
  payment_status: PaymentStatus;
  source: BookingSource;
  time_range: string;
  total_amount: number;
  paid_amount: number;
  planned_pay_amount: number | null;
  expires_at: Date | null;
  policy_version: string;
  created_at: Date;
  needs_admin_review?: boolean;
  review_note?: string | null;
  pending_proof_submitted?: boolean;
  latest_proof_status?: string | null;
  latest_proof_type?: PaymentType | null;
  latest_rejected_reason?: string | null;
}

const CUSTOMER_BOOKING_SELECT_SQL = `
  SELECT
    b.id,
    b.code,
    b.status,
    b.payment_status,
    b.source,
    b.time_range::text,
    b.total_amount,
    b.paid_amount,
    b.planned_pay_amount,
    b.expires_at,
    b.policy_version,
    b.created_at,
    b.needs_admin_review,
    b.review_note,
    EXISTS (
      SELECT 1
      FROM payments p
      WHERE p.booking_id = b.id
        AND p.status = 'PENDING'
        AND p.proof_submitted_at IS NOT NULL
    ) AS pending_proof_submitted,
    latest_proof.status AS latest_proof_status,
    latest_proof.type AS latest_proof_type,
    latest_proof.proof_rejected_reason AS latest_rejected_reason
  FROM bookings b
  LEFT JOIN LATERAL (
    SELECT p.status, p.type, p.proof_rejected_reason
    FROM payments p
    WHERE p.booking_id = b.id
      AND (
        p.status = 'PAID'
        OR (p.status = 'PENDING' AND p.proof_submitted_at IS NOT NULL)
        OR (p.status = 'FAILED' AND p.proof_rejected_reason IS NOT NULL)
      )
    ORDER BY COALESCE(p.paid_at, p.proof_submitted_at, p.updated_at, p.created_at) DESC, p.created_at DESC
    LIMIT 1
  ) latest_proof ON true
`;

function mapBookingRow(row: CustomerBookingQueryRow): CustomerBookingItem {
  const bounds = parseTstzrangeBounds(row.time_range);
  const pendingProofSubmitted = Boolean(row.pending_proof_submitted);
  const hasUnresolvedRejection =
    !pendingProofSubmitted &&
    row.payment_status !== 'PAID' &&
    row.latest_proof_status === 'FAILED' &&
    Boolean(row.latest_rejected_reason);

  return {
    id: row.id,
    code: row.code,
    status: row.status,
    paymentStatus: row.payment_status,
    source: row.source,
    startAt: bounds ? bounds.startAt.toISOString() : '',
    endAt: bounds ? bounds.endAt.toISOString() : '',
    totalAmount: row.total_amount,
    paidAmount: row.paid_amount,
    plannedPayAmount: row.planned_pay_amount,
    expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
    policyVersion: row.policy_version,
    createdAt: row.created_at.toISOString(),
    needsAdminReview: Boolean(row.needs_admin_review),
    reviewNote: row.review_note ?? null,
    pendingProofSubmitted,
    rejectedProofReason: hasUnresolvedRejection ? (row.latest_rejected_reason ?? null) : null,
    rejectedPaymentType: hasUnresolvedRejection ? (row.latest_proof_type ?? null) : null,
  };
}

export async function listCustomerBookings(
  actor: AuthUser,
  pool: Pool = getAppPool(),
): Promise<CustomerBookingItem[]> {
  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      // Bersihkan hold kedaluwarsa milik customer agar status di tab langsung akurat
      await client.query(
        `UPDATE bookings
         SET status = 'EXPIRED', version = version + 1, updated_at = now()
         WHERE user_id = $1
           AND status = 'PENDING_PAYMENT'
           AND expires_at IS NOT NULL
           AND expires_at <= now()`,
        [actor.id],
      );

      const res = await client.query<CustomerBookingQueryRow>(
        `${CUSTOMER_BOOKING_SELECT_SQL}
         WHERE b.user_id = $1
         ORDER BY b.created_at DESC`,
        [actor.id],
      );
      return res.rows.map(mapBookingRow);
    },
    pool,
  );
}

export async function getCustomerBookingByCode(
  actor: AuthUser,
  code: string,
  pool: Pool = getAppPool(),
): Promise<CustomerBookingItem | null> {
  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const res = await client.query<CustomerBookingQueryRow>(
        `${CUSTOMER_BOOKING_SELECT_SQL}
         WHERE upper(b.code) = upper($1)
         LIMIT 1`,
        [code],
      );
      const row = res.rows[0];
      return row ? mapBookingRow(row) : null;
    },
    pool,
  );
}
