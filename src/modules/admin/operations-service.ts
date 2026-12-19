import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { withDbContext } from '@/db/context';
import { getAppPool } from '@/db/pool';
import type { BookingStatus } from '@/db/types';
import { writeAuditLog } from '@/lib/audit';
import { addIsoDays } from '@/lib/format';
import { isNoRefereeValue, NO_REFEREE_VALUE } from '@/lib/labels';
import type { AuthUser } from '@/modules/auth/session';
import { getJakartaParts } from '@/modules/booking/pricing';
import { jakartaDateHourToDate, parseTstzrangeBounds } from '@/modules/booking/schedule';
import { computeRefereeFee, REFEREE_FEE_PER_HOUR } from './operations-constants';

export const FIELD_MAINTENANCE_MIN_HOURS = 75;
export const FIELD_MAINTENANCE_MAX_HOURS = 100;
export { computeRefereeFee, REFEREE_FEE_PER_HOUR };

export type MaintenanceStatusLevel = 'NORMAL' | 'DUE_SOON' | 'OVERDUE';

export interface OperationsRequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export type OperationsServiceResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
      fieldErrors?: Record<string, string[]>;
    };

export interface OperationsBookingInput {
  id: string;
  code: string;
  status: BookingStatus;
  customerName: string;
  timeRange: string;
  refereeName: string | null;
  refereeAssignedAt: string | null;
}

export interface FieldMaintenanceLogItem {
  id: string;
  performedAt: string;
  hoursAtMaintenance: number;
  notes: string | null;
  performedByName: string | null;
  createdAt: string;
}

export interface DailyFieldUsageRow {
  date: string;
  dayLabel: string;
  playedHours: number;
  scheduledHours: number;
  totalBookedHours: number;
  matchCount: number;
  playedMatchCount: number;
}

export interface MaintenanceThresholdEvaluation {
  status: MaintenanceStatusLevel;
  statusLabel: string;
  statusDescription: string;
  minThresholdHours: number;
  maxThresholdHours: number;
  progressToMaxPercent: number;
  remainingToMinHours: number;
  remainingToMaxHours: number;
  needsMaintenance: boolean;
  mustMaintenance: boolean;
}

export interface FieldMaintenanceSummary extends MaintenanceThresholdEvaluation {
  cycleHours: number;
  cycleMatchCount: number;
  todayUsedHours: number;
  todayScheduledHours: number;
  todayTotalBookedHours: number;
  monthUsedHours: number;
  totalLifetimeUsedHours: number;
  lastMaintenance: FieldMaintenanceLogItem | null;
  logs: FieldMaintenanceLogItem[];
}

export interface RefereeMatchSummaryItem {
  bookingId: string;
  bookingCode: string;
  customerName: string;
  startAt: string;
  endAt: string;
  hours: number;
  fee?: number;
  status: BookingStatus;
}

export interface RefereeWorkloadItem {
  key: string;
  refereeName: string;
  todayHours: number;
  todayMatches: number;
  todayFee?: number;
  monthHours: number;
  monthMatches: number;
  monthFee?: number;
  periodHours: number;
  periodMatches: number;
  periodFee?: number;
  totalHours: number;
  totalMatches: number;
  totalFee?: number;
  lastMatchAt: string | null;
  matches: RefereeMatchSummaryItem[];
  periodMatchesList?: RefereeMatchSummaryItem[];
}

export interface UnassignedRefereeBookingItem {
  bookingId: string;
  bookingCode: string;
  customerName: string;
  startAt: string;
  endAt: string;
  hours: number;
  status: BookingStatus;
}

export interface RefereeWorkloadSummary {
  knownReferees: string[];
  summary: {
    totalReferees: number;
    feePerHour?: number;
    totalHoursAllTime: number;
    totalMatchesAllTime: number;
    totalFeeAllTime?: number;
    todayHours: number;
    todayMatches: number;
    todayFee?: number;
    monthHours: number;
    monthMatches: number;
    monthFee?: number;
    periodHours: number;
    periodMatches: number;
    periodFee?: number;
    periodRefereesCount?: number;
    periodUnassignedCount?: number;
    unassignedCount: number;
  };
  referees: RefereeWorkloadItem[];
  unassignedBookings: UnassignedRefereeBookingItem[];
}

export interface FieldAndRefereeOverview {
  todayDate: string;
  currentMonth: string;
  fromDate: string;
  toDate: string;
  fieldMaintenance: FieldMaintenanceSummary;
  dailyUsage: DailyFieldUsageRow[];
  referees: RefereeWorkloadItem[];
  knownReferees: string[];
  refereeSummary: RefereeWorkloadSummary['summary'];
  unassignedBookings: UnassignedRefereeBookingItem[];
}

function roundHours(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatDayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d, 5, 0, 0));
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(dt);
}

function listIsoDatesDescending(fromDate: string, toDate: string): string[] {
  const dates: string[] = [];
  let cursor = toDate;
  while (cursor >= fromDate) {
    dates.push(cursor);
    cursor = addIsoDays(cursor, -1);
  }
  return dates;
}

function assertStaffActor(actor: AuthUser): OperationsServiceResult<never> | null {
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

export { isNoRefereeValue, NO_REFEREE_VALUE };

export function normalizeRefereeName(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const collapsed = String(raw).trim().replace(/\s+/g, ' ');
  if (collapsed.length === 0) return null;
  if (isNoRefereeValue(collapsed)) return NO_REFEREE_VALUE;
  return collapsed;
}

export function validateOptionalRefereeName(
  raw: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  const normalized = normalizeRefereeName(raw);
  if (!normalized) {
    return { ok: true, value: null };
  }
  if (normalized.length < 2) {
    return { ok: false, error: 'Nama wasit minimal 2 karakter.' };
  }
  if (normalized.length > 100) {
    return { ok: false, error: 'Nama wasit maksimal 100 karakter.' };
  }
  return { ok: true, value: normalized };
}

export function evaluateMaintenanceStatus(cycleHours: number): MaintenanceThresholdEvaluation {
  const cleanHours = roundHours(Math.max(0, cycleHours));
  const needsMaintenance = cleanHours >= FIELD_MAINTENANCE_MIN_HOURS;
  const mustMaintenance = cleanHours >= FIELD_MAINTENANCE_MAX_HOURS;

  const status: MaintenanceStatusLevel = mustMaintenance
    ? 'OVERDUE'
    : needsMaintenance
      ? 'DUE_SOON'
      : 'NORMAL';

  const statusLabel =
    status === 'OVERDUE'
      ? 'Wajib Maintenance (>= 100 Jam)'
      : status === 'DUE_SOON'
        ? 'Perlu Pemeliharaan (75–100 Jam)'
        : 'Kondisi Aman (< 75 Jam)';

  const statusDescription =
    status === 'OVERDUE'
      ? `Pemakaian lapangan sudah mencapai ${cleanHours} jam (>= ${FIELD_MAINTENANCE_MAX_HOURS} jam). Segera lakukan pemeliharaan lapangan dan catat selesai agar hitungan siklus dimulai ulang.`
      : status === 'DUE_SOON'
        ? `Pemakaian lapangan memasuki rentang ${FIELD_MAINTENANCE_MIN_HOURS}–${FIELD_MAINTENANCE_MAX_HOURS} jam (${cleanHours} jam). Jadwalkan perawatan/maintenance lapangan sebelum melewati ${FIELD_MAINTENANCE_MAX_HOURS} jam.`
        : `Akumulasi pemakaian saat ini ${cleanHours} jam. Sisa ${roundHours(FIELD_MAINTENANCE_MIN_HOURS - cleanHours)} jam sebelum masuk jadwal pemeliharaan (${FIELD_MAINTENANCE_MIN_HOURS}–${FIELD_MAINTENANCE_MAX_HOURS} jam).`;

  return {
    status,
    statusLabel,
    statusDescription,
    minThresholdHours: FIELD_MAINTENANCE_MIN_HOURS,
    maxThresholdHours: FIELD_MAINTENANCE_MAX_HOURS,
    progressToMaxPercent: Math.min(
      100,
      Math.round((cleanHours / FIELD_MAINTENANCE_MAX_HOURS) * 100),
    ),
    remainingToMinHours: roundHours(Math.max(0, FIELD_MAINTENANCE_MIN_HOURS - cleanHours)),
    remainingToMaxHours: roundHours(Math.max(0, FIELD_MAINTENANCE_MAX_HOURS - cleanHours)),
    needsMaintenance,
    mustMaintenance,
  };
}

function isBookingUsedForFieldHours(status: BookingStatus, endMs: number, nowMs: number): boolean {
  if (status === 'CHECKED_IN' || status === 'COMPLETED') {
    return true;
  }
  // Jadwal terkonfirmasi yang jam mainnya sudah lewat dianggap terpakai pada siklus lapangan
  return status === 'CONFIRMED' && endMs <= nowMs;
}

export function computeFieldUsageAndMaintenance(params: {
  bookings: OperationsBookingInput[];
  maintenanceLogs: FieldMaintenanceLogItem[];
  todayDate: string;
  fromDate?: string;
  toDate?: string;
  now?: Date;
}): {
  fieldMaintenance: FieldMaintenanceSummary;
  dailyUsage: DailyFieldUsageRow[];
} {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const todayDate = params.todayDate;
  const fromDate = params.fromDate ?? addIsoDays(todayDate, -13);
  const toDate = params.toDate ?? todayDate;
  const currentMonth = todayDate.slice(0, 7);

  const sortedLogs = [...params.maintenanceLogs].sort(
    (a, b) => new Date(b.performedAt).getTime() - new Date(a.performedAt).getTime(),
  );
  const lastMaintenance = sortedLogs[0] ?? null;
  const cycleAnchorMs = lastMaintenance ? new Date(lastMaintenance.performedAt).getTime() : null;

  const dates = listIsoDatesDescending(fromDate, toDate);
  const dailyMap = new Map<string, DailyFieldUsageRow>();
  for (const dateStr of dates) {
    dailyMap.set(dateStr, {
      date: dateStr,
      dayLabel: formatDayLabel(dateStr),
      playedHours: 0,
      scheduledHours: 0,
      totalBookedHours: 0,
      matchCount: 0,
      playedMatchCount: 0,
    });
  }

  let cycleHours = 0;
  let cycleMatchCount = 0;
  let todayUsedHours = 0;
  let todayScheduledHours = 0;
  let monthUsedHours = 0;
  let totalLifetimeUsedHours = 0;

  const todayStartMs = jakartaDateHourToDate(todayDate, 0).getTime();
  const todayEndMs = jakartaDateHourToDate(todayDate, 24).getTime();

  const [mYear, mMonth] = currentMonth.split('-').map(Number);
  const monthStartDate = `${currentMonth}-01`;
  const monthLastDay = mYear && mMonth ? new Date(Date.UTC(mYear, mMonth, 0)).getUTCDate() : 30;
  const monthEndDate = `${currentMonth}-${String(monthLastDay).padStart(2, '0')}`;
  const monthStartMs = jakartaDateHourToDate(monthStartDate, 0).getTime();
  const monthEndMs = jakartaDateHourToDate(monthEndDate, 24).getTime();

  for (const booking of params.bookings) {
    const bounds = parseTstzrangeBounds(booking.timeRange);
    if (!bounds) continue;
    const startMs = bounds.startAt.getTime();
    const endMs = bounds.endAt.getTime();
    if (endMs <= startMs) continue;

    const totalBookingHours = (endMs - startMs) / 3_600_000;
    const used = isBookingUsedForFieldHours(booking.status, endMs, nowMs);
    const scheduled = booking.status === 'CONFIRMED' && !used;

    if (!used && !scheduled) {
      continue;
    }

    if (used) {
      totalLifetimeUsedHours += totalBookingHours;
      if (cycleAnchorMs === null || endMs > cycleAnchorMs) {
        cycleHours += totalBookingHours;
        cycleMatchCount += 1;
      }
    }

    const todayOverlapStart = Math.max(startMs, todayStartMs);
    const todayOverlapEnd = Math.min(endMs, todayEndMs);
    if (todayOverlapEnd > todayOverlapStart) {
      const hrsToday = (todayOverlapEnd - todayOverlapStart) / 3_600_000;
      if (used) todayUsedHours += hrsToday;
      if (scheduled) todayScheduledHours += hrsToday;
    }

    const monthOverlapStart = Math.max(startMs, monthStartMs);
    const monthOverlapEnd = Math.min(endMs, monthEndMs);
    if (monthOverlapEnd > monthOverlapStart && used) {
      monthUsedHours += (monthOverlapEnd - monthOverlapStart) / 3_600_000;
    }

    for (const dateStr of dates) {
      const dStartMs = jakartaDateHourToDate(dateStr, 0).getTime();
      const dEndMs = jakartaDateHourToDate(dateStr, 24).getTime();
      const s = Math.max(startMs, dStartMs);
      const e = Math.min(endMs, dEndMs);
      if (e > s) {
        const hrs = (e - s) / 3_600_000;
        const row = dailyMap.get(dateStr);
        if (row) {
          row.matchCount += 1;
          if (used) {
            row.playedHours += hrs;
            row.playedMatchCount += 1;
          } else if (scheduled) {
            row.scheduledHours += hrs;
          }
          row.totalBookedHours += hrs;
        }
      }
    }
  }

  const dailyUsage = dates.map((d) => {
    const row = dailyMap.get(d)!;
    return {
      ...row,
      playedHours: roundHours(row.playedHours),
      scheduledHours: roundHours(row.scheduledHours),
      totalBookedHours: roundHours(row.totalBookedHours),
    };
  });

  const roundedCycleHours = roundHours(cycleHours);
  const evaluation = evaluateMaintenanceStatus(roundedCycleHours);

  return {
    fieldMaintenance: {
      ...evaluation,
      cycleHours: roundedCycleHours,
      cycleMatchCount,
      todayUsedHours: roundHours(todayUsedHours),
      todayScheduledHours: roundHours(todayScheduledHours),
      todayTotalBookedHours: roundHours(todayUsedHours + todayScheduledHours),
      monthUsedHours: roundHours(monthUsedHours),
      totalLifetimeUsedHours: roundHours(totalLifetimeUsedHours),
      lastMaintenance,
      logs: sortedLogs,
    },
    dailyUsage,
  };
}

export function computeRefereeWorkload(params: {
  bookings: OperationsBookingInput[];
  todayDate: string;
  fromDate?: string;
  toDate?: string;
}): RefereeWorkloadSummary {
  const todayDate = params.todayDate;
  const fromDate = params.fromDate ?? addIsoDays(todayDate, -29);
  const toDate = params.toDate ?? todayDate;
  const currentMonth = todayDate.slice(0, 7);

  const periodStartMs = jakartaDateHourToDate(fromDate, 0).getTime();
  const periodEndMs = jakartaDateHourToDate(toDate, 24).getTime();

  interface Acc {
    key: string;
    refereeName: string;
    todayHours: number;
    todayMatches: number;
    monthHours: number;
    monthMatches: number;
    periodHours: number;
    periodMatches: number;
    totalHours: number;
    totalMatches: number;
    lastMatchAtMs: number;
    matches: RefereeMatchSummaryItem[];
    periodMatchesList: RefereeMatchSummaryItem[];
  }

  const knownNameMap = new Map<string, { name: string; count: number; latestMs: number }>();
  const refMap = new Map<string, Acc>();
  const unassignedBookings: UnassignedRefereeBookingItem[] = [];
  let periodUnassignedCount = 0;

  let todayHoursTotal = 0;
  let todayMatchesTotal = 0;
  let monthHoursTotal = 0;
  let monthMatchesTotal = 0;
  let periodHoursTotal = 0;
  let periodMatchesTotal = 0;
  let totalHoursAllTime = 0;
  let totalMatchesAllTime = 0;

  for (const booking of params.bookings) {
    const normalizedName = normalizeRefereeName(booking.refereeName);
    const bounds = parseTstzrangeBounds(booking.timeRange);
    if (!bounds) continue;
    const startMs = bounds.startAt.getTime();
    const endMs = bounds.endAt.getTime();
    if (endMs <= startMs) continue;

    if (
      normalizedName &&
      !isNoRefereeValue(normalizedName) &&
      booking.status !== 'CANCELLED' &&
      booking.status !== 'EXPIRED'
    ) {
      const key = normalizedName.toLowerCase();
      const existing = knownNameMap.get(key);
      if (!existing) {
        knownNameMap.set(key, { name: normalizedName, count: 1, latestMs: startMs });
      } else {
        existing.count += 1;
        if (startMs >= existing.latestMs) {
          existing.name = normalizedName;
          existing.latestMs = startMs;
        }
      }
    }

    const isOfficiated = booking.status === 'CHECKED_IN' || booking.status === 'COMPLETED';
    if (!isOfficiated) continue;

    const hours = roundHours((endMs - startMs) / 3_600_000);

    if (isNoRefereeValue(normalizedName)) {
      continue;
    }

    if (!normalizedName) {
      if (startMs >= periodStartMs && startMs < periodEndMs) {
        periodUnassignedCount += 1;
      }
      unassignedBookings.push({
        bookingId: booking.id,
        bookingCode: booking.code,
        customerName: booking.customerName,
        startAt: bounds.startAt.toISOString(),
        endAt: bounds.endAt.toISOString(),
        hours,
        status: booking.status,
      });
      continue;
    }

    const key = normalizedName.toLowerCase();
    let acc = refMap.get(key);
    if (!acc) {
      acc = {
        key,
        refereeName: normalizedName,
        todayHours: 0,
        todayMatches: 0,
        monthHours: 0,
        monthMatches: 0,
        periodHours: 0,
        periodMatches: 0,
        totalHours: 0,
        totalMatches: 0,
        lastMatchAtMs: 0,
        matches: [],
        periodMatchesList: [],
      };
      refMap.set(key, acc);
    }

    const localDate = getJakartaParts(bounds.startAt).localDate;
    const localMonth = localDate.slice(0, 7);

    acc.totalHours += hours;
    acc.totalMatches += 1;
    totalHoursAllTime += hours;
    totalMatchesAllTime += 1;

    if (localDate === todayDate) {
      acc.todayHours += hours;
      acc.todayMatches += 1;
      todayHoursTotal += hours;
      todayMatchesTotal += 1;
    }

    if (localMonth === currentMonth) {
      acc.monthHours += hours;
      acc.monthMatches += 1;
      monthHoursTotal += hours;
      monthMatchesTotal += 1;
    }

    const matchEntry: RefereeMatchSummaryItem = {
      bookingId: booking.id,
      bookingCode: booking.code,
      customerName: booking.customerName,
      startAt: bounds.startAt.toISOString(),
      endAt: bounds.endAt.toISOString(),
      hours,
      fee: computeRefereeFee(hours),
      status: booking.status,
    };

    if (startMs >= periodStartMs && startMs < periodEndMs) {
      acc.periodHours += hours;
      acc.periodMatches += 1;
      periodHoursTotal += hours;
      periodMatchesTotal += 1;
      acc.periodMatchesList.push(matchEntry);
    }

    if (endMs >= acc.lastMatchAtMs) {
      acc.lastMatchAtMs = endMs;
      acc.refereeName = normalizedName;
    }

    acc.matches.push(matchEntry);
  }

  const referees: RefereeWorkloadItem[] = Array.from(refMap.values())
    .map((acc) => {
      const todayH = roundHours(acc.todayHours);
      const monthH = roundHours(acc.monthHours);
      const periodH = roundHours(acc.periodHours);
      const totalH = roundHours(acc.totalHours);
      return {
        key: acc.key,
        refereeName: acc.refereeName,
        todayHours: todayH,
        todayMatches: acc.todayMatches,
        todayFee: computeRefereeFee(todayH),
        monthHours: monthH,
        monthMatches: acc.monthMatches,
        monthFee: computeRefereeFee(monthH),
        periodHours: periodH,
        periodMatches: acc.periodMatches,
        periodFee: computeRefereeFee(periodH),
        totalHours: totalH,
        totalMatches: acc.totalMatches,
        totalFee: computeRefereeFee(totalH),
        lastMatchAt: acc.lastMatchAtMs > 0 ? new Date(acc.lastMatchAtMs).toISOString() : null,
        matches: acc.matches
          .sort((a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime())
          .slice(0, 15),
        periodMatchesList: acc.periodMatchesList.sort(
          (a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime(),
        ),
      };
    })
    .sort((a, b) => {
      if (b.periodHours !== a.periodHours) return b.periodHours - a.periodHours;
      if (b.totalHours !== a.totalHours) return b.totalHours - a.totalHours;
      return a.refereeName.localeCompare(b.refereeName, 'id');
    });

  const knownReferees = Array.from(knownNameMap.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.latestMs - a.latestMs;
    })
    .map((entry) => entry.name);

  unassignedBookings.sort((a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime());

  const roundedTodayHours = roundHours(todayHoursTotal);
  const roundedMonthHours = roundHours(monthHoursTotal);
  const roundedPeriodHours = roundHours(periodHoursTotal);
  const roundedAllTimeHours = roundHours(totalHoursAllTime);

  return {
    knownReferees,
    summary: {
      totalReferees: referees.length,
      feePerHour: REFEREE_FEE_PER_HOUR,
      totalHoursAllTime: roundedAllTimeHours,
      totalMatchesAllTime,
      totalFeeAllTime: computeRefereeFee(roundedAllTimeHours),
      todayHours: roundedTodayHours,
      todayMatches: todayMatchesTotal,
      todayFee: computeRefereeFee(roundedTodayHours),
      monthHours: roundedMonthHours,
      monthMatches: monthMatchesTotal,
      monthFee: computeRefereeFee(roundedMonthHours),
      periodHours: roundedPeriodHours,
      periodMatches: periodMatchesTotal,
      periodFee: computeRefereeFee(roundedPeriodHours),
      periodRefereesCount: referees.filter((r) => r.periodMatches > 0 || r.periodHours > 0).length,
      periodUnassignedCount,
      unassignedCount: unassignedBookings.length,
    },
    referees,
    unassignedBookings: unassignedBookings.slice(0, 20),
  };
}

interface RawBookingOpsRow {
  id: string;
  code: string;
  status: BookingStatus;
  customer_name: string;
  time_range: string;
  referee_name: string | null;
  referee_assigned_at: Date | null;
}

interface RawMaintenanceLogRow {
  id: string;
  performed_at: Date;
  hours_at_maintenance: string | number;
  notes: string | null;
  performed_by_name: string | null;
  created_at: Date;
}

async function queryOperationsInputsInClient(client: PoolClient): Promise<{
  bookings: OperationsBookingInput[];
  maintenanceLogs: FieldMaintenanceLogItem[];
}> {
  const [bookingsRes, logsRes] = await Promise.all([
    client.query<RawBookingOpsRow>(
      `SELECT
         id,
         code,
         status,
         customer_name,
         time_range::text,
         referee_name,
         referee_assigned_at
       FROM bookings
       WHERE field_id = 1
         AND status IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED')
       ORDER BY lower(time_range) DESC`,
    ),
    client.query<RawMaintenanceLogRow>(
      `SELECT
         m.id,
         m.performed_at,
         m.hours_at_maintenance,
         m.notes,
         u.name AS performed_by_name,
         m.created_at
       FROM field_maintenance_logs m
       LEFT JOIN users u ON u.id = m.performed_by
       WHERE m.field_id = 1
       ORDER BY m.performed_at DESC
       LIMIT 50`,
    ),
  ]);

  return {
    bookings: bookingsRes.rows.map((r) => ({
      id: r.id,
      code: r.code,
      status: r.status,
      customerName: r.customer_name,
      timeRange: r.time_range,
      refereeName: r.referee_name ?? null,
      refereeAssignedAt: r.referee_assigned_at ? r.referee_assigned_at.toISOString() : null,
    })),
    maintenanceLogs: logsRes.rows.map((m) => ({
      id: m.id,
      performedAt: m.performed_at.toISOString(),
      hoursAtMaintenance: Number(m.hours_at_maintenance ?? 0),
      notes: m.notes,
      performedByName: m.performed_by_name,
      createdAt: m.created_at.toISOString(),
    })),
  };
}

export async function getFieldAndRefereeOverview(
  actor: AuthUser,
  options: {
    fromDate?: string;
    toDate?: string;
    lookbackDays?: number;
    pool?: Pool;
    now?: Date;
  } = {},
): Promise<OperationsServiceResult<FieldAndRefereeOverview>> {
  const denied = assertStaffActor(actor);
  if (denied) return denied;

  const now = options.now ?? new Date();
  const todayDate = getJakartaParts(now).localDate;
  const currentMonth = todayDate.slice(0, 7);
  const lookback = Math.max(1, Math.min(90, options.lookbackDays ?? 14));
  const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
  const rawFrom =
    options.fromDate && isoDateRe.test(options.fromDate)
      ? options.fromDate
      : addIsoDays(todayDate, -(lookback - 1));
  const rawTo = options.toDate && isoDateRe.test(options.toDate) ? options.toDate : todayDate;
  const fromDate = rawFrom <= rawTo ? rawFrom : rawTo;
  const toDate = rawFrom <= rawTo ? rawTo : rawFrom;

  const pool = options.pool ?? getAppPool();

  const data = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const inputs = await queryOperationsInputsInClient(client);
      const fieldResult = computeFieldUsageAndMaintenance({
        bookings: inputs.bookings,
        maintenanceLogs: inputs.maintenanceLogs,
        todayDate,
        fromDate,
        toDate,
        now,
      });
      const refereeResult = computeRefereeWorkload({
        bookings: inputs.bookings,
        todayDate,
        fromDate,
        toDate,
      });

      return {
        todayDate,
        currentMonth,
        fromDate,
        toDate,
        fieldMaintenance: fieldResult.fieldMaintenance,
        dailyUsage: fieldResult.dailyUsage,
        referees: refereeResult.referees,
        knownReferees: refereeResult.knownReferees,
        refereeSummary: refereeResult.summary,
        unassignedBookings: refereeResult.unassignedBookings,
      };
    },
    pool,
  );

  return { ok: true, data };
}

export async function getKnownRefereeNames(
  actor: AuthUser,
  pool: Pool = getAppPool(),
): Promise<string[]> {
  if (actor.role !== 'admin' && actor.role !== 'owner') {
    return [];
  }

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const res = await client.query<{ referee_name: string }>(
        `SELECT DISTINCT BTRIM(referee_name) AS referee_name
         FROM bookings
         WHERE field_id = 1
           AND referee_name IS NOT NULL
           AND BTRIM(referee_name) <> ''
         ORDER BY BTRIM(referee_name) ASC
         LIMIT 50`,
      );
      const seen = new Map<string, string>();
      for (const row of res.rows) {
        const clean = normalizeRefereeName(row.referee_name);
        if (clean && !isNoRefereeValue(clean)) {
          seen.set(clean.toLowerCase(), clean);
        }
      }
      return Array.from(seen.values());
    },
    pool,
  );
}

const recordMaintenanceSchema = z.object({
  notes: z.string().trim().max(500, 'Catatan pemeliharaan maksimal 500 karakter').optional(),
});

export async function recordFieldMaintenance(
  actor: AuthUser,
  input: unknown = {},
  meta: OperationsRequestMeta = {},
  pool: Pool = getAppPool(),
  now: Date = new Date(),
): Promise<
  OperationsServiceResult<{
    log: FieldMaintenanceLogItem;
    overview: FieldAndRefereeOverview;
  }>
> {
  const denied = assertStaffActor(actor);
  if (denied) return denied;

  const parsed = recordMaintenanceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data pemeliharaan lapangan tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const notes = parsed.data.notes?.trim() || null;
  const todayDate = getJakartaParts(now).localDate;
  const currentMonth = todayDate.slice(0, 7);
  const defaultFrom = addIsoDays(todayDate, -13);

  const result = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const beforeInputs = await queryOperationsInputsInClient(client);
      const beforeUsage = computeFieldUsageAndMaintenance({
        bookings: beforeInputs.bookings,
        maintenanceLogs: beforeInputs.maintenanceLogs,
        todayDate,
        fromDate: defaultFrom,
        toDate: todayDate,
        now,
      });

      const hoursAtMaintenance = beforeUsage.fieldMaintenance.cycleHours;
      const ins = await client.query<{
        id: string;
        performed_at: Date;
        hours_at_maintenance: string | number;
        notes: string | null;
        created_at: Date;
      }>(
        `INSERT INTO field_maintenance_logs (field_id, performed_at, hours_at_maintenance, notes, performed_by)
         VALUES (1, $1::timestamptz, $2::numeric, $3::text, $4::uuid)
         RETURNING id, performed_at, hours_at_maintenance, notes, created_at`,
        [now.toISOString(), hoursAtMaintenance, notes, actor.id],
      );

      const inserted = ins.rows[0]!;
      const logItem: FieldMaintenanceLogItem = {
        id: inserted.id,
        performedAt: inserted.performed_at.toISOString(),
        hoursAtMaintenance: Number(inserted.hours_at_maintenance ?? hoursAtMaintenance),
        notes: inserted.notes,
        performedByName: actor.name,
        createdAt: inserted.created_at.toISOString(),
      };

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'FIELD_MAINTENANCE_RECORDED',
          entity: 'field_maintenance_logs',
          entityId: inserted.id,
          beforeData: {
            cycleHoursBefore: hoursAtMaintenance,
            statusBefore: beforeUsage.fieldMaintenance.status,
          },
          afterData: {
            performedAt: logItem.performedAt,
            hoursAtMaintenance: logItem.hoursAtMaintenance,
            notes,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      const nextLogs = [logItem, ...beforeInputs.maintenanceLogs];
      const afterUsage = computeFieldUsageAndMaintenance({
        bookings: beforeInputs.bookings,
        maintenanceLogs: nextLogs,
        todayDate,
        fromDate: defaultFrom,
        toDate: todayDate,
        now,
      });
      const refereeResult = computeRefereeWorkload({
        bookings: beforeInputs.bookings,
        todayDate,
        fromDate: addIsoDays(todayDate, -29),
        toDate: todayDate,
      });

      return {
        log: logItem,
        overview: {
          todayDate,
          currentMonth,
          fromDate: defaultFrom,
          toDate: todayDate,
          fieldMaintenance: afterUsage.fieldMaintenance,
          dailyUsage: afterUsage.dailyUsage,
          referees: refereeResult.referees,
          knownReferees: refereeResult.knownReferees,
          refereeSummary: refereeResult.summary,
          unassignedBookings: refereeResult.unassignedBookings,
        },
      };
    },
    pool,
  );

  return { ok: true, data: result };
}
