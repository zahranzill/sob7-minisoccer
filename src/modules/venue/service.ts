import type { Pool, PoolClient } from 'pg';
import { getAppPool } from '@/db/pool';
import { withDbContext } from '@/db/context';
import type { DayType } from '@/db/types';
import { writeAuditLog } from '@/lib/audit';
import type { AuthUser } from '@/modules/auth/session';
import { normalizeTimeString } from '@/modules/booking/pricing';
import {
  publishPricingScheduleSchema,
  updateDpSettingsSchema,
  updateOperatingHoursSchema,
  updateVenueSchema,
  upsertHolidaySchema,
} from './schemas';
import {
  DEFAULT_OWNER_BANK_ACCOUNT,
  type BlackoutRecord,
  type HolidayRecord,
  type OperatingHourRecord,
  type PricingRuleRecord,
  type VenueSettingsRecord,
} from './types';

export interface VenueMutationFailure {
  ok: false;
  status: number;
  error: string;
  fieldErrors?: Record<string, string[]>;
}

export interface VenueMutationSuccess<T = void> {
  ok: true;
  data: T;
}

export type VenueMutationResult<T = void> = VenueMutationSuccess<T> | VenueMutationFailure;

function mapVenueRow(row: {
  id: number;
  name: string;
  address: string;
  description: string | null;
  lat: string | number | null;
  lng: string | number | null;
  map_url: string | null;
  photos: unknown;
  facilities: unknown;
  whatsapp_number?: string;
  bank_name?: string;
  bank_account_number?: string;
  bank_account_holder?: string;
  timezone: string;
  dp_mode: 'PERCENT' | 'FIXED';
  dp_min_percent: number;
  dp_min_amount: number;
  dp_night_min_amount?: number;
  settlement_deadline_hours: number;
  hold_minutes: number;
  min_booking_hours: number;
  max_booking_hours: number;
  max_advance_days: number;
  policy_version: string;
  is_active: boolean;
  updated_at: Date;
}): VenueSettingsRecord {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    description: row.description,
    lat: row.lat !== null ? Number(row.lat) : null,
    lng: row.lng !== null ? Number(row.lng) : null,
    mapUrl: row.map_url,
    photos: Array.isArray(row.photos) ? row.photos.map(String) : [],
    facilities: Array.isArray(row.facilities) ? row.facilities.map(String) : [],
    whatsappNumber: row.whatsapp_number ?? '6285284661686',
    bankName: row.bank_name?.trim() || DEFAULT_OWNER_BANK_ACCOUNT.bankName,
    bankAccountNumber: row.bank_account_number?.trim() || DEFAULT_OWNER_BANK_ACCOUNT.accountNumber,
    bankAccountHolder: row.bank_account_holder?.trim() || DEFAULT_OWNER_BANK_ACCOUNT.accountHolder,
    timezone: row.timezone,
    dpMode: row.dp_mode,
    dpMinPercent: row.dp_min_percent,
    dpMinAmount: row.dp_min_amount,
    dpNightMinAmount: row.dp_night_min_amount ?? row.dp_min_amount,
    settlementDeadlineHours: row.settlement_deadline_hours,
    holdMinutes: row.hold_minutes,
    minBookingHours: row.min_booking_hours,
    maxBookingHours: row.max_booking_hours,
    maxAdvanceDays: row.max_advance_days,
    policyVersion: row.policy_version,
    isActive: row.is_active,
    updatedAt: row.updated_at.toISOString(),
  };
}

const VENUE_SELECT_SQL = `
  SELECT
    id, name, address, description, lat, lng, map_url, photos, facilities, whatsapp_number,
    bank_name, bank_account_number, bank_account_holder,
    timezone, dp_mode, dp_min_percent, dp_min_amount, dp_night_min_amount, settlement_deadline_hours,
    hold_minutes, min_booking_hours, max_booking_hours, max_advance_days,
    policy_version, is_active, updated_at
  FROM venue_settings
  WHERE id = 1
  LIMIT 1
`;

const VENUE_SELECT_LEGACY_SQL = `
  SELECT
    id, name, address, description, lat, lng, map_url, photos, facilities, whatsapp_number,
    bank_name, bank_account_number, bank_account_holder,
    timezone, dp_mode, dp_min_percent, dp_min_amount, settlement_deadline_hours,
    hold_minutes, min_booking_hours, max_booking_hours, max_advance_days,
    policy_version, is_active, updated_at
  FROM venue_settings
  WHERE id = 1
  LIMIT 1
`;

function isUndefinedColumnError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === '42703'
  );
}

export async function getVenueSettings(
  executor: Pick<Pool, 'query'> | Pick<PoolClient, 'query'> = getAppPool(),
): Promise<VenueSettingsRecord> {
  let res;
  try {
    res = await executor.query(VENUE_SELECT_SQL);
  } catch (error) {
    if (!isUndefinedColumnError(error)) {
      throw error;
    }
    res = await executor.query(VENUE_SELECT_LEGACY_SQL);
  }
  const row = res.rows[0];
  if (!row) {
    throw new Error('venue_settings belum terisi. Jalankan migrasi dan seed terlebih dahulu.');
  }
  return mapVenueRow(row);
}

export async function getOperatingHours(
  executor: Pick<Pool, 'query'> | Pick<PoolClient, 'query'> = getAppPool(),
): Promise<OperatingHourRecord[]> {
  const res = await executor.query<{
    day_of_week: number;
    open_time: string;
    close_time: string;
    is_open: boolean;
  }>(
    `SELECT day_of_week, open_time::text, close_time::text, is_open
     FROM operating_hours
     ORDER BY day_of_week ASC`,
  );
  return res.rows.map((r) => ({
    dayOfWeek: r.day_of_week,
    openTime: r.open_time,
    closeTime: r.close_time,
    isOpen: r.is_open,
  }));
}

export async function getPricingRules(
  executor: Pick<Pool, 'query'> | Pick<PoolClient, 'query'> = getAppPool(),
  options: { activeOnly?: boolean } = {},
): Promise<PricingRuleRecord[]> {
  const activeFilter = options.activeOnly
    ? `AND is_active = true AND (valid_to IS NULL OR valid_to >= (now() AT TIME ZONE 'Asia/Jakarta')::date)`
    : '';
  const res = await executor.query<{
    id: string;
    field_id: number;
    day_type: DayType;
    label: string | null;
    is_peak: boolean;
    start_time: string;
    end_time: string;
    price_per_hour: number;
    valid_from: string;
    valid_to: string | null;
    is_active: boolean;
  }>(
    `SELECT
       id, field_id, day_type, label, is_peak,
       start_time::text, end_time::text, price_per_hour,
       to_char(valid_from, 'YYYY-MM-DD') AS valid_from,
       CASE WHEN valid_to IS NULL THEN NULL ELSE to_char(valid_to, 'YYYY-MM-DD') END AS valid_to,
       is_active
     FROM pricing_rules
     WHERE field_id = 1
       ${activeFilter}
     ORDER BY day_type ASC, valid_from DESC, start_time ASC`,
  );

  return res.rows.map((r) => ({
    id: r.id,
    fieldId: r.field_id,
    dayType: r.day_type,
    label: r.label,
    isPeak: r.is_peak,
    startTime: r.start_time,
    endTime: r.end_time,
    pricePerHour: r.price_per_hour,
    validFrom: r.valid_from,
    validTo: r.valid_to,
    isActive: r.is_active,
  }));
}

export async function getHolidays(
  executor: Pick<Pool, 'query'> | Pick<PoolClient, 'query'> = getAppPool(),
): Promise<HolidayRecord[]> {
  const res = await executor.query<{
    id: string;
    holiday_date: string;
    name: string;
    is_active: boolean;
  }>(
    `SELECT id, to_char(holiday_date, 'YYYY-MM-DD') AS holiday_date, name, is_active
     FROM holidays
     ORDER BY holiday_date ASC`,
  );
  return res.rows.map((r) => ({
    id: r.id,
    holidayDate: r.holiday_date,
    name: r.name,
    isActive: r.is_active,
  }));
}

export async function getBlackouts(
  executor: Pick<Pool, 'query'> | Pick<PoolClient, 'query'> = getAppPool(),
  options: { activeOnly?: boolean } = {},
): Promise<BlackoutRecord[]> {
  const activeFilter = options.activeOnly ? `AND end_at >= now() - interval '1 day'` : '';
  const res = await executor.query<{
    id: string;
    field_id: number;
    start_at: Date;
    end_at: Date;
    reason: string;
  }>(
    `SELECT id, field_id, start_at, end_at, reason
     FROM blackouts
     WHERE field_id = 1
       ${activeFilter}
     ORDER BY start_at ASC`,
  );
  return res.rows.map((r) => ({
    id: r.id,
    fieldId: r.field_id,
    startAt: r.start_at.toISOString(),
    endAt: r.end_at.toISOString(),
    reason: r.reason,
  }));
}

export async function getBookingQuoteInputs(
  executor: Pick<Pool, 'query'> | Pick<PoolClient, 'query'> = getAppPool(),
) {
  const [settings, operatingHours, pricingRules, holidays, blackouts] = await Promise.all([
    getVenueSettings(executor),
    getOperatingHours(executor),
    getPricingRules(executor, { activeOnly: true }),
    getHolidays(executor),
    getBlackouts(executor, { activeOnly: true }),
  ]);
  return { settings, operatingHours, pricingRules, holidays, blackouts };
}

function assertOwner(actor: AuthUser): VenueMutationFailure | null {
  if (actor.role !== 'owner') {
    return { ok: false, status: 403, error: 'Hanya Owner yang dapat mengubah pengaturan ini.' };
  }
  return null;
}

export async function updateVenueSettings(
  actor: AuthUser,
  input: unknown,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  pool?: Pool,
): Promise<VenueMutationResult<VenueSettingsRecord>> {
  const denied = assertOwner(actor);
  if (denied) return denied;

  const parsed = updateVenueSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'Periksa kembali data venue.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const dbPool = pool ?? getAppPool();
  const updated = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const before = await getVenueSettings(client);
      const res = await client.query(
        `UPDATE venue_settings
         SET name = $1,
             address = $2,
             description = $3,
             lat = $4,
             lng = $5,
             map_url = $6,
             photos = $7::jsonb,
             facilities = $8::jsonb,
             whatsapp_number = $9,
             bank_name = $10,
             bank_account_number = $11,
             bank_account_holder = $12
         WHERE id = 1
         RETURNING
           id, name, address, description, lat, lng, map_url, photos, facilities, whatsapp_number,
           bank_name, bank_account_number, bank_account_holder,
           timezone, dp_mode, dp_min_percent, dp_min_amount, dp_night_min_amount, settlement_deadline_hours,
           hold_minutes, min_booking_hours, max_booking_hours, max_advance_days,
           policy_version, is_active, updated_at`,
        [
          parsed.data.name,
          parsed.data.address,
          parsed.data.description || null,
          parsed.data.lat,
          parsed.data.lng,
          parsed.data.mapUrl || null,
          JSON.stringify(parsed.data.photos),
          JSON.stringify(parsed.data.facilities),
          parsed.data.whatsappNumber,
          parsed.data.bankName,
          parsed.data.bankAccountNumber,
          parsed.data.bankAccountHolder,
        ],
      );
      const after = mapVenueRow(res.rows[0]);

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'VENUE_SETTINGS_UPDATED',
          entity: 'venue_settings',
          entityId: '1',
          beforeData: {
            name: before.name,
            address: before.address,
            description: before.description,
            lat: before.lat,
            lng: before.lng,
            mapUrl: before.mapUrl,
            photos: before.photos,
            facilities: before.facilities,
            whatsappNumber: before.whatsappNumber,
            bankName: before.bankName,
            bankAccountNumber: before.bankAccountNumber,
            bankAccountHolder: before.bankAccountHolder,
          },
          afterData: {
            name: after.name,
            address: after.address,
            description: after.description,
            lat: after.lat,
            lng: after.lng,
            mapUrl: after.mapUrl,
            photos: after.photos,
            facilities: after.facilities,
            whatsappNumber: after.whatsappNumber,
            bankName: after.bankName,
            bankAccountNumber: after.bankAccountNumber,
            bankAccountHolder: after.bankAccountHolder,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return after;
    },
    dbPool,
  );

  return { ok: true, data: updated };
}

export async function updateDpAndBookingSettings(
  actor: AuthUser,
  input: unknown,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  pool?: Pool,
): Promise<VenueMutationResult<VenueSettingsRecord>> {
  const denied = assertOwner(actor);
  if (denied) return denied;

  const parsed = updateDpSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'Periksa kembali pengaturan DP dan aturan pemesanan.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const dbPool = pool ?? getAppPool();
  const updated = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const before = await getVenueSettings(client);
      const nextNightMinAmount =
        parsed.data.dpNightMinAmount ?? before.dpNightMinAmount ?? parsed.data.dpMinAmount;
      const res = await client.query(
        `UPDATE venue_settings
         SET dp_mode = $1,
             dp_min_percent = $2,
             dp_min_amount = $3,
             dp_night_min_amount = $4,
             settlement_deadline_hours = $5,
             hold_minutes = $6,
             min_booking_hours = $7,
             max_booking_hours = $8,
             max_advance_days = $9
         WHERE id = 1
         RETURNING
           id, name, address, description, lat, lng, map_url, photos, facilities,
           timezone, dp_mode, dp_min_percent, dp_min_amount, dp_night_min_amount, settlement_deadline_hours,
           hold_minutes, min_booking_hours, max_booking_hours, max_advance_days,
           policy_version, is_active, updated_at`,
        [
          parsed.data.dpMode,
          parsed.data.dpMinPercent,
          parsed.data.dpMinAmount,
          nextNightMinAmount,
          parsed.data.settlementDeadlineHours,
          parsed.data.holdMinutes,
          parsed.data.minBookingHours,
          parsed.data.maxBookingHours,
          parsed.data.maxAdvanceDays,
        ],
      );
      const after = mapVenueRow(res.rows[0]);

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'DP_SETTINGS_UPDATED',
          entity: 'venue_settings',
          entityId: '1',
          beforeData: {
            dpMode: before.dpMode,
            dpMinPercent: before.dpMinPercent,
            dpMinAmount: before.dpMinAmount,
            dpNightMinAmount: before.dpNightMinAmount,
            settlementDeadlineHours: before.settlementDeadlineHours,
            holdMinutes: before.holdMinutes,
            minBookingHours: before.minBookingHours,
            maxBookingHours: before.maxBookingHours,
            maxAdvanceDays: before.maxAdvanceDays,
          },
          afterData: {
            dpMode: after.dpMode,
            dpMinPercent: after.dpMinPercent,
            dpMinAmount: after.dpMinAmount,
            dpNightMinAmount: after.dpNightMinAmount,
            settlementDeadlineHours: after.settlementDeadlineHours,
            holdMinutes: after.holdMinutes,
            minBookingHours: after.minBookingHours,
            maxBookingHours: after.maxBookingHours,
            maxAdvanceDays: after.maxAdvanceDays,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return after;
    },
    dbPool,
  );

  return { ok: true, data: updated };
}

export async function updateOperatingHours(
  actor: AuthUser,
  input: unknown,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  pool?: Pool,
): Promise<VenueMutationResult<OperatingHourRecord[]>> {
  const denied = assertOwner(actor);
  if (denied) return denied;

  const parsed = updateOperatingHoursSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'Periksa kembali jam operasional per hari.',
    };
  }

  const dbPool = pool ?? getAppPool();
  const updated = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const before = await getOperatingHours(client);

      for (const item of parsed.data) {
        await client.query(
          `INSERT INTO operating_hours (day_of_week, open_time, close_time, is_open)
           VALUES ($1, $2::time, $3::time, $4)
           ON CONFLICT (day_of_week) DO UPDATE
             SET open_time = EXCLUDED.open_time,
                 close_time = EXCLUDED.close_time,
                 is_open = EXCLUDED.is_open`,
          [
            item.dayOfWeek,
            normalizeTimeString(item.openTime),
            normalizeTimeString(item.closeTime),
            item.isOpen,
          ],
        );
      }

      const after = await getOperatingHours(client);

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'OPERATING_HOURS_UPDATED',
          entity: 'operating_hours',
          entityId: '1',
          beforeData: { operatingHours: before },
          afterData: { operatingHours: after },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return after;
    },
    dbPool,
  );

  return { ok: true, data: updated };
}

export async function publishPricingSchedule(
  actor: AuthUser,
  input: unknown,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  pool?: Pool,
): Promise<VenueMutationResult<PricingRuleRecord[]>> {
  const denied = assertOwner(actor);
  if (denied) return denied;

  const parsed = publishPricingScheduleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'Periksa kembali konfigurasi tarif harga.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { dayType, effectiveFrom, rules } = parsed.data;
  const targetDayTypes: DayType[] =
    dayType === 'ALL' ? ['WEEKDAY', 'WEEKEND', 'HOLIDAY'] : [dayType];
  const dbPool = pool ?? getAppPool();

  const createdRules = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const beforeRules = (await getPricingRules(client)).filter(
        (r) => targetDayTypes.includes(r.dayType) && r.isActive,
      );

      const inserted: PricingRuleRecord[] = [];
      for (const dt of targetDayTypes) {
        // Tutup aturan lama yang mulai sebelum effectiveFrom pada tanggal H-1 agar booking/jadwal sebelumnya tetap memakai tarif lama
        await client.query(
          `UPDATE pricing_rules
           SET valid_to = ($1::date - INTERVAL '1 day')::date
           WHERE field_id = 1
             AND day_type = $2
             AND is_active = true
             AND valid_from < $1::date
             AND (valid_to IS NULL OR valid_to >= $1::date)`,
          [effectiveFrom, dt],
        );

        // Nonaktifkan aturan yang valid_from >= effectiveFrom karena digantikan jadwal baru
        await client.query(
          `UPDATE pricing_rules
           SET is_active = false
           WHERE field_id = 1
             AND day_type = $2
             AND is_active = true
             AND valid_from >= $1::date`,
          [effectiveFrom, dt],
        );

        for (const rule of rules) {
          const res = await client.query<{
            id: string;
            field_id: number;
            day_type: DayType;
            label: string | null;
            is_peak: boolean;
            start_time: string;
            end_time: string;
            price_per_hour: number;
            valid_from: string;
            valid_to: string | null;
            is_active: boolean;
          }>(
            `INSERT INTO pricing_rules (
               field_id, day_type, label, is_peak, start_time, end_time,
               price_per_hour, valid_from, valid_to, is_active
             )
             VALUES (1, $1, $2, $3, $4::time, $5::time, $6, $7::date, NULL, true)
             RETURNING
               id, field_id, day_type, label, is_peak,
               start_time::text, end_time::text, price_per_hour,
               to_char(valid_from, 'YYYY-MM-DD') AS valid_from,
               CASE WHEN valid_to IS NULL THEN NULL ELSE to_char(valid_to, 'YYYY-MM-DD') END AS valid_to,
               is_active`,
            [
              dt,
              rule.label,
              rule.isPeak,
              normalizeTimeString(rule.startTime),
              normalizeTimeString(rule.endTime),
              rule.pricePerHour,
              effectiveFrom,
            ],
          );
          const r = res.rows[0]!;
          inserted.push({
            id: r.id,
            fieldId: r.field_id,
            dayType: r.day_type,
            label: r.label,
            isPeak: r.is_peak,
            startTime: r.start_time,
            endTime: r.end_time,
            pricePerHour: r.price_per_hour,
            validFrom: r.valid_from,
            validTo: r.valid_to,
            isActive: r.is_active,
          });
        }
      }

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'PRICING_RULES_UPDATED',
          entity: 'pricing_rules',
          entityId: dayType,
          beforeData: { dayType, effectiveFrom, rules: beforeRules },
          afterData: { dayType, effectiveFrom, rules: inserted },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return inserted;
    },
    dbPool,
  );

  return { ok: true, data: createdRules };
}

export async function upsertHoliday(
  actor: AuthUser,
  input: unknown,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  pool?: Pool,
): Promise<VenueMutationResult<HolidayRecord>> {
  const denied = assertOwner(actor);
  if (denied) return denied;

  const parsed = upsertHolidaySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: 'Periksa kembali data hari libur.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const dbPool = pool ?? getAppPool();
  const holiday = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const existingRes = await client.query<{
        id: string;
        holiday_date: string;
        name: string;
        is_active: boolean;
      }>(
        `SELECT id, to_char(holiday_date, 'YYYY-MM-DD') AS holiday_date, name, is_active
         FROM holidays
         WHERE holiday_date = $1::date
         LIMIT 1`,
        [parsed.data.holidayDate],
      );
      const before = existingRes.rows[0]
        ? {
            id: existingRes.rows[0].id,
            holidayDate: existingRes.rows[0].holiday_date,
            name: existingRes.rows[0].name,
            isActive: existingRes.rows[0].is_active,
          }
        : null;

      const res = await client.query<{
        id: string;
        holiday_date: string;
        name: string;
        is_active: boolean;
      }>(
        `INSERT INTO holidays (holiday_date, name, is_active)
         VALUES ($1::date, $2, $3)
         ON CONFLICT (holiday_date) DO UPDATE
           SET name = EXCLUDED.name,
               is_active = EXCLUDED.is_active
         RETURNING id, to_char(holiday_date, 'YYYY-MM-DD') AS holiday_date, name, is_active`,
        [parsed.data.holidayDate, parsed.data.name, parsed.data.isActive],
      );
      const row = res.rows[0]!;
      const after: HolidayRecord = {
        id: row.id,
        holidayDate: row.holiday_date,
        name: row.name,
        isActive: row.is_active,
      };

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'HOLIDAY_UPSERTED',
          entity: 'holidays',
          entityId: after.id,
          beforeData: before,
          afterData: {
            id: after.id,
            holidayDate: after.holidayDate,
            name: after.name,
            isActive: after.isActive,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return after;
    },
    dbPool,
  );

  return { ok: true, data: holiday };
}

export async function deleteHoliday(
  actor: AuthUser,
  holidayId: string,
  meta: { ipAddress?: string | null; userAgent?: string | null } = {},
  pool?: Pool,
): Promise<VenueMutationResult> {
  const denied = assertOwner(actor);
  if (denied) return denied;

  const dbPool = pool ?? getAppPool();
  const deleted = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const existing = await client.query<{
        id: string;
        holiday_date: string;
        name: string;
        is_active: boolean;
      }>(
        `DELETE FROM holidays
         WHERE id = $1
         RETURNING id, to_char(holiday_date, 'YYYY-MM-DD') AS holiday_date, name, is_active`,
        [holidayId],
      );
      const row = existing.rows[0];
      if (!row) return false;

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'HOLIDAY_DELETED',
          entity: 'holidays',
          entityId: row.id,
          beforeData: {
            id: row.id,
            holidayDate: row.holiday_date,
            name: row.name,
            isActive: row.is_active,
          },
          afterData: null,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return true;
    },
    dbPool,
  );

  if (!deleted) {
    return { ok: false, status: 404, error: 'Hari libur tidak ditemukan.' };
  }

  return { ok: true, data: undefined };
}
