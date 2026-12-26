import type { Pool, PoolClient } from 'pg';
import { getAppPool } from '@/db/pool';
import { getBookingQuoteInputs } from '@/modules/venue/service';
import {
  calculateBookingPrice,
  calculateMinimumDp,
  getJakartaParts,
  normalizeTimeString,
  type HolidayInput,
  type PricingRuleInput,
} from './pricing';
import {
  validateBookingRules,
  type BlackoutInput,
  type BookingRuleSettingsInput,
  type OperatingHourInput,
} from './rules';

export type SlotDisplayStatus = 'AVAILABLE' | 'HOLD' | 'BOOKED' | 'UNAVAILABLE';

export interface PublicOccupancy {
  startAt: Date;
  endAt: Date;
  status: 'HOLD' | 'BOOKED';
}

export interface ScheduleSlotItem {
  hour: number;
  startIso: string;
  endIso: string;
  label: string;
  status: SlotDisplayStatus;
  pricePerHour: number | null;
  isPeak: boolean;
  reason?: string;
  blackoutReason?: string;
}

export interface SuggestedSlot {
  date: string;
  startHour: number;
  hours: number;
  label: string;
  totalAmount: number;
}

export interface LateNightExtensionInfo {
  available: boolean;
  pricePerHour: number | null;
  reason?: string;
  thirdHourAvailable?: boolean;
  thirdHourPricePerHour?: number | null;
  thirdHourReason?: string;
}

export interface DayScheduleResponse {
  date: string;
  isOpen: boolean;
  minBookingHours: number;
  maxBookingHours: number;
  maxAdvanceDays: number;
  dpMode: 'PERCENT' | 'FIXED';
  dpMinPercent: number;
  dpMinAmount: number;
  dpNightMinAmount?: number;
  holdMinutes: number;
  slots: ScheduleSlotItem[];
  lateNightExtension?: LateNightExtensionInfo;
}

export function jakartaDateHourToDate(isoDate: string, hour: number): Date {
  const hh = String(hour).padStart(2, '0');
  if (hour === 24) {
    const dt = new Date(`${isoDate}T00:00:00+07:00`);
    return new Date(dt.getTime() + 24 * 3_600_000);
  }
  return new Date(`${isoDate}T${hh}:00:00+07:00`);
}

export function addIsoDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function parseTstzrangeBounds(rangeStr: string): { startAt: Date; endAt: Date } | null {
  const trimmed = rangeStr.trim();
  const inner = trimmed.slice(1, -1);
  const commaIdx = inner.indexOf(',');
  if (commaIdx === -1) return null;
  const rawStart = inner.slice(0, commaIdx).replace(/^"|"$/g, '').trim();
  const rawEnd = inner
    .slice(commaIdx + 1)
    .replace(/^"|"$/g, '')
    .trim();
  const startAt = new Date(rawStart);
  const endAt = new Date(rawEnd);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    return null;
  }
  return { startAt, endAt };
}

export function buildDayScheduleSlots(params: {
  date: string;
  now: Date;
  settings: BookingRuleSettingsInput;
  operatingHours: OperatingHourInput[];
  pricingRules: PricingRuleInput[];
  holidays: HolidayInput[];
  blackouts: BlackoutInput[];
  occupancies: PublicOccupancy[];
}): {
  isOpen: boolean;
  slots: ScheduleSlotItem[];
  lateNightExtension?: LateNightExtensionInfo;
} {
  const { date, now, settings, operatingHours, pricingRules, holidays, blackouts, occupancies } =
    params;

  const dayStart = jakartaDateHourToDate(date, 0);
  const { dayOfWeek } = getJakartaParts(dayStart);
  const opHour = operatingHours.find((o) => o.dayOfWeek === dayOfWeek);

  if (!opHour || !opHour.isOpen) {
    return { isOpen: false, slots: [] };
  }

  const openHour = Number(normalizeTimeString(opHour.openTime).slice(0, 2));
  const closeHour = Number(normalizeTimeString(opHour.closeTime).slice(0, 2));
  const slots: ScheduleSlotItem[] = [];

  for (let hour = openHour; hour < closeHour; hour += 1) {
    const startAt = jakartaDateHourToDate(date, hour);
    const endAt = jakartaDateHourToDate(date, hour + 1);
    const endHourLabel = hour + 1 === 24 ? '00' : String((hour + 1) % 24).padStart(2, '0');
    const label = `${String(hour).padStart(2, '0')}:00 - ${endHourLabel}:00`;

    let pricePerHour: number | null = null;
    let isPeak = false;
    try {
      const quoted = calculateBookingPrice({
        startAt,
        endAt,
        rules: pricingRules,
        holidays,
      });
      pricePerHour = quoted.totalAmount;
      isPeak = quoted.breakdown[0]?.isPeak ?? false;
    } catch {
      pricePerHour = null;
    }

    // Cek aturan ketersediaan dasar (past, maxAdvanceDays, blackout)
    const ruleCheck = validateBookingRules({
      startAt,
      endAt,
      now,
      settings: { ...settings, minBookingHours: 1 },
      operatingHours,
      blackouts,
    });

    const overlappingOcc = occupancies.find(
      (occ) => startAt.getTime() < occ.endAt.getTime() && endAt.getTime() > occ.startAt.getTime(),
    );

    let status: SlotDisplayStatus = 'AVAILABLE';
    let reason: string | undefined;
    let blackoutReason: string | undefined;

    if (!ruleCheck.valid) {
      status = 'UNAVAILABLE';
      reason = ruleCheck.message;
      if (ruleCheck.code === 'SLOT_BLACKED_OUT' && ruleCheck.blackoutReason) {
        blackoutReason = ruleCheck.blackoutReason;
      }
    } else if (overlappingOcc) {
      status = overlappingOcc.status === 'HOLD' ? 'HOLD' : 'BOOKED';
      reason = overlappingOcc.status === 'HOLD' ? 'Sedang ditahan pelanggan lain' : 'Sudah dipesan';
    } else if (pricePerHour === null) {
      status = 'UNAVAILABLE';
      reason = 'Tarif belum dikonfigurasi';
    }

    slots.push({
      hour,
      startIso: startAt.toISOString(),
      endIso: endAt.toISOString(),
      label,
      status,
      pricePerHour,
      isPeak,
      reason,
      ...(blackoutReason ? { blackoutReason } : {}),
    });
  }

  let lateNightExtension: LateNightExtensionInfo | undefined;
  if (closeHour === 23 && settings.maxBookingHours >= 2) {
    const extStartAt = jakartaDateHourToDate(date, 23);
    const extEndAt = jakartaDateHourToDate(date, 24);
    const twoHourStartAt = jakartaDateHourToDate(date, 22);

    let extPricePerHour: number | null = null;
    try {
      const extQuoted = calculateBookingPrice({
        startAt: extStartAt,
        endAt: extEndAt,
        rules: pricingRules,
        holidays,
      });
      extPricePerHour = extQuoted.totalAmount;
    } catch {
      extPricePerHour = null;
    }

    const extRuleCheck = validateBookingRules({
      startAt: twoHourStartAt,
      endAt: extEndAt,
      now,
      settings: { ...settings, minBookingHours: 1 },
      operatingHours,
      blackouts,
    });

    const extOverlappingOcc = occupancies.find(
      (occ) =>
        extStartAt.getTime() < occ.endAt.getTime() && extEndAt.getTime() > occ.startAt.getTime(),
    );

    if (!extRuleCheck.valid) {
      lateNightExtension = {
        available: false,
        pricePerHour: extPricePerHour,
        reason: extRuleCheck.message,
      };
    } else if (extOverlappingOcc) {
      lateNightExtension = {
        available: false,
        pricePerHour: extPricePerHour,
        reason:
          extOverlappingOcc.status === 'HOLD'
            ? 'Slot 23:00–24:00 sedang ditahan pelanggan lain'
            : 'Slot 23:00–24:00 sudah dipesan',
      };
    } else if (extPricePerHour === null) {
      lateNightExtension = {
        available: false,
        pricePerHour: null,
        reason: 'Tarif 23:00–24:00 belum dikonfigurasi',
      };
    } else {
      lateNightExtension = {
        available: true,
        pricePerHour: extPricePerHour,
      };
    }

    if (settings.maxBookingHours >= 3) {
      const nextDateIso = addIsoDays(date, 1);
      const ext3StartAt = extEndAt;
      const ext3EndAt = jakartaDateHourToDate(nextDateIso, 1);

      let ext3PricePerHour: number | null = null;
      try {
        const ext3Quoted = calculateBookingPrice({
          startAt: ext3StartAt,
          endAt: ext3EndAt,
          rules: pricingRules,
          holidays,
        });
        ext3PricePerHour = ext3Quoted.totalAmount;
      } catch {
        ext3PricePerHour = null;
      }

      const ext3RuleCheck = validateBookingRules({
        startAt: twoHourStartAt,
        endAt: ext3EndAt,
        now,
        settings: { ...settings, minBookingHours: 1 },
        operatingHours,
        blackouts,
      });

      const ext3OverlappingOcc = occupancies.find(
        (occ) =>
          ext3StartAt.getTime() < occ.endAt.getTime() &&
          ext3EndAt.getTime() > occ.startAt.getTime(),
      );

      if (!lateNightExtension.available) {
        lateNightExtension.thirdHourAvailable = false;
        lateNightExtension.thirdHourPricePerHour = ext3PricePerHour;
        lateNightExtension.thirdHourReason = lateNightExtension.reason;
      } else if (!ext3RuleCheck.valid) {
        lateNightExtension.thirdHourAvailable = false;
        lateNightExtension.thirdHourPricePerHour = ext3PricePerHour;
        lateNightExtension.thirdHourReason = ext3RuleCheck.message;
      } else if (ext3OverlappingOcc) {
        lateNightExtension.thirdHourAvailable = false;
        lateNightExtension.thirdHourPricePerHour = ext3PricePerHour;
        lateNightExtension.thirdHourReason =
          ext3OverlappingOcc.status === 'HOLD'
            ? 'Slot 00:00–01:00 sedang ditahan pelanggan lain'
            : 'Slot 00:00–01:00 sudah dipesan';
      } else if (ext3PricePerHour === null) {
        lateNightExtension.thirdHourAvailable = false;
        lateNightExtension.thirdHourPricePerHour = null;
        lateNightExtension.thirdHourReason = 'Tarif 00:00–01:00 belum dikonfigurasi';
      } else {
        lateNightExtension.thirdHourAvailable = true;
        lateNightExtension.thirdHourPricePerHour = ext3PricePerHour;
      }
    }
  }

  return { isOpen: true, slots, lateNightExtension };
}

export function findNearestAvailableSlots(params: {
  date: string;
  desiredHours: number;
  now: Date;
  settings: BookingRuleSettingsInput;
  operatingHours: OperatingHourInput[];
  pricingRules: PricingRuleInput[];
  holidays: HolidayInput[];
  blackouts: BlackoutInput[];
  occupancies: PublicOccupancy[];
  excludeStartHour?: number;
  maxSuggestions?: number;
}): SuggestedSlot[] {
  const {
    date,
    desiredHours,
    now,
    settings,
    operatingHours,
    pricingRules,
    holidays,
    blackouts,
    occupancies,
    excludeStartHour,
    maxSuggestions = 4,
  } = params;

  const { isOpen, slots, lateNightExtension } = buildDayScheduleSlots({
    date,
    now,
    settings,
    operatingHours,
    pricingRules,
    holidays,
    blackouts,
    occupancies,
  });

  if (!isOpen || slots.length === 0) {
    return [];
  }

  const candidates: Array<{ slot: SuggestedSlot; distance: number }> = [];
  for (let i = 0; i <= slots.length - desiredHours; i += 1) {
    const slice = slots.slice(i, i + desiredHours);
    const first = slice[0]!;
    if (excludeStartHour !== undefined && first.hour === excludeStartHour) {
      continue;
    }

    const contiguous = slice.every(
      (s, idx) => s.status === 'AVAILABLE' && s.hour === first.hour + idx,
    );
    if (!contiguous) continue;

    const totalAmount = slice.reduce((acc, s) => acc + (s.pricePerHour ?? 0), 0);
    const rawEnd = first.hour + desiredHours;
    const endHour = rawEnd % 24;
    candidates.push({
      slot: {
        date,
        startHour: first.hour,
        hours: desiredHours,
        label: `${String(first.hour).padStart(2, '0')}:00 - ${String(endHour).padStart(2, '0')}:00`,
        totalAmount,
      },
      distance:
        excludeStartHour !== undefined ? Math.abs(first.hour - excludeStartHour) : first.hour,
    });
  }

  if (desiredHours === 2 && excludeStartHour !== 22) {
    const slot22 = slots.find((s) => s.hour === 22);
    if (
      slot22 &&
      slot22.status === 'AVAILABLE' &&
      lateNightExtension?.available &&
      lateNightExtension.pricePerHour !== null
    ) {
      candidates.push({
        slot: {
          date,
          startHour: 22,
          hours: 2,
          label: '22:00 - 24:00',
          totalAmount: (slot22.pricePerHour ?? 0) + lateNightExtension.pricePerHour,
        },
        distance: excludeStartHour !== undefined ? Math.abs(22 - excludeStartHour) : 22,
      });
    }
  }

  if (desiredHours === 3 && excludeStartHour !== 22) {
    const slot22 = slots.find((s) => s.hour === 22);
    if (
      slot22 &&
      slot22.status === 'AVAILABLE' &&
      lateNightExtension?.available &&
      lateNightExtension.pricePerHour !== null &&
      lateNightExtension.thirdHourAvailable &&
      lateNightExtension.thirdHourPricePerHour !== null &&
      lateNightExtension.thirdHourPricePerHour !== undefined
    ) {
      candidates.push({
        slot: {
          date,
          startHour: 22,
          hours: 3,
          label: '22:00 - 01:00',
          totalAmount:
            (slot22.pricePerHour ?? 0) +
            lateNightExtension.pricePerHour +
            lateNightExtension.thirdHourPricePerHour,
        },
        distance: excludeStartHour !== undefined ? Math.abs(22 - excludeStartHour) : 22,
      });
    }
  }

  return candidates
    .sort((a, b) => a.distance - b.distance || a.slot.startHour - b.slot.startHour)
    .slice(0, maxSuggestions)
    .map((c) => c.slot);
}

export async function fetchPublicOccupancies(
  from: Date,
  to: Date,
  executor: Pick<Pool, 'query'> | Pick<PoolClient, 'query'> = getAppPool(),
): Promise<PublicOccupancy[]> {
  const res = await executor.query<{
    time_range: string;
    occupancy_status: 'HOLD' | 'BOOKED';
  }>(
    `SELECT time_range::text, occupancy_status
     FROM get_public_slot_occupancies(1::smallint, $1::timestamptz, $2::timestamptz)`,
    [from.toISOString(), to.toISOString()],
  );

  const items: PublicOccupancy[] = [];
  for (const row of res.rows) {
    const bounds = parseTstzrangeBounds(row.time_range);
    if (bounds) {
      items.push({ ...bounds, status: row.occupancy_status });
    }
  }
  return items;
}

export async function getDayScheduleFromDb(
  dateIso: string,
  executor: Pick<Pool, 'query'> | Pick<PoolClient, 'query'> = getAppPool(),
  now: Date = new Date(),
): Promise<DayScheduleResponse> {
  const dayStart = jakartaDateHourToDate(dateIso, 0);
  const dayEnd = jakartaDateHourToDate(addIsoDays(dateIso, 1), 1);

  const [{ settings, operatingHours, pricingRules, holidays, blackouts }, occupancies] =
    await Promise.all([
      getBookingQuoteInputs(executor),
      fetchPublicOccupancies(dayStart, dayEnd, executor),
    ]);

  const { isOpen, slots, lateNightExtension } = buildDayScheduleSlots({
    date: dateIso,
    now,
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
}

export async function getHomeOverviewFromDb(
  executor: Pick<Pool, 'query'> | Pick<PoolClient, 'query'> = getAppPool(),
  now: Date = new Date(),
) {
  const jakartaParts = getJakartaParts(now);
  const today = jakartaParts.localDate;
  const todayDayOfWeek = jakartaParts.dayOfWeek;
  const tomorrow = addIsoDays(today, 1);

  const rangeStart = jakartaDateHourToDate(today, 0);
  const rangeEnd = jakartaDateHourToDate(addIsoDays(tomorrow, 1), 1);

  const [{ settings, operatingHours, pricingRules, holidays, blackouts }, occupancies] =
    await Promise.all([
      getBookingQuoteInputs(executor),
      fetchPublicOccupancies(rangeStart, rangeEnd, executor),
    ]);

  const blackoutInputs = blackouts.map((b) => ({
    id: b.id,
    startAt: new Date(b.startAt),
    endAt: new Date(b.endAt),
    reason: b.reason,
  }));

  const todaySchedule = buildDayScheduleSlots({
    date: today,
    now,
    settings,
    operatingHours,
    pricingRules,
    holidays,
    blackouts: blackoutInputs,
    occupancies,
  });

  const tomorrowSchedule = buildDayScheduleSlots({
    date: tomorrow,
    now,
    settings,
    operatingHours,
    pricingRules,
    holidays,
    blackouts: blackoutInputs,
    occupancies,
  });

  const activePricingRules = pricingRules.filter(
    (r) => r.isActive && (r.validTo === null || r.validTo >= today),
  );
  const activePrices = activePricingRules.map((r) => r.pricePerHour);
  const startingPrice = activePrices.length > 0 ? Math.min(...activePrices) : null;

  const sampleMinDp =
    startingPrice !== null
      ? calculateMinimumDp(
          startingPrice,
          {
            mode: settings.dpMode,
            minPercent: settings.dpMinPercent,
            minAmount: settings.dpMinAmount,
            nightMinAmount: settings.dpNightMinAmount,
          },
          { isNightSession: false },
        )
      : null;

  return {
    settings,
    operatingHours,
    pricingRules: activePricingRules,
    startingPrice,
    sampleMinDp,
    todayDayOfWeek,
    today: { date: today, ...todaySchedule },
    tomorrow: { date: tomorrow, ...tomorrowSchedule },
  };
}
