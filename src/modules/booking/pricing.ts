import type { DayType } from '@/db/types';

export const VENUE_TIMEZONE = 'Asia/Jakarta';
const ONE_HOUR_MS = 3_600_000;

export interface PricingRuleInput {
  id?: string;
  dayType: DayType;
  label?: string | null;
  isPeak?: boolean;
  startTime: string; // 'HH:MM:SS' or 'HH:MM'
  endTime: string; // 'HH:MM:SS' or 'HH:MM' ('24:00:00' allowed)
  pricePerHour: number; // integer IDR
  validFrom: string; // 'YYYY-MM-DD'
  validTo: string | null; // 'YYYY-MM-DD' | null
  isActive: boolean;
}

export interface HolidayInput {
  holidayDate: string; // 'YYYY-MM-DD'
  name: string;
  isActive: boolean;
}

export interface DpPolicyInput {
  mode: 'PERCENT' | 'FIXED';
  minPercent: number;
  minAmount: number;
  nightMinAmount?: number;
}

export interface DpTimeContext {
  startAt?: Date;
  endAt?: Date;
  selectedHours?: number[];
  startHour?: number;
  hours?: number;
  isNightSession?: boolean;
}

export interface HourlyPriceSegment {
  startAt: Date;
  endAt: Date;
  localDate: string;
  dayOfWeek: number;
  hourStart: string;
  hourEnd: string;
  dayType: DayType;
  isPeak: boolean;
  label: string | null;
  pricePerHour: number;
}

export interface PriceCalculationResult {
  totalAmount: number;
  hours: number;
  breakdown: HourlyPriceSegment[];
}

export class PricingError extends Error {
  readonly code: 'INVALID_SLOT' | 'PRICING_RULE_NOT_FOUND';

  constructor(code: 'INVALID_SLOT' | 'PRICING_RULE_NOT_FOUND', message: string) {
    super(message);
    this.name = 'PricingError';
    this.code = code;
  }
}

export interface JakartaParts {
  localDate: string; // YYYY-MM-DD
  dayOfWeek: number; // 0 = Minggu .. 6 = Sabtu
  hour: number; // 0..23
  minute: number;
  second: number;
  timeStr: string; // HH:MM:SS
}

const JAKARTA_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: VENUE_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getJakartaParts(date: Date): JakartaParts {
  const parts = JAKARTA_FORMATTER.formatToParts(date);
  const lookup = new Map<string, string>();
  for (const p of parts) {
    if (p.type !== 'literal') {
      lookup.set(p.type, p.value);
    }
  }

  const year = lookup.get('year')!;
  const month = lookup.get('month')!;
  const day = lookup.get('day')!;
  const rawHour = lookup.get('hour')!;
  const hour = Number(rawHour === '24' ? '0' : rawHour);
  const minute = Number(lookup.get('minute')!);
  const second = Number(lookup.get('second')!);
  const weekday = lookup.get('weekday')!;
  const dayOfWeek = WEEKDAY_MAP[weekday] ?? 0;

  return {
    localDate: `${year}-${month}-${day}`,
    dayOfWeek,
    hour,
    minute,
    second,
    timeStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`,
  };
}

export function normalizeTimeString(value: string): string {
  const trimmed = value.trim();
  if (/^\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00`;
  }
  return trimmed;
}

export function isWholeHourInJakarta(date: Date): boolean {
  if (Number.isNaN(date.getTime())) return false;
  if (date.getUTCMilliseconds() !== 0) return false;
  const parts = getJakartaParts(date);
  return parts.minute === 0 && parts.second === 0;
}

export function resolveDayType(
  localDate: string,
  dayOfWeek: number,
  holidays: HolidayInput[],
): DayType {
  const isHoliday = holidays.some((h) => h.isActive && h.holidayDate === localDate);
  if (isHoliday) {
    return 'HOLIDAY';
  }
  return dayOfWeek === 0 || dayOfWeek === 6 ? 'WEEKEND' : 'WEEKDAY';
}

/**
 * Menghitung total tarif booking (integer IDR) dan rincian per jam secara murni.
 * Mendukung slot multi-jam yang melintasi batas jam ramai maupun pergantian hari.
 */
export function calculateBookingPrice(params: {
  startAt: Date;
  endAt: Date;
  rules: PricingRuleInput[];
  holidays: HolidayInput[];
}): PriceCalculationResult {
  const { startAt, endAt, rules, holidays } = params;

  if (
    !isWholeHourInJakarta(startAt) ||
    !isWholeHourInJakarta(endAt) ||
    endAt.getTime() <= startAt.getTime()
  ) {
    throw new PricingError(
      'INVALID_SLOT',
      'Rentang waktu booking harus menggunakan jam penuh dan waktu selesai lebih besar dari waktu mulai.',
    );
  }

  const diffMs = endAt.getTime() - startAt.getTime();
  if (diffMs % ONE_HOUR_MS !== 0) {
    throw new PricingError('INVALID_SLOT', 'Durasi booking harus kelipatan 1 jam penuh.');
  }

  const breakdown: HourlyPriceSegment[] = [];
  let totalAmount = 0;

  for (let cursorMs = startAt.getTime(); cursorMs < endAt.getTime(); cursorMs += ONE_HOUR_MS) {
    const segStart = new Date(cursorMs);
    const segEnd = new Date(cursorMs + ONE_HOUR_MS);
    const parts = getJakartaParts(segStart);
    const dayType = resolveDayType(parts.localDate, parts.dayOfWeek, holidays);
    const hourStart = parts.timeStr;
    const nextHourNum = parts.hour + 1;
    const hourEnd = `${String(nextHourNum).padStart(2, '0')}:00:00`;

    // Pilih aturan aktif terbaru berdasarkan validFrom DESC
    const matchingRules = rules
      .filter((r) => {
        if (!r.isActive || r.dayType !== dayType) return false;
        if (r.validFrom > parts.localDate) return false;
        if (r.validTo !== null && r.validTo < parts.localDate) return false;
        const ruleStart = normalizeTimeString(r.startTime);
        const ruleEnd = normalizeTimeString(r.endTime);
        return ruleStart <= hourStart && hourEnd <= ruleEnd;
      })
      .sort((a, b) => b.validFrom.localeCompare(a.validFrom));

    const fallbackLateRules =
      matchingRules.length === 0 && (parts.hour === 23 || parts.hour === 0)
        ? rules
            .filter((r) => {
              if (!r.isActive || r.dayType !== dayType) return false;
              if (r.validFrom > parts.localDate) return false;
              if (r.validTo !== null && r.validTo < parts.localDate) return false;
              const ruleStart = normalizeTimeString(r.startTime);
              const ruleEnd = normalizeTimeString(r.endTime);
              return ruleStart <= '22:00:00' && '23:00:00' <= ruleEnd;
            })
            .sort((a, b) => b.validFrom.localeCompare(a.validFrom))
        : [];

    const matched = matchingRules[0] ?? fallbackLateRules[0];
    if (!matched) {
      throw new PricingError(
        'PRICING_RULE_NOT_FOUND',
        `Aturan harga belum dikonfigurasi untuk ${dayType} pada ${parts.localDate} jam ${hourStart}.`,
      );
    }

    const price = Math.trunc(matched.pricePerHour);
    totalAmount += price;
    breakdown.push({
      startAt: segStart,
      endAt: segEnd,
      localDate: parts.localDate,
      dayOfWeek: parts.dayOfWeek,
      hourStart,
      hourEnd,
      dayType,
      isPeak: Boolean(matched.isPeak),
      label: matched.label ?? null,
      pricePerHour: price,
    });
  }

  return {
    totalAmount,
    hours: breakdown.length,
    breakdown,
  };
}

function isNightDpHour(hour: number): boolean {
  const normalized = ((Math.trunc(hour) % 24) + 24) % 24;
  return normalized >= 17 || normalized < 7;
}

export function bookingTouchesNightDpWindow(context?: DpTimeContext): boolean {
  if (!context) return false;
  if (context.isNightSession !== undefined) {
    return context.isNightSession;
  }
  if (context.selectedHours && context.selectedHours.length > 0) {
    return context.selectedHours.some(isNightDpHour);
  }
  if (typeof context.startHour === 'number') {
    const count = Math.max(1, Math.trunc(context.hours ?? 1));
    for (let i = 0; i < count; i += 1) {
      if (isNightDpHour(context.startHour + i)) {
        return true;
      }
    }
    return false;
  }
  if (context.startAt && context.endAt) {
    for (
      let cursorMs = context.startAt.getTime();
      cursorMs < context.endAt.getTime();
      cursorMs += ONE_HOUR_MS
    ) {
      const parts = getJakartaParts(new Date(cursorMs));
      if (isNightDpHour(parts.hour)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Menghitung DP minimum (dibulatkan ke atas ke rupiah penuh).
 * Untuk mode FIXED, tarif DP dihitung PER JAM (Rp100.000/jam pukul 07:00–17:00 WIB
 * dan Rp150.000/jam mulai 17:00 WIB) lalu dijumlahkan untuk setiap jam yang dipesan.
 */
export function calculateMinimumDp(
  totalAmount: number,
  dpPolicy: DpPolicyInput,
  context?: DpTimeContext,
): number {
  if (totalAmount <= 0) {
    return 0;
  }

  if (dpPolicy.mode === 'PERCENT') {
    const raw = (totalAmount * dpPolicy.minPercent) / 100;
    return Math.min(totalAmount, Math.ceil(raw));
  }

  const baseDp = dpPolicy.minAmount;
  const nightDp = Math.max(baseDp, dpPolicy.nightMinAmount ?? baseDp);
  const perHourDp = (hour: number): number => (isNightDpHour(hour) ? nightDp : baseDp);

  let targetDp = baseDp;

  if (context?.selectedHours && context.selectedHours.length > 0) {
    targetDp = context.selectedHours.reduce((sum, hour) => sum + perHourDp(hour), 0);
  } else if (context?.startAt && context?.endAt) {
    const startMs = context.startAt.getTime();
    const endMs = context.endAt.getTime();
    if (endMs > startMs) {
      let sum = 0;
      for (let cursorMs = startMs; cursorMs < endMs; cursorMs += ONE_HOUR_MS) {
        const parts = getJakartaParts(new Date(cursorMs));
        sum += perHourDp(parts.hour);
      }
      targetDp = sum;
    }
  } else if (typeof context?.startHour === 'number') {
    const count = Math.max(1, Math.trunc(context.hours ?? 1));
    let sum = 0;
    for (let i = 0; i < count; i += 1) {
      sum += perHourDp(context.startHour + i);
    }
    targetDp = sum;
  } else {
    const count = Math.max(1, Math.trunc(context?.hours ?? 1));
    targetDp = (context?.isNightSession ? nightDp : baseDp) * count;
  }

  return Math.min(totalAmount, Math.ceil(targetDp));
}
