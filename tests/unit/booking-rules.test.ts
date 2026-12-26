import { describe, it, expect, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import {
  validateBookingRules,
  type BlackoutInput,
  type BookingRuleSettingsInput,
  type OperatingHourInput,
} from '@/modules/booking/rules';
import {
  publishPricingSchedule,
  updateDpAndBookingSettings,
  updateVenueSettings,
} from '@/modules/venue/service';
import type { AuthUser } from '@/modules/auth/session';

const defaultSettings: BookingRuleSettingsInput = {
  minBookingHours: 1,
  maxBookingHours: 4,
  maxAdvanceDays: 14,
};

const defaultHours: OperatingHourInput[] = [
  { dayOfWeek: 0, openTime: '07:00:00', closeTime: '23:00:00', isOpen: false }, // Minggu tutup
  { dayOfWeek: 1, openTime: '07:00:00', closeTime: '23:00:00', isOpen: true },
  { dayOfWeek: 2, openTime: '07:00:00', closeTime: '23:00:00', isOpen: true },
  { dayOfWeek: 3, openTime: '07:00:00', closeTime: '23:00:00', isOpen: true },
  { dayOfWeek: 4, openTime: '07:00:00', closeTime: '23:00:00', isOpen: true },
  { dayOfWeek: 5, openTime: '07:00:00', closeTime: '23:00:00', isOpen: true },
  { dayOfWeek: 6, openTime: '08:00:00', closeTime: '22:00:00', isOpen: true },
];

const defaultBlackouts: BlackoutInput[] = [
  {
    startAt: new Date('2026-12-03T12:00:00+07:00'),
    endAt: new Date('2026-12-03T14:00:00+07:00'),
    reason: 'Perawatan rumput',
  },
];

const now = new Date('2026-12-01T08:00:00+07:00');

describe('validateBookingRules', () => {
  it('accepts valid booking inside operating hours and limits', () => {
    const res = validateBookingRules({
      startAt: new Date('2026-12-02T10:00:00+07:00'),
      endAt: new Date('2026-12-02T12:00:00+07:00'),
      now,
      settings: defaultSettings,
      operatingHours: defaultHours,
      blackouts: defaultBlackouts,
    });
    expect(res).toEqual({ valid: true, hours: 2 });
  });

  it('rejects duration below minBookingHours and above maxBookingHours', () => {
    const tooShort = validateBookingRules({
      startAt: new Date('2026-12-02T10:00:00+07:00'),
      endAt: new Date('2026-12-02T11:00:00+07:00'),
      now,
      settings: { ...defaultSettings, minBookingHours: 2 },
      operatingHours: defaultHours,
      blackouts: [],
    });
    expect(tooShort).toMatchObject({ valid: false, code: 'DURATION_TOO_SHORT' });

    const tooLong = validateBookingRules({
      startAt: new Date('2026-12-02T10:00:00+07:00'),
      endAt: new Date('2026-12-02T15:00:00+07:00'),
      now,
      settings: defaultSettings,
      operatingHours: defaultHours,
      blackouts: [],
    });
    expect(tooLong).toMatchObject({ valid: false, code: 'DURATION_TOO_LONG' });
  });

  it('rejects slots in the past and beyond maxAdvanceDays', () => {
    const inPast = validateBookingRules({
      startAt: new Date('2026-12-01T07:00:00+07:00'),
      endAt: new Date('2026-12-01T08:00:00+07:00'),
      now,
      settings: defaultSettings,
      operatingHours: defaultHours,
      blackouts: [],
    });
    expect(inPast).toMatchObject({ valid: false, code: 'SLOT_IN_PAST' });

    const tooFar = validateBookingRules({
      startAt: new Date('2026-12-20T10:00:00+07:00'),
      endAt: new Date('2026-12-20T11:00:00+07:00'),
      now,
      settings: defaultSettings,
      operatingHours: defaultHours,
      blackouts: [],
    });
    expect(tooFar).toMatchObject({ valid: false, code: 'EXCEEDS_ADVANCE_DAYS' });
  });

  it('rejects slots outside operating hours or on closed day', () => {
    const outside = validateBookingRules({
      startAt: new Date('2026-12-05T07:00:00+07:00'), // Sabtu buka 08:00
      endAt: new Date('2026-12-05T09:00:00+07:00'),
      now,
      settings: defaultSettings,
      operatingHours: defaultHours,
      blackouts: [],
    });
    expect(outside).toMatchObject({ valid: false, code: 'OUTSIDE_OPERATING_HOURS' });

    const closedDay = validateBookingRules({
      startAt: new Date('2026-12-06T10:00:00+07:00'), // Minggu tutup
      endAt: new Date('2026-12-06T12:00:00+07:00'),
      now,
      settings: defaultSettings,
      operatingHours: defaultHours,
      blackouts: [],
    });
    expect(closedDay).toMatchObject({ valid: false, code: 'OUTSIDE_OPERATING_HOURS' });
  });

  it('rejects slots overlapping a blackout window', () => {
    const blocked = validateBookingRules({
      startAt: new Date('2026-12-03T11:00:00+07:00'),
      endAt: new Date('2026-12-03T13:00:00+07:00'),
      now,
      settings: defaultSettings,
      operatingHours: defaultHours,
      blackouts: defaultBlackouts,
    });
    expect(blocked).toMatchObject({ valid: false, code: 'SLOT_BLACKED_OUT' });
  });

  it('allows 22:00 start for 2 hours ending 24:00, rejects 23:00 start, and enforces max 2h', () => {
    const strictSettings: BookingRuleSettingsInput = {
      minBookingHours: 1,
      maxBookingHours: 2,
      maxAdvanceDays: 30,
    };

    const allowedLate2h = validateBookingRules({
      startAt: new Date('2026-12-02T22:00:00+07:00'),
      endAt: new Date('2026-12-03T00:00:00+07:00'),
      now,
      settings: strictSettings,
      operatingHours: defaultHours,
      blackouts: [],
    });
    expect(allowedLate2h).toEqual({ valid: true, hours: 2 });

    const rejectedStart23 = validateBookingRules({
      startAt: new Date('2026-12-02T23:00:00+07:00'),
      endAt: new Date('2026-12-03T00:00:00+07:00'),
      now,
      settings: strictSettings,
      operatingHours: defaultHours,
      blackouts: [],
    });
    expect(rejectedStart23).toMatchObject({ valid: false, code: 'OUTSIDE_OPERATING_HOURS' });

    const rejected3h = validateBookingRules({
      startAt: new Date('2026-12-02T19:00:00+07:00'),
      endAt: new Date('2026-12-02T22:00:00+07:00'),
      now,
      settings: strictSettings,
      operatingHours: defaultHours,
      blackouts: [],
    });
    expect(rejected3h).toMatchObject({ valid: false, code: 'DURATION_TOO_LONG' });
  });

  it('allows 22:00 close-order bookings for 1, 2, or 3 hours (up to 01:00) while blocking 23:00/00:00 starts', () => {
    const officialSettings: BookingRuleSettingsInput = {
      minBookingHours: 1,
      maxBookingHours: 3,
      maxAdvanceDays: 30,
    };

    const late3h = validateBookingRules({
      startAt: new Date('2026-12-02T22:00:00+07:00'),
      endAt: new Date('2026-12-03T01:00:00+07:00'),
      now,
      settings: officialSettings,
      operatingHours: defaultHours,
      blackouts: [],
    });
    expect(late3h).toEqual({ valid: true, hours: 3 });

    const rejectedMidnightStart = validateBookingRules({
      startAt: new Date('2026-12-03T00:00:00+07:00'),
      endAt: new Date('2026-12-03T01:00:00+07:00'),
      now,
      settings: officialSettings,
      operatingHours: defaultHours,
      blackouts: [],
    });
    expect(rejectedMidnightStart).toMatchObject({
      valid: false,
      code: 'OUTSIDE_OPERATING_HOURS',
    });

    const blockedAfterMidnight = validateBookingRules({
      startAt: new Date('2026-12-02T22:00:00+07:00'),
      endAt: new Date('2026-12-03T01:00:00+07:00'),
      now,
      settings: officialSettings,
      operatingHours: defaultHours,
      blackouts: [
        {
          startAt: new Date('2026-12-03T00:00:00+07:00'),
          endAt: new Date('2026-12-03T01:00:00+07:00'),
          reason: 'Perawatan tengah malam',
        },
      ],
    });
    expect(blockedAfterMidnight).toMatchObject({ valid: false, code: 'SLOT_BLACKED_OUT' });
  });

  it('allows 23:00 - 00:00 close-order slot when closeTime is 24:00:00 and blocks 00:00 start', () => {
    const hours24: OperatingHourInput[] = Array.from({ length: 7 }, (_, i) => ({
      dayOfWeek: i,
      openTime: '07:00:00',
      closeTime: '24:00:00',
      isOpen: true,
    }));
    const settings24: BookingRuleSettingsInput = {
      minBookingHours: 1,
      maxBookingHours: 3,
      maxAdvanceDays: 30,
    };

    const allowed23 = validateBookingRules({
      startAt: new Date('2026-12-02T23:00:00+07:00'),
      endAt: new Date('2026-12-03T00:00:00+07:00'),
      now,
      settings: settings24,
      operatingHours: hours24,
      blackouts: [],
    });
    expect(allowed23).toEqual({ valid: true, hours: 1 });

    const allowed21to00 = validateBookingRules({
      startAt: new Date('2026-12-02T21:00:00+07:00'),
      endAt: new Date('2026-12-03T00:00:00+07:00'),
      now,
      settings: settings24,
      operatingHours: hours24,
      blackouts: [],
    });
    expect(allowed21to00).toEqual({ valid: true, hours: 3 });

    const rejected00 = validateBookingRules({
      startAt: new Date('2026-12-03T00:00:00+07:00'),
      endAt: new Date('2026-12-03T01:00:00+07:00'),
      now,
      settings: settings24,
      operatingHours: hours24,
      blackouts: [],
    });
    expect(rejected00).toMatchObject({ valid: false, code: 'OUTSIDE_OPERATING_HOURS' });
  });
});

describe('Owner-only settings mutations & audit logging', () => {
  const adminActor: AuthUser = {
    id: 'admin-1',
    phone: '+6281100000002',
    name: 'Admin',
    address: null,
    role: 'admin',
    mustChangePassword: false,
    status: 'ACTIVE',
  };

  const ownerActor: AuthUser = {
    id: 'owner-1',
    phone: '+6281100000001',
    name: 'Owner',
    address: null,
    role: 'owner',
    mustChangePassword: false,
    status: 'ACTIVE',
  };

  const baseVenueRow = {
    id: 1,
    name: 'SOB.7 Mini Soccer',
    address: 'Alamat Lama',
    description: 'Desc Lama',
    lat: -6.2,
    lng: 106.8,
    map_url: 'https://maps.google.com/?q=-6.2,106.8',
    photos: [],
    facilities: ['Parkir'],
    timezone: 'Asia/Jakarta',
    dp_mode: 'PERCENT',
    dp_min_percent: 50,
    dp_min_amount: 200_000,
    settlement_deadline_hours: 24,
    hold_minutes: 15,
    min_booking_hours: 1,
    max_booking_hours: 6,
    max_advance_days: 30,
    policy_version: 'v1',
    is_active: true,
    updated_at: new Date('2026-11-01T00:00:00Z'),
  };

  it('blocks non-owner roles from modifying settings', async () => {
    const resVenue = await updateVenueSettings(adminActor, {});
    const resDp = await updateDpAndBookingSettings(adminActor, {});
    const resPrice = await publishPricingSchedule(adminActor, {});
    expect(resVenue).toMatchObject({ ok: false, status: 403 });
    expect(resDp).toMatchObject({ ok: false, status: 403 });
    expect(resPrice).toMatchObject({ ok: false, status: 403 });
  });

  it('records beforeData and afterData to audit_logs when owner updates DP settings', async () => {
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const clientQuery = vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
      queries.push({ sql, params });
      if (sql.includes('SELECT') && sql.includes('FROM venue_settings')) {
        return { rows: [baseVenueRow] };
      }
      if (sql.includes('UPDATE venue_settings')) {
        return {
          rows: [
            {
              ...baseVenueRow,
              dp_mode: 'FIXED',
              dp_min_amount: 300_000,
              hold_minutes: 20,
            },
          ],
        };
      }
      if (sql.includes('INSERT INTO audit_logs')) {
        return { rows: [{ id: 'audit-dp-1' }] };
      }
      return { rows: [] };
    });

    const fakeClient = { query: clientQuery, release: vi.fn() } as unknown as PoolClient;
    const fakePool = { connect: vi.fn().mockResolvedValue(fakeClient) } as unknown as Pool;

    const result = await updateDpAndBookingSettings(
      ownerActor,
      {
        dpMode: 'FIXED',
        dpMinPercent: 50,
        dpMinAmount: 300_000,
        settlementDeadlineHours: 24,
        holdMinutes: 20,
        minBookingHours: 1,
        maxBookingHours: 6,
        maxAdvanceDays: 30,
      },
      { ipAddress: '127.0.0.1' },
      fakePool,
    );

    expect(result.ok).toBe(true);
    const auditCall = queries.find((q) => q.sql.includes('INSERT INTO audit_logs'));
    expect(auditCall).toBeDefined();
    expect(auditCall?.params?.[2]).toBe('DP_SETTINGS_UPDATED');
    expect(String(auditCall?.params?.[5])).toContain('"dpMode":"PERCENT"');
    expect(String(auditCall?.params?.[6])).toContain('"dpMode":"FIXED"');
    expect(String(auditCall?.params?.[6])).toContain('"dpMinAmount":300000');
  });

  it('closes prior pricing rules at effectiveFrom - 1 day and logs audit entry', async () => {
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const clientQuery = vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
      queries.push({ sql, params });
      if (sql.includes('FROM pricing_rules')) {
        return {
          rows: [
            {
              id: 'rule-old',
              field_id: 1,
              day_type: 'WEEKDAY',
              label: 'Lama',
              is_peak: false,
              start_time: '07:00:00',
              end_time: '16:00:00',
              price_per_hour: 450_000,
              valid_from: '2026-01-01',
              valid_to: null,
              is_active: true,
            },
          ],
        };
      }
      if (sql.includes('INSERT INTO pricing_rules')) {
        return {
          rows: [
            {
              id: 'rule-new',
              field_id: 1,
              day_type: 'WEEKDAY',
              label: 'Tarif Baru',
              is_peak: false,
              start_time: '07:00:00',
              end_time: '16:00:00',
              price_per_hour: 500_000,
              valid_from: '2026-12-15',
              valid_to: null,
              is_active: true,
            },
          ],
        };
      }
      if (sql.includes('INSERT INTO audit_logs')) {
        return { rows: [{ id: 'audit-price-1' }] };
      }
      return { rows: [] };
    });

    const fakeClient = { query: clientQuery, release: vi.fn() } as unknown as PoolClient;
    const fakePool = { connect: vi.fn().mockResolvedValue(fakeClient) } as unknown as Pool;

    const result = await publishPricingSchedule(
      ownerActor,
      {
        dayType: 'WEEKDAY',
        effectiveFrom: '2026-12-15',
        rules: [
          {
            label: 'Tarif Baru',
            isPeak: false,
            startTime: '07:00',
            endTime: '16:00',
            pricePerHour: 500_000,
          },
        ],
      },
      { ipAddress: '127.0.0.1' },
      fakePool,
    );

    expect(result.ok).toBe(true);
    const closeOldQuery = queries.find((q) => q.sql.includes("INTERVAL '1 day'"));
    expect(closeOldQuery).toBeDefined();
    expect(closeOldQuery?.params).toEqual(['2026-12-15', 'WEEKDAY']);

    const auditCall = queries.find((q) => q.sql.includes('INSERT INTO audit_logs'));
    expect(auditCall).toBeDefined();
    expect(auditCall?.params?.[2]).toBe('PRICING_RULES_UPDATED');
    expect(String(auditCall?.params?.[5])).toContain('450000');
    expect(String(auditCall?.params?.[6])).toContain('500000');
  });

  it('publishes identical pricing rules for WEEKDAY, WEEKEND, and HOLIDAY when dayType is ALL', async () => {
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const clientQuery = vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
      queries.push({ sql, params });
      if (sql.includes('FROM pricing_rules')) return { rows: [] };
      if (sql.includes('INSERT INTO pricing_rules')) {
        return {
          rows: [
            {
              id: `rule-${params?.[0]}`,
              field_id: 1,
              day_type: params?.[0],
              label: params?.[1],
              is_peak: params?.[2],
              start_time: params?.[3],
              end_time: params?.[4],
              price_per_hour: params?.[5],
              valid_from: params?.[6],
              valid_to: null,
              is_active: true,
            },
          ],
        };
      }
      if (sql.includes('INSERT INTO audit_logs')) return { rows: [{ id: 'audit-all-1' }] };
      return { rows: [] };
    });

    const fakeClient = { query: clientQuery, release: vi.fn() } as unknown as PoolClient;
    const fakePool = { connect: vi.fn().mockResolvedValue(fakeClient) } as unknown as Pool;

    const result = await publishPricingSchedule(
      ownerActor,
      {
        dayType: 'ALL',
        effectiveFrom: '2026-12-15',
        rules: [
          {
            label: 'Pagi / Siang',
            isPeak: false,
            startTime: '07:00',
            endTime: '16:00',
            pricePerHour: 450_000,
          },
        ],
      },
      { ipAddress: '127.0.0.1' },
      fakePool,
    );

    expect(result.ok).toBe(true);
    const insertCalls = queries.filter((q) => q.sql.includes('INSERT INTO pricing_rules'));
    expect(insertCalls.map((q) => q.params?.[0])).toEqual(['WEEKDAY', 'WEEKEND', 'HOLIDAY']);
  });
});
