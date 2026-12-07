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
  settlementAmount: number;
  onlineAmount: number;
  cashAmount: number;
}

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
  remainingAmount: number;
  refereeName?: string | null;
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
  settlementReceived: number;
  onlineReceived: number;
  cashReceived: number;
  remainingReceivable: number;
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

  const period = resolveReportPeriod(filter, scope.maxHistoryDays, options.now ?? new Date());
  const rangeStart = jakartaDateHourToDate(period.fromDate, 0);
  const rangeEnd = jakartaDateHourToDate(period.toDate, 24);
  const rangeLiteral = `[${rangeStart.toISOString()}, ${rangeEnd.toISOString()})`;
  const readonlyPool = options.pool ?? getReadonlyPool();

  const raw = await withReadonlyQuery(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const [opHoursRes, blackoutsRes, bookingsRes, paymentsRes] = await Promise.all([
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
          referee_name?: string | null;
        }>(
          `SELECT
             id, code, status, payment_status, source,
             customer_name, customer_phone, time_range::text,
             total_amount, paid_amount, referee_name
           FROM bookings
           WHERE field_id = 1
             AND (
               time_range && $1::tstzrange
               OR EXISTS (
                 SELECT 1 FROM payments p
                 WHERE p.booking_id = bookings.id
                   AND COALESCE(p.paid_at, p.created_at) >= $2::timestamptz
                   AND COALESCE(p.paid_at, p.created_at) < $3::timestamptz
               )
               OR EXISTS (
                 SELECT 1 FROM booking_status_history h
                 WHERE h.booking_id = bookings.id
                   AND h.to_status IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'NO_SHOW', 'CANCELLED')
                   AND h.created_at >= $2::timestamptz
                   AND h.created_at < $3::timestamptz
               )
             )
           ORDER BY lower(time_range) ASC`,
          [rangeLiteral, rangeStart.toISOString(), rangeEnd.toISOString()],
        ),
        client.query<{
          id: string;
          booking_code: string;
          customer_name: string;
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
             AND COALESCE(p.paid_at, p.created_at) >= $1::timestamptz
             AND COALESCE(p.paid_at, p.created_at) < $2::timestamptz
           ORDER BY COALESCE(p.paid_at, p.created_at) DESC`,
          [rangeStart.toISOString(), rangeEnd.toISOString()],
        ),
      ]);

      return {
        opHours: opHoursRes.rows,
        blackouts: blackoutsRes.rows,
        bookings: bookingsRes.rows,
        payments: paymentsRes.rows,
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
      settlementAmount: 0,
      onlineAmount: 0,
      cashAmount: 0,
    });
    void dayStart;
    void dayEnd;
  }

  let activeBookings = 0;
  let confirmedBookings = 0;
  let checkedInBookings = 0;
  let completedBookings = 0;
  let pendingPaymentBookings = 0;
  let cancelledBookings = 0;
  let expiredBookings = 0;
  let noShowBookings = 0;
  let bookedHours = 0;
  let totalBookingValue = 0;
  let remainingReceivable = 0;

  const bookingRows: ReportBookingRow[] = [];

  for (const row of raw.bookings) {
    const bounds = parseTstzrangeBounds(row.time_range);
    const startMs = bounds ? bounds.startAt.getTime() : 0;
    const endMs = bounds ? bounds.endAt.getTime() : 0;
    const clampedStartMs = Math.max(startMs, rangeStart.getTime());
    const clampedEndMs = Math.min(endMs, rangeEnd.getTime());
    const hoursInPeriod = Math.max(0, (clampedEndMs - clampedStartMs) / 3_600_000);
    const totalHours = Math.max(0, (endMs - startMs) / 3_600_000);

    if (row.status === 'CONFIRMED') confirmedBookings += 1;
    if (row.status === 'CHECKED_IN') checkedInBookings += 1;
    if (row.status === 'COMPLETED') completedBookings += 1;
    if (row.status === 'PENDING_PAYMENT') pendingPaymentBookings += 1;
    if (row.status === 'CANCELLED') cancelledBookings += 1;
    if (row.status === 'EXPIRED') expiredBookings += 1;
    if (row.status === 'NO_SHOW') noShowBookings += 1;

    const occupiesSlot =
      row.status === 'CONFIRMED' ||
      row.status === 'CHECKED_IN' ||
      row.status === 'COMPLETED' ||
      row.status === 'NO_SHOW';

    if (row.status !== 'CANCELLED' && row.status !== 'EXPIRED') {
      activeBookings += 1;
      if (scope.canViewFinancialSummary) {
        totalBookingValue += row.total_amount;
      }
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
            if (row.status !== 'CANCELLED' && row.status !== 'EXPIRED') {
              point.bookingCount += 1;
            }
            if (occupiesSlot) {
              point.bookedHours += (e - s) / 3_600_000;
            }
          }
        }
      }
    }

    const remaining = Math.max(0, row.total_amount - row.paid_amount);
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
      remainingAmount: scope.canViewFinancialSummary ? remaining : 0,
      refereeName: row.referee_name?.trim() ? row.referee_name.trim().replace(/\s+/g, ' ') : null,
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
  let settlementReceived = 0;
  let onlineReceived = 0;
  let cashReceived = 0;
  const paymentRows: ReportPaymentRow[] = [];

  for (const p of raw.payments) {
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
      });
    }

    if (p.status !== 'PAID' || !scope.canViewFinancialSummary) {
      continue;
    }

    totalRevenue += p.amount;
    if (p.type === 'DP') {
      dpReceived += p.amount;
    } else {
      settlementReceived += p.amount;
    }
    if (p.method === 'online') {
      onlineReceived += p.amount;
    } else {
      cashReceived += p.amount;
    }

    if (p.paid_at) {
      const localDate = getJakartaParts(p.paid_at).localDate;
      const point = dailyMap.get(localDate);
      if (point) {
        point.revenue += p.amount;
        if (p.type === 'DP') point.dpAmount += p.amount;
        else point.settlementAmount += p.amount;
        if (p.method === 'online') point.onlineAmount += p.amount;
        else point.cashAmount += p.amount;
      }
    }
  }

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

  return {
    ok: true,
    data: {
      period,
      scope,
      metrics: {
        totalBookings: raw.bookings.length,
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
        settlementReceived,
        onlineReceived,
        cashReceived,
        remainingReceivable,
      },
      dailySeries,
      bookings: bookingRows,
      payments: paymentRows,
      referees,
    },
  };
}
