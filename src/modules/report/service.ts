import type { Pool } from 'pg';
import { withReadonlyQuery } from '@/db/context';
import { getReadonlyPool } from '@/db/pool';
import type {
  BookingSource,
  BookingStatus,
  PaymentMethod,
  PaymentRecordStatus,
  PaymentStatus,
  PaymentType,
} from '@/db/types';
import { addIsoDays } from '@/lib/format';
import { isNoRefereeValue } from '@/lib/labels';
import type { AuthUser } from '@/modules/auth/session';
import { getJakartaParts, normalizeTimeString } from '@/modules/booking/pricing';
import { jakartaDateHourToDate, parseTstzrangeBounds } from '@/modules/booking/schedule';
import { getReportScopeForRole, maskPhoneForReport, type ReportRoleScope } from './config';

export type ReportPeriodMode = 'daily' | 'monthly' | 'range';

export interface ReportFilterInput {
  mode?: ReportPeriodMode;
  date?: string; // YYYY-MM-DD (untuk mode 'daily')
  month?: string; // YYYY-MM (untuk mode 'monthly')
  from?: string; // YYYY-MM-DD (untuk mode 'range')
  to?: string; // YYYY-MM-DD (untuk mode 'range')
}

export interface ReportDailyPoint {
  date: string;
  label: string;
  bookingCount: number;
  bookedHours: number;
  availableOperatingHours: number;
  occupancyPercent: number;
  revenue: number;
  dpAmount: number;
  dpSamePeriodAmount?: number;
  dpOtherPeriodAmount?: number;
  settlementAmount: number;
  onlineAmount: number;
  transferAmount?: number;
  qrisAmount?: number;
  cashAmount: number;
}

export type ReportSettlementChannel = 'cash' | 'transfer' | 'qris';

export interface ReportBookingRow {
  id: string;
  code: string;
  startAt: string;
  endAt: string;
  hours: number;
  customerName: string;
  customerPhone: string;
  source: BookingSource;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  totalAmount: number;
  paidAmount: number;
  dpAmount?: number;
  settlementAmount?: number;
  remainingAmount: number;
  refereeName?: string | null;
  settlementPaymentChannel?: ReportSettlementChannel | null;
  settlementPaymentLabel?: string | null;
}

export interface ReportRefereeRow {
  refereeName: string;
  matches: number;
  hours: number;
}

export interface ReportPaymentRow {
  id: string;
  bookingCode: string;
  customerName: string;
  type: PaymentType;
  method: PaymentMethod;
  provider: string | null;
  amount: number;
  status: PaymentRecordStatus;
  paidAt: string | null;
  receivedByName: string | null;
  bookingStartAt?: string | null;
  isOtherPeriodBooking?: boolean;
  isBookingSettled?: boolean;
}

export interface ReportSummaryMetrics {
  totalBookings: number;
  activeBookings: number;
  confirmedBookings: number;
  checkedInBookings: number;
  completedBookings: number;
  pendingPaymentBookings: number;
  cancelledBookings: number;
  expiredBookings: number;
  noShowBookings: number;
  bookedHours: number;
  availableOperatingHours: number;
  occupancyPercent: number;
  totalBookingValue: number;
  totalRevenue: number;
  dpReceived: number;
  dpSamePeriodReceived?: number;
  dpOtherPeriodReceived?: number;
  dpOtherPeriodCash?: number;
  dpOtherPeriodTransfer?: number;
  dpOtherPeriodQris?: number;
  scheduledDpTotal?: number;
  scheduledSettlementTotal?: number;
  scheduledPaidTotal?: number;
  settlementReceived: number;
  onlineReceived: number;
  transferReceived?: number;
  qrisReceived?: number;
  cashReceived: number;
  remainingReceivable: number;
}

export interface ReportCanteenItemRow {
  id: string;
  name: string;
  category: string;
  unit: string;
  unitPrice: number;
  openingStock: number;
  periodIn: number;
  periodOut: number;
  closingStock: number;
  currentStock: number;
  minStock: number;
  isActive: boolean;
  estimatedRevenue: number;
}

export interface ReportCanteenSaleRow {
  id: string;
  receiptCode: string;
  customerName: string;
  paymentMethod: 'cash' | 'transfer' | 'qris';
  totalAmount: number;
  saleDate: string;
  cashierName: string | null;
  createdAt: string;
  itemsSummary: string;
  totalUnits: number;
}

export interface ReportCanteenDailyRow {
  date: string;
  revenue: number;
  cashRevenue: number;
  transferRevenue?: number;
  qrisRevenue?: number;
  nonCashRevenue: number;
  transactionsCount: number;
  inUnits: number;
  outUnits: number;
}

export interface ReportCanteenData {
  summary: {
    totalRevenue: number;
    cashRevenue: number;
    transferRevenue: number;
    qrisRevenue: number;
    nonCashRevenue: number;
    transactionsCount: number;
    totalInUnits: number;
    totalOutUnits: number;
    activeItems: number;
    totalItems: number;
    totalCurrentUnits: number;
  };
  items: ReportCanteenItemRow[];
  sales: ReportCanteenSaleRow[];
  dailySeries: ReportCanteenDailyRow[];
}

export interface OperationalReportData {
  period: {
    mode: ReportPeriodMode;
    fromDate: string;
    toDate: string;
    label: string;
  };
  scope: ReportRoleScope;
  metrics: ReportSummaryMetrics;
  dailySeries: ReportDailyPoint[];
  bookings: ReportBookingRow[];
  payments: ReportPaymentRow[];
  referees?: ReportRefereeRow[];
  canteen?: ReportCanteenData;
}

export type ReportResult<T> =
  { ok: true; data: T } | { ok: false; status: number; code: string; error: string };

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH_RE = /^\d{4}-\d{2}$/;

function daysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export function resolveReportPeriod(
  input: ReportFilterInput = {},
  maxHistoryDays: number | null = null,
  now: Date = new Date(),
): {
  mode: ReportPeriodMode;
  fromDate: string;
  toDate: string;
  label: string;
} {
  const today = getJakartaParts(now).localDate;
  const mode: ReportPeriodMode =
    input.mode === 'monthly' || input.mode === 'range' || input.mode === 'daily'
      ? input.mode
      : 'daily';

  let fromDate = today;
  let toDate = today;
  let label = today;

  if (mode === 'daily') {
    const d = input.date && ISO_DATE_RE.test(input.date) ? input.date : today;
    fromDate = d;
    toDate = d;
    label = `Harian (${d})`;
  } else if (mode === 'monthly') {
    const mStr = input.month && ISO_MONTH_RE.test(input.month) ? input.month : today.slice(0, 7);
    const [y, m] = mStr.split('-').map(Number);
    const lastDay = daysInMonth(y!, m!);
    fromDate = `${mStr}-01`;
    toDate = `${mStr}-${String(lastDay).padStart(2, '0')}`;
    label = `Bulanan (${mStr})`;
  } else {
    const rawFrom = input.from && ISO_DATE_RE.test(input.from) ? input.from : addIsoDays(today, -6);
    const rawTo = input.to && ISO_DATE_RE.test(input.to) ? input.to : today;
    if (rawFrom <= rawTo) {
      fromDate = rawFrom;
      toDate = rawTo;
    } else {
      fromDate = rawTo;
      toDate = rawFrom;
    }
    label = `${fromDate} s/d ${toDate}`;
  }

  // Batasi rentang maksimal 366 hari agar query tetap ringan
  const maxAllowedTo = addIsoDays(fromDate, 365);
  if (toDate > maxAllowedTo) {
    toDate = maxAllowedTo;
  }

  if (maxHistoryDays !== null && maxHistoryDays > 0) {
    const earliest = addIsoDays(today, -maxHistoryDays);
    if (fromDate < earliest) {
      fromDate = earliest;
    }
    if (toDate < fromDate) {
      toDate = fromDate;
    }
  }

  return { mode, fromDate, toDate, label };
}

function listIsoDatesBetween(fromDate: string, toDate: string): string[] {
  const result: string[] = [];
  let cursor = fromDate;
  while (cursor <= toDate) {
    result.push(cursor);
    cursor = addIsoDays(cursor, 1);
  }
  return result;
}

export async function getOperationalReport(
  actor: AuthUser,
  filter: ReportFilterInput = {},
  options: { pool?: Pool; now?: Date } = {},
): Promise<ReportResult<OperationalReportData>> {
  const scope = getReportScopeForRole(actor.role);
  if (!scope) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Laporan hanya dapat diakses oleh Admin atau Owner.',
    };
  }

  const nowDate = options.now ?? new Date();
  const period = resolveReportPeriod(filter, scope.maxHistoryDays, nowDate);
  const rangeStart = jakartaDateHourToDate(period.fromDate, 0);
  const rangeEnd = jakartaDateHourToDate(period.toDate, 24);
  const rangeLiteral = `[${rangeStart.toISOString()}, ${rangeEnd.toISOString()})`;
  const nowIso = nowDate.toISOString();
  const readonlyPool = options.pool ?? getReadonlyPool();

  const raw = await withReadonlyQuery(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const [
        opHoursRes,
        blackoutsRes,
        bookingsRes,
        paymentsRes,
        canteenItemsRes,
        canteenMovementsAggRes,
        canteenSalesRes,
        canteenSaleItemsRes,
      ] = await Promise.all([
        client.query<{
          day_of_week: number;
          open_time: string;
          close_time: string;
          is_open: boolean;
        }>(
          `SELECT day_of_week, open_time::text, close_time::text, is_open
           FROM operating_hours
           ORDER BY day_of_week ASC`,
        ),
        client.query<{ start_at: Date; end_at: Date }>(
          `SELECT start_at, end_at
           FROM blackouts
           WHERE field_id = 1
             AND start_at < $2::timestamptz
             AND end_at > $1::timestamptz`,
          [rangeStart.toISOString(), rangeEnd.toISOString()],
        ),
        client.query<{
          id: string;
          code: string;
          status: BookingStatus;
          payment_status: PaymentStatus;
          source: BookingSource;
          customer_name: string;
          customer_phone: string;
          time_range: string;
          total_amount: number;
          paid_amount: number;
          expires_at?: Date | null;
          referee_name?: string | null;
          booking_dp_paid?: number | null;
          booking_settlement_paid?: number | null;
          settlement_payment_method?: PaymentMethod | null;
          settlement_payment_provider?: string | null;
        }>(
          `SELECT
             b.id, b.code, b.status, b.payment_status, b.source,
             b.customer_name, b.customer_phone, b.time_range::text,
             b.total_amount, b.paid_amount, b.expires_at, b.referee_name,
             (
               SELECT COALESCE(SUM(p.amount), 0)::int
               FROM payments p
               WHERE p.booking_id = b.id
                 AND p.status = 'PAID'
                 AND p.type = 'DP'
             ) AS booking_dp_paid,
             (
               SELECT COALESCE(SUM(p.amount), 0)::int
               FROM payments p
               WHERE p.booking_id = b.id
                 AND p.status = 'PAID'
                 AND p.type = 'PELUNASAN'
             ) AS booking_settlement_paid,
             (
               SELECT p.method
               FROM payments p
               WHERE p.booking_id = b.id
                 AND p.status = 'PAID'
                 AND (p.type = 'PELUNASAN' OR b.payment_status = 'PAID')
               ORDER BY (CASE WHEN p.type = 'PELUNASAN' THEN 0 ELSE 1 END) ASC, COALESCE(p.paid_at, p.created_at) DESC
               LIMIT 1
             ) AS settlement_payment_method,
             (
               SELECT p.provider
               FROM payments p
               WHERE p.booking_id = b.id
                 AND p.status = 'PAID'
                 AND (p.type = 'PELUNASAN' OR b.payment_status = 'PAID')
               ORDER BY (CASE WHEN p.type = 'PELUNASAN' THEN 0 ELSE 1 END) ASC, COALESCE(p.paid_at, p.created_at) DESC
               LIMIT 1
             ) AS settlement_payment_provider
           FROM bookings b
           WHERE b.field_id = 1
             AND b.status NOT IN ('CANCELLED', 'EXPIRED')
             AND NOT (b.status = 'PENDING_PAYMENT' AND b.expires_at IS NOT NULL AND b.expires_at <= $2::timestamptz)
             AND b.time_range && $1::tstzrange
           ORDER BY lower(b.time_range) ASC`,
          [rangeLiteral, nowIso],
        ),
        client.query<{
          id: string;
          booking_code: string;
          customer_name: string;
          booking_status?: BookingStatus;
          booking_expires_at?: Date | null;
          booking_time_range?: string;
          booking_total_amount?: number;
          booking_paid_amount?: number;
          booking_paid_by_period_end?: number;
          type: PaymentType;
          method: PaymentMethod;
          provider: string | null;
          amount: number;
          status: PaymentRecordStatus;
          paid_at: Date | null;
          received_by_name: string | null;
        }>(
          `SELECT
             p.id,
             b.code AS booking_code,
             b.customer_name,
             b.status AS booking_status,
             b.expires_at AS booking_expires_at,
             b.time_range::text AS booking_time_range,
             b.total_amount AS booking_total_amount,
             b.paid_amount AS booking_paid_amount,
             (
               SELECT COALESCE(SUM(p2.amount), 0)::int
               FROM payments p2
               WHERE p2.booking_id = b.id
                 AND p2.status = 'PAID'
                 AND COALESCE(p2.paid_at, p2.created_at) < $2::timestamptz
             ) AS booking_paid_by_period_end,
             p.type,
             p.method,
             p.provider,
             p.amount,
             p.status,
             p.paid_at,
             u.name AS received_by_name
           FROM payments p
           JOIN bookings b ON b.id = p.booking_id
           LEFT JOIN users u ON u.id = p.received_by
           WHERE b.field_id = 1
             AND b.status NOT IN ('CANCELLED', 'EXPIRED')
             AND NOT (b.status = 'PENDING_PAYMENT' AND b.expires_at IS NOT NULL AND b.expires_at <= $3::timestamptz)
             AND COALESCE(p.paid_at, p.created_at) >= $1::timestamptz
             AND COALESCE(p.paid_at, p.created_at) < $2::timestamptz
           ORDER BY COALESCE(p.paid_at, p.created_at) DESC`,
          [rangeStart.toISOString(), rangeEnd.toISOString(), nowIso],
        ),
        client.query<{
          id: string;
          name: string;
          category: string;
          unit: string;
          unit_price: number;
          current_stock: number;
          min_stock: number;
          is_active: boolean;
        }>(
          `SELECT id, name, category, unit, unit_price, current_stock, min_stock, is_active
           FROM canteen_items
           ORDER BY is_active DESC, lower(name) ASC`,
        ),
        client.query<{
          item_id: string;
          stock_date: string;
          in_qty: number;
          out_qty: number;
        }>(
          `SELECT
             item_id,
             stock_date::text AS stock_date,
             COALESCE(SUM(quantity) FILTER (WHERE movement_type = 'IN'), 0)::int AS in_qty,
             COALESCE(SUM(quantity) FILTER (WHERE movement_type = 'OUT'), 0)::int AS out_qty
           FROM canteen_stock_movements
           WHERE stock_date >= $1::date
           GROUP BY item_id, stock_date`,
          [period.fromDate],
        ),
        client.query<{
          id: string;
          receipt_code: string;
          customer_name: string;
          payment_method: 'cash' | 'transfer' | 'qris';
          total_amount: number;
          sale_date: string;
          cashier_name: string | null;
          created_at: Date;
        }>(
          `SELECT
             id, receipt_code, customer_name, payment_method,
             total_amount, sale_date::text AS sale_date, cashier_name, created_at
           FROM canteen_sales
           WHERE sale_date >= $1::date AND sale_date <= $2::date
           ORDER BY sale_date DESC, created_at DESC
           LIMIT 500`,
          [period.fromDate, period.toDate],
        ),
        client.query<{
          sale_id: string;
          item_id: string | null;
          item_name: string;
          item_unit: string;
          unit_price: number;
          quantity: number;
          subtotal: number;
        }>(
          `SELECT
             si.sale_id, si.item_id, si.item_name, si.item_unit,
             si.unit_price, si.quantity, si.subtotal
           FROM canteen_sale_items si
           JOIN canteen_sales s ON s.id = si.sale_id
           WHERE s.sale_date >= $1::date AND s.sale_date <= $2::date
           ORDER BY si.created_at ASC, si.item_name ASC`,
          [period.fromDate, period.toDate],
        ),
      ]);

      return {
        opHours: opHoursRes.rows,
        blackouts: blackoutsRes.rows,
        bookings: bookingsRes.rows,
        payments: paymentsRes.rows,
        canteenItems: canteenItemsRes.rows,
        canteenMovementsAgg: canteenMovementsAggRes.rows,
        canteenSales: canteenSalesRes.rows,
        canteenSaleItems: canteenSaleItemsRes.rows,
      };
    },
    readonlyPool,
  );

  const days = listIsoDatesBetween(period.fromDate, period.toDate);
  const dailyMap = new Map<string, ReportDailyPoint>();

  for (const dateStr of days) {
    const dayStart = jakartaDateHourToDate(dateStr, 0);
    const dayEnd = jakartaDateHourToDate(dateStr, 24);
    const { dayOfWeek } = getJakartaParts(dayStart);
    const op = raw.opHours.find((h) => h.day_of_week === dayOfWeek);

    let availHours = 0;
    if (op?.is_open) {
      const openHour = Number(normalizeTimeString(op.open_time).slice(0, 2));
      const closeHour = Number(normalizeTimeString(op.close_time).slice(0, 2));
      const opStartMs = jakartaDateHourToDate(dateStr, openHour).getTime();
      const opEndMs = jakartaDateHourToDate(dateStr, closeHour).getTime();
      let blockedMs = 0;
      for (const blk of raw.blackouts) {
        const s = Math.max(opStartMs, blk.start_at.getTime());
        const e = Math.min(opEndMs, blk.end_at.getTime());
        if (e > s) {
          blockedMs += e - s;
        }
      }
      availHours = Math.max(0, (opEndMs - opStartMs - blockedMs) / 3_600_000);
    }

    dailyMap.set(dateStr, {
      date: dateStr,
      label: dateStr.slice(5), // MM-DD ringkas untuk sumbu grafik
      bookingCount: 0,
      bookedHours: 0,
      availableOperatingHours: Number(availHours.toFixed(1)),
      occupancyPercent: 0,
      revenue: 0,
      dpAmount: 0,
      dpSamePeriodAmount: 0,
      dpOtherPeriodAmount: 0,
      settlementAmount: 0,
      onlineAmount: 0,
      transferAmount: 0,
      qrisAmount: 0,
      cashAmount: 0,
    });
    void dayStart;
    void dayEnd;
  }

  let totalBookings = 0;
  let activeBookings = 0;
  let confirmedBookings = 0;
  let checkedInBookings = 0;
  let completedBookings = 0;
  let pendingPaymentBookings = 0;
  const cancelledBookings = 0;
  const expiredBookings = 0;
  let noShowBookings = 0;
  let bookedHours = 0;
  let totalBookingValue = 0;
  let remainingReceivable = 0;

  const bookingRows: ReportBookingRow[] = [];
  const cancelledOrExpiredCodes = new Set<string>();
  const bookingMetaByCode = new Map<
    string,
    {
      startAt: Date | null;
      endAt: Date | null;
      status: BookingStatus;
      totalAmount: number;
      paidAmount: number;
    }
  >();

  const resolveSettlementChannel = (
    method: PaymentMethod | null | undefined,
    provider: string | null | undefined,
  ): { channel: ReportSettlementChannel; label: string } | null => {
    if (!method) return null;
    if (method === 'cash') {
      return { channel: 'cash', label: 'Tunai' };
    }
    if (provider === 'manual_qris' || provider === 'qris_kasir') {
      return { channel: 'qris', label: 'QRIS' };
    }
    return { channel: 'transfer', label: 'Transfer Bank' };
  };

  // Fallback map dari raw.payments untuk pelunasan & rincian DP/Pelunasan per booking
  const fallbackSettlementByCode = new Map<
    string,
    { method: PaymentMethod; provider: string | null; isExplicitSettlement: boolean }
  >();
  const fallbackPaidBreakdownByCode = new Map<
    string,
    { dpPaid: number; settlementPaid: number }
  >();
  for (const p of raw.payments) {
    if (p.status !== 'PAID') continue;
    const isExplicit = p.type === 'PELUNASAN';
    const existing = fallbackSettlementByCode.get(p.booking_code);
    if (!existing || (isExplicit && !existing.isExplicitSettlement)) {
      fallbackSettlementByCode.set(p.booking_code, {
        method: p.method,
        provider: p.provider,
        isExplicitSettlement: isExplicit,
      });
    }
    const breakdown = fallbackPaidBreakdownByCode.get(p.booking_code) ?? {
      dpPaid: 0,
      settlementPaid: 0,
    };
    if (isExplicit) {
      breakdown.settlementPaid += Number(p.amount);
    } else {
      breakdown.dpPaid += Number(p.amount);
    }
    fallbackPaidBreakdownByCode.set(p.booking_code, breakdown);
  }

  for (const row of raw.bookings) {
    const isExpiredHold =
      row.status === 'PENDING_PAYMENT' &&
      row.expires_at != null &&
      new Date(row.expires_at).getTime() <= nowDate.getTime();
    if (row.status === 'CANCELLED' || row.status === 'EXPIRED' || isExpiredHold) {
      cancelledOrExpiredCodes.add(row.code);
      continue;
    }

    const bounds = parseTstzrangeBounds(row.time_range);
    bookingMetaByCode.set(row.code, {
      startAt: bounds?.startAt ?? null,
      endAt: bounds?.endAt ?? null,
      status: row.status,
      totalAmount: row.total_amount,
      paidAmount: row.paid_amount,
    });

    const startMs = bounds ? bounds.startAt.getTime() : 0;
    const endMs = bounds ? bounds.endAt.getTime() : 0;
    const isScheduledInPeriod =
      !bounds || (endMs > rangeStart.getTime() && startMs < rangeEnd.getTime());
    if (!isScheduledInPeriod) {
      continue;
    }

    const clampedStartMs = Math.max(startMs, rangeStart.getTime());
    const clampedEndMs = Math.min(endMs, rangeEnd.getTime());
    const hoursInPeriod = Math.max(0, (clampedEndMs - clampedStartMs) / 3_600_000);
    const totalHours = Math.max(0, (endMs - startMs) / 3_600_000);

    totalBookings += 1;
    if (row.status === 'CONFIRMED') confirmedBookings += 1;
    if (row.status === 'CHECKED_IN') checkedInBookings += 1;
    if (row.status === 'COMPLETED') completedBookings += 1;
    if (row.status === 'PENDING_PAYMENT') pendingPaymentBookings += 1;
    if (row.status === 'NO_SHOW') noShowBookings += 1;

    const occupiesSlot =
      row.status === 'CONFIRMED' ||
      row.status === 'CHECKED_IN' ||
      row.status === 'COMPLETED' ||
      row.status === 'NO_SHOW';

    activeBookings += 1;
    if (scope.canViewFinancialSummary) {
      totalBookingValue += row.total_amount;
    }

    if (
      row.status === 'PENDING_PAYMENT' ||
      row.status === 'CONFIRMED' ||
      row.status === 'CHECKED_IN'
    ) {
      if (scope.canViewFinancialSummary) {
        remainingReceivable += Math.max(0, row.total_amount - row.paid_amount);
      }
    }

    if (occupiesSlot) {
      bookedHours += hoursInPeriod;
    }

    if (bounds) {
      for (const dateStr of days) {
        const dStartMs = jakartaDateHourToDate(dateStr, 0).getTime();
        const dEndMs = jakartaDateHourToDate(dateStr, 24).getTime();
        const s = Math.max(startMs, dStartMs);
        const e = Math.min(endMs, dEndMs);
        if (e > s) {
          const point = dailyMap.get(dateStr);
          if (point) {
            point.bookingCount += 1;
            if (occupiesSlot) {
              point.bookedHours += (e - s) / 3_600_000;
            }
          }
        }
      }
    }

    const remaining = Math.max(0, row.total_amount - row.paid_amount);
    const isSettledBooking = row.payment_status === 'PAID' || remaining === 0;
    const fallbackPay = fallbackSettlementByCode.get(row.code);
    const fallbackBreakdown = fallbackPaidBreakdownByCode.get(row.code);
    const settlementSource = row.settlement_payment_method
      ? { method: row.settlement_payment_method, provider: row.settlement_payment_provider }
      : isSettledBooking && fallbackPay
        ? { method: fallbackPay.method, provider: fallbackPay.provider }
        : fallbackPay?.isExplicitSettlement
          ? { method: fallbackPay.method, provider: fallbackPay.provider }
          : null;
    const settlementInfo =
      scope.canViewFinancialSummary && settlementSource
        ? resolveSettlementChannel(settlementSource.method, settlementSource.provider)
        : null;

    let dpAmount = 0;
    let settlementAmount = 0;
    if (scope.canViewFinancialSummary) {
      const hasDbBreakdown =
        row.booking_dp_paid !== undefined &&
        row.booking_dp_paid !== null &&
        row.booking_settlement_paid !== undefined &&
        row.booking_settlement_paid !== null;

      if (hasDbBreakdown) {
        dpAmount = Math.max(0, Number(row.booking_dp_paid));
        settlementAmount = Math.max(0, Number(row.booking_settlement_paid));
      } else if (fallbackBreakdown && (fallbackBreakdown.dpPaid > 0 || fallbackBreakdown.settlementPaid > 0)) {
        dpAmount = fallbackBreakdown.dpPaid;
        settlementAmount = fallbackBreakdown.settlementPaid;
        // Jika paid_amount > jumlah pembayaran pada jendela periode (misal DP dibayar kemarin),
        // selisihnya merupakan DP yang dibayar di hari sebelumnya.
        const diff = Math.max(0, row.paid_amount - (dpAmount + settlementAmount));
        if (diff > 0) {
          dpAmount += diff;
        }
      } else if (row.paid_amount > 0) {
        if (isSettledBooking) {
          settlementAmount = row.paid_amount;
        } else {
          dpAmount = row.paid_amount;
        }
      }
    }

    bookingRows.push({
      id: row.id,
      code: row.code,
      startAt: bounds ? bounds.startAt.toISOString() : '',
      endAt: bounds ? bounds.endAt.toISOString() : '',
      hours: Number(totalHours.toFixed(1)),
      customerName: row.customer_name,
      customerPhone: scope.canViewCustomerPhone
        ? row.customer_phone
        : maskPhoneForReport(row.customer_phone),
      source: row.source,
      status: row.status,
      paymentStatus: row.payment_status,
      totalAmount: scope.canViewFinancialSummary ? row.total_amount : 0,
      paidAmount: scope.canViewFinancialSummary ? row.paid_amount : 0,
      dpAmount,
      settlementAmount,
      remainingAmount: scope.canViewFinancialSummary ? remaining : 0,
      refereeName: row.referee_name?.trim() ? row.referee_name.trim().replace(/\s+/g, ' ') : null,
      settlementPaymentChannel: settlementInfo?.channel ?? null,
      settlementPaymentLabel: settlementInfo?.label ?? null,
    });
  }

  const refereeAcc = new Map<string, { refereeName: string; matches: number; hours: number }>();
  for (const row of bookingRows) {
    if (!row.refereeName || isNoRefereeValue(row.refereeName)) continue;
    if (row.status !== 'CHECKED_IN' && row.status !== 'COMPLETED') continue;
    const key = row.refereeName.toLowerCase();
    const cur = refereeAcc.get(key) ?? { refereeName: row.refereeName, matches: 0, hours: 0 };
    cur.refereeName = row.refereeName;
    cur.matches += 1;
    cur.hours += row.hours;
    refereeAcc.set(key, cur);
  }
  const referees: ReportRefereeRow[] = Array.from(refereeAcc.values())
    .map((r) => ({
      refereeName: r.refereeName,
      matches: r.matches,
      hours: Number(r.hours.toFixed(2)),
    }))
    .sort((a, b) => b.hours - a.hours || a.refereeName.localeCompare(b.refereeName, 'id'));

  let totalRevenue = 0;
  let dpReceived = 0;
  let dpSamePeriodReceived = 0;
  let dpOtherPeriodReceived = 0;
  let dpOtherPeriodCash = 0;
  let dpOtherPeriodTransfer = 0;
  let dpOtherPeriodQris = 0;
  let settlementReceived = 0;
  let onlineReceived = 0;
  let transferReceived = 0;
  let qrisReceived = 0;
  let cashReceived = 0;
  const paymentRows: ReportPaymentRow[] = [];

  for (const p of raw.payments) {
    const meta = bookingMetaByCode.get(p.booking_code);
    const bStatus = p.booking_status ?? meta?.status;
    const isExpiredHold =
      bStatus === 'PENDING_PAYMENT' &&
      p.booking_expires_at != null &&
      new Date(p.booking_expires_at).getTime() <= nowDate.getTime();
    if (
      cancelledOrExpiredCodes.has(p.booking_code) ||
      bStatus === 'CANCELLED' ||
      bStatus === 'EXPIRED' ||
      isExpiredHold
    ) {
      continue;
    }

    const bBounds = p.booking_time_range
      ? parseTstzrangeBounds(p.booking_time_range)
      : meta?.startAt && meta?.endAt
        ? { startAt: meta.startAt, endAt: meta.endAt }
        : null;
    const isBookingInPeriod =
      !bBounds ||
      (bBounds.endAt.getTime() > rangeStart.getTime() &&
        bBounds.startAt.getTime() < rangeEnd.getTime());
    const bookingTotal = p.booking_total_amount ?? meta?.totalAmount ?? 0;
    const paidByPeriodEnd = p.booking_paid_by_period_end ?? meta?.paidAmount ?? 0;
    const isSettledByPeriodEnd = bookingTotal > 0 && paidByPeriodEnd >= bookingTotal;

    if (scope.canViewPaymentBreakdown) {
      paymentRows.push({
        id: p.id,
        bookingCode: p.booking_code,
        customerName: p.customer_name,
        type: p.type,
        method: p.method,
        provider: p.provider,
        amount: scope.canViewFinancialSummary ? p.amount : 0,
        status: p.status,
        paidAt: p.paid_at ? p.paid_at.toISOString() : null,
        receivedByName: p.received_by_name,
        bookingStartAt: bBounds ? bBounds.startAt.toISOString() : null,
        isOtherPeriodBooking: !isBookingInPeriod,
        isBookingSettled: isSettledByPeriodEnd,
      });
    }

    if (p.status !== 'PAID' || !scope.canViewFinancialSummary) {
      continue;
    }

    const isQrisPayment = p.provider === 'manual_qris' || p.provider === 'qris_kasir';
    const isFullOrSettlement =
      p.type === 'PELUNASAN' || (bookingTotal > 0 && p.amount >= bookingTotal);

    // DP yang masuk di periode ini untuk jadwal hari berbeda dipisahkan dan TIDAK dijumlahkan
    // ke total pendapatan maupun total DP main hari/periode ini.
    if (!isBookingInPeriod && !isFullOrSettlement) {
      if (!isSettledByPeriodEnd) {
        dpOtherPeriodReceived += p.amount;
        if (p.method === 'cash') {
          dpOtherPeriodCash += p.amount;
        } else if (isQrisPayment) {
          dpOtherPeriodQris += p.amount;
        } else {
          dpOtherPeriodTransfer += p.amount;
        }
        if (p.paid_at) {
          const localDate = getJakartaParts(p.paid_at).localDate;
          const point = dailyMap.get(localDate);
          if (point) {
            point.dpOtherPeriodAmount = (point.dpOtherPeriodAmount ?? 0) + p.amount;
          }
        }
      }
      continue;
    }

    totalRevenue += p.amount;
    if (p.method === 'online') {
      onlineReceived += p.amount;
      if (isQrisPayment) {
        qrisReceived += p.amount;
      } else {
        transferReceived += p.amount;
      }
    } else {
      cashReceived += p.amount;
    }

    if (isFullOrSettlement) {
      settlementReceived += p.amount;
    } else if (!isSettledByPeriodEnd) {
      dpReceived += p.amount;
      dpSamePeriodReceived += p.amount;
    }

    if (p.paid_at) {
      const localDate = getJakartaParts(p.paid_at).localDate;
      const point = dailyMap.get(localDate);
      if (point) {
        point.revenue += p.amount;
        if (p.method === 'online') {
          point.onlineAmount += p.amount;
          if (isQrisPayment) {
            point.qrisAmount = (point.qrisAmount ?? 0) + p.amount;
          } else {
            point.transferAmount = (point.transferAmount ?? 0) + p.amount;
          }
        } else {
          point.cashAmount += p.amount;
        }

        if (isFullOrSettlement) {
          point.settlementAmount += p.amount;
        } else if (!isSettledByPeriodEnd) {
          point.dpAmount += p.amount;
          point.dpSamePeriodAmount = (point.dpSamePeriodAmount ?? 0) + p.amount;
        }
      }
    }
  }

  const scheduledDpTotal = scope.canViewFinancialSummary
    ? bookingRows.reduce((sum, b) => sum + (b.dpAmount ?? 0), 0)
    : 0;
  const scheduledSettlementTotal = scope.canViewFinancialSummary
    ? bookingRows.reduce((sum, b) => sum + (b.settlementAmount ?? 0), 0)
    : 0;
  const scheduledPaidTotal = scope.canViewFinancialSummary
    ? bookingRows.reduce((sum, b) => sum + b.paidAmount, 0)
    : 0;

  let totalAvailableOperatingHours = 0;
  const dailySeries: ReportDailyPoint[] = [];
  for (const point of dailyMap.values()) {
    totalAvailableOperatingHours += point.availableOperatingHours;
    point.bookedHours = Number(point.bookedHours.toFixed(1));
    point.occupancyPercent =
      point.availableOperatingHours > 0
        ? Math.min(
            100,
            Number(((point.bookedHours / point.availableOperatingHours) * 100).toFixed(1)),
          )
        : 0;
    dailySeries.push(point);
  }

  const occupancyPercent =
    totalAvailableOperatingHours > 0
      ? Math.min(100, Number(((bookedHours / totalAvailableOperatingHours) * 100).toFixed(1)))
      : 0;

  // Agregasi laporan kantin pada periode yang sama
  const canteenMovByItemDate = new Map<
    string,
    Map<string, { inQty: number; outQty: number }>
  >();
  const canteenDailyMovMap = new Map<string, { inUnits: number; outUnits: number }>();

  for (const agg of raw.canteenMovementsAgg) {
    let perItem = canteenMovByItemDate.get(agg.item_id);
    if (!perItem) {
      perItem = new Map<string, { inQty: number; outQty: number }>();
      canteenMovByItemDate.set(agg.item_id, perItem);
    }
    perItem.set(agg.stock_date, {
      inQty: Number(agg.in_qty),
      outQty: Number(agg.out_qty),
    });

    if (agg.stock_date >= period.fromDate && agg.stock_date <= period.toDate) {
      const dMov = canteenDailyMovMap.get(agg.stock_date) ?? { inUnits: 0, outUnits: 0 };
      dMov.inUnits += Number(agg.in_qty);
      dMov.outUnits += Number(agg.out_qty);
      canteenDailyMovMap.set(agg.stock_date, dMov);
    }
  }

  const canteenSaleItemsBySaleId = new Map<
    string,
    Array<{ itemName: string; quantity: number; subtotal: number; itemId: string | null }>
  >();
  const canteenSoldRevenueByItemId = new Map<string, number>();

  for (const line of raw.canteenSaleItems) {
    const list = canteenSaleItemsBySaleId.get(line.sale_id) ?? [];
    list.push({
      itemName: line.item_name,
      quantity: Number(line.quantity),
      subtotal: Number(line.subtotal),
      itemId: line.item_id,
    });
    canteenSaleItemsBySaleId.set(line.sale_id, list);

    if (line.item_id) {
      canteenSoldRevenueByItemId.set(
        line.item_id,
        (canteenSoldRevenueByItemId.get(line.item_id) ?? 0) + Number(line.subtotal),
      );
    }
  }

  const canteenItems: ReportCanteenItemRow[] = raw.canteenItems.map((item) => {
    const perItem = canteenMovByItemDate.get(item.id);
    let netAfterToDate = 0;
    let periodIn = 0;
    let periodOut = 0;
    if (perItem) {
      for (const [d, stat] of perItem.entries()) {
        if (d > period.toDate) {
          netAfterToDate += stat.inQty - stat.outQty;
        } else if (d >= period.fromDate && d <= period.toDate) {
          periodIn += stat.inQty;
          periodOut += stat.outQty;
        }
      }
    }
    const closingStock = Math.max(0, Number(item.current_stock) - netAfterToDate);
    const openingStock = Math.max(0, closingStock - (periodIn - periodOut));
    const unitPrice = Number(item.unit_price ?? 0);
    const recordedRevenue = canteenSoldRevenueByItemId.get(item.id);

    return {
      id: item.id,
      name: item.name,
      category: item.category,
      unit: item.unit,
      unitPrice,
      openingStock,
      periodIn,
      periodOut,
      closingStock,
      currentStock: Number(item.current_stock),
      minStock: Number(item.min_stock),
      isActive: item.is_active,
      estimatedRevenue: recordedRevenue ?? periodOut * unitPrice,
    };
  });

  let canteenCashRevenue = 0;
  let canteenTransferRevenue = 0;
  let canteenQrisRevenue = 0;
  const canteenDailySalesMap = new Map<
    string,
    {
      revenue: number;
      cashRevenue: number;
      transferRevenue: number;
      qrisRevenue: number;
      nonCashRevenue: number;
      transactionsCount: number;
    }
  >();

  const canteenSales: ReportCanteenSaleRow[] = raw.canteenSales.map((s) => {
    const lines = canteenSaleItemsBySaleId.get(s.id) ?? [];
    const totalAmount = scope.canViewFinancialSummary ? Number(s.total_amount) : 0;
    const totalUnits = lines.reduce((sum, l) => sum + l.quantity, 0);
    const itemsSummary = lines.map((l) => `${l.itemName} x${l.quantity}`).join(', ') || '-';

    if (scope.canViewFinancialSummary) {
      if (s.payment_method === 'cash') canteenCashRevenue += totalAmount;
      else if (s.payment_method === 'qris') canteenQrisRevenue += totalAmount;
      else canteenTransferRevenue += totalAmount;

      const dSale = canteenDailySalesMap.get(s.sale_date) ?? {
        revenue: 0,
        cashRevenue: 0,
        transferRevenue: 0,
        qrisRevenue: 0,
        nonCashRevenue: 0,
        transactionsCount: 0,
      };
      dSale.revenue += totalAmount;
      if (s.payment_method === 'cash') {
        dSale.cashRevenue += totalAmount;
      } else {
        dSale.nonCashRevenue += totalAmount;
        if (s.payment_method === 'qris') dSale.qrisRevenue += totalAmount;
        else dSale.transferRevenue += totalAmount;
      }
      dSale.transactionsCount += 1;
      canteenDailySalesMap.set(s.sale_date, dSale);
    }

    return {
      id: s.id,
      receiptCode: s.receipt_code,
      customerName: s.customer_name,
      paymentMethod: s.payment_method,
      totalAmount,
      saleDate: s.sale_date,
      cashierName: s.cashier_name,
      createdAt: s.created_at.toISOString(),
      itemsSummary,
      totalUnits,
    };
  });

  const canteenTotalRevenue = canteenCashRevenue + canteenTransferRevenue + canteenQrisRevenue;
  const canteenDailySeries: ReportCanteenDailyRow[] = days.map((d) => {
    const s = canteenDailySalesMap.get(d);
    const m = canteenDailyMovMap.get(d);
    return {
      date: d,
      revenue: s?.revenue ?? 0,
      cashRevenue: s?.cashRevenue ?? 0,
      transferRevenue: s?.transferRevenue ?? 0,
      qrisRevenue: s?.qrisRevenue ?? 0,
      nonCashRevenue: s?.nonCashRevenue ?? 0,
      transactionsCount: s?.transactionsCount ?? 0,
      inUnits: m?.inUnits ?? 0,
      outUnits: m?.outUnits ?? 0,
    };
  });

  const activeCanteenItems = canteenItems.filter((i) => i.isActive);
  const canteen: ReportCanteenData = {
    summary: {
      totalRevenue: canteenTotalRevenue,
      cashRevenue: canteenCashRevenue,
      transferRevenue: canteenTransferRevenue,
      qrisRevenue: canteenQrisRevenue,
      nonCashRevenue: canteenTransferRevenue + canteenQrisRevenue,
      transactionsCount: canteenSales.length,
      totalInUnits: canteenItems.reduce((sum, i) => sum + i.periodIn, 0),
      totalOutUnits: canteenItems.reduce((sum, i) => sum + i.periodOut, 0),
      activeItems: activeCanteenItems.length,
      totalItems: canteenItems.length,
      totalCurrentUnits: activeCanteenItems.reduce((sum, i) => sum + i.currentStock, 0),
    },
    items: canteenItems,
    sales: canteenSales,
    dailySeries: canteenDailySeries,
  };

  return {
    ok: true,
    data: {
      period,
      scope,
      metrics: {
        totalBookings,
        activeBookings,
        confirmedBookings,
        checkedInBookings,
        completedBookings,
        pendingPaymentBookings,
        cancelledBookings,
        expiredBookings,
        noShowBookings,
        bookedHours: Number(bookedHours.toFixed(1)),
        availableOperatingHours: Number(totalAvailableOperatingHours.toFixed(1)),
        occupancyPercent,
        totalBookingValue,
        totalRevenue,
        dpReceived,
        dpSamePeriodReceived,
        dpOtherPeriodReceived,
        dpOtherPeriodCash,
        dpOtherPeriodTransfer,
        dpOtherPeriodQris,
        scheduledDpTotal,
        scheduledSettlementTotal,
        scheduledPaidTotal,
        settlementReceived,
        onlineReceived,
        transferReceived,
        qrisReceived,
        cashReceived,
        remainingReceivable,
      },
      dailySeries,
      bookings: bookingRows,
      payments: paymentRows,
      referees,
      canteen,
    },
  };
}
