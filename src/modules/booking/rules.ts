import { getJakartaParts, isWholeHourInJakarta, normalizeTimeString } from './pricing';

const ONE_HOUR_MS = 3_600_000;

export interface OperatingHourInput {
  dayOfWeek: number; // 0 = Minggu .. 6 = Sabtu
  openTime: string; // 'HH:MM:SS'
  closeTime: string; // 'HH:MM:SS'
  isOpen: boolean;
}

export interface BlackoutInput {
  id?: string;
  startAt: Date;
  endAt: Date;
  reason: string;
}

export interface BookingRuleSettingsInput {
  minBookingHours: number;
  maxBookingHours: number;
  maxAdvanceDays: number;
}

export type BookingRuleViolationCode =
  | 'INVALID_SLOT'
  | 'SLOT_IN_PAST'
  | 'DURATION_TOO_SHORT'
  | 'DURATION_TOO_LONG'
  | 'EXCEEDS_ADVANCE_DAYS'
  | 'OUTSIDE_OPERATING_HOURS'
  | 'SLOT_BLACKED_OUT';

export type BookingRuleValidationResult =
  | { valid: true; hours: number }
  | { valid: false; code: BookingRuleViolationCode; message: string; blackoutReason?: string };

function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Fungsi murni untuk memvalidasi aturan pemesanan terhadap pengaturan venue,
 * jam operasional, dan blackout slot dari database.
 */
export function validateBookingRules(params: {
  startAt: Date;
  endAt: Date;
  now: Date;
  settings: BookingRuleSettingsInput;
  operatingHours: OperatingHourInput[];
  blackouts: BlackoutInput[];
}): BookingRuleValidationResult {
  const { startAt, endAt, now, settings, operatingHours, blackouts } = params;

  if (
    !isWholeHourInJakarta(startAt) ||
    !isWholeHourInJakarta(endAt) ||
    endAt.getTime() <= startAt.getTime()
  ) {
    return {
      valid: false,
      code: 'INVALID_SLOT',
      message: 'Waktu mulai dan selesai harus berupa jam bulat dan akhir lebih besar dari awal.',
    };
  }

  const diffMs = endAt.getTime() - startAt.getTime();
  if (diffMs % ONE_HOUR_MS !== 0) {
    return {
      valid: false,
      code: 'INVALID_SLOT',
      message: 'Durasi pemesanan harus kelipatan 1 jam.',
    };
  }

  const hours = diffMs / ONE_HOUR_MS;
  if (hours < settings.minBookingHours) {
    return {
      valid: false,
      code: 'DURATION_TOO_SHORT',
      message: `Durasi pemesanan minimal ${settings.minBookingHours} jam.`,
    };
  }

  if (hours > settings.maxBookingHours) {
    return {
      valid: false,
      code: 'DURATION_TOO_LONG',
      message: `Durasi pemesanan maksimal ${settings.maxBookingHours} jam.`,
    };
  }

  if (startAt.getTime() < now.getTime()) {
    return {
      valid: false,
      code: 'SLOT_IN_PAST',
      message: 'Tidak dapat memesan slot waktu yang sudah lewat.',
    };
  }

  const todayJakarta = getJakartaParts(now).localDate;
  const maxAllowedDate = addDaysToIsoDate(todayJakarta, settings.maxAdvanceDays);
  const startDateJakarta = getJakartaParts(startAt).localDate;

  if (startDateJakarta > maxAllowedDate) {
    return {
      valid: false,
      code: 'EXCEEDS_ADVANCE_DAYS',
      message: `Pemesanan hanya dapat dilakukan maksimal ${settings.maxAdvanceDays} hari ke depan.`,
    };
  }

  const startParts = getJakartaParts(startAt);
  const startOpHour = operatingHours.find((o) => o.dayOfWeek === startParts.dayOfWeek);
  const startClose = startOpHour ? normalizeTimeString(startOpHour.closeTime) : null;
  const nextDateFromStart = addDaysToIsoDate(startDateJakarta, 1);

  for (let cursorMs = startAt.getTime(); cursorMs < endAt.getTime(); cursorMs += ONE_HOUR_MS) {
    const segParts = getJakartaParts(new Date(cursorMs));
    const opHour = operatingHours.find((o) => o.dayOfWeek === segParts.dayOfWeek);
    const open = opHour ? normalizeTimeString(opHour.openTime) : '';
    const close = opHour ? normalizeTimeString(opHour.closeTime) : '';

    const isLateNight23 =
      cursorMs > startAt.getTime() &&
      Boolean(startOpHour?.isOpen) &&
      startClose === '23:00:00' &&
      segParts.localDate === startDateJakarta &&
      segParts.hour === 23;

    const isLateNightAfterMidnight =
      cursorMs > startAt.getTime() &&
      Boolean(startOpHour?.isOpen) &&
      startClose === '23:00:00' &&
      startParts.hour === 22 &&
      segParts.localDate === nextDateFromStart &&
      segParts.hour === 0;

    const isLateNightContinuation = isLateNight23 || isLateNightAfterMidnight;

    if (!isLateNightContinuation && (!opHour || !opHour.isOpen)) {
      return {
        valid: false,
        code: 'OUTSIDE_OPERATING_HOURS',
        message: 'Slot berada pada hari di luar jam operasional venue.',
      };
    }

    const hourStart = segParts.timeStr;
    const hourEnd = `${String(segParts.hour + 1).padStart(2, '0')}:00:00`;

    if (!isLateNightContinuation && (hourStart < open || hourEnd > close)) {
      return {
        valid: false,
        code: 'OUTSIDE_OPERATING_HOURS',
        message: 'Slot berada di luar jam operasional lapangan.',
      };
    }
  }

  const overlappingBlackout = blackouts.find(
    (b) => startAt.getTime() < b.endAt.getTime() && endAt.getTime() > b.startAt.getTime(),
  );
  if (overlappingBlackout) {
    return {
      valid: false,
      code: 'SLOT_BLACKED_OUT',
      message: `Slot sedang diblokir: ${overlappingBlackout.reason}`,
      blackoutReason: overlappingBlackout.reason,
    };
  }

  return { valid: true, hours };
}
