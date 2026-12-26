import { describe, it, expect, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import {
  buildDayScheduleSlots,
  findNearestAvailableSlots,
  parseTstzrangeBounds,
} from '@/modules/booking/schedule';
import { createCustomerBooking } from '@/modules/booking/service';
import type { AuthUser } from '@/modules/auth/session';
import type { HolidayInput, PricingRuleInput } from '@/modules/booking/pricing';
import type { OperatingHourInput } from '@/modules/booking/rules';

const rules: PricingRuleInput[] = [
  {
    dayType: 'WEEKDAY',
    label: 'Reguler',
    isPeak: false,
    startTime: '07:00:00',
    endTime: '16:00:00',
    pricePerHour: 450_000,
    validFrom: '2026-01-01',
    validTo: null,
    isActive: true,
  },
  {
    dayType: 'WEEKDAY',
    label: 'Jam Ramai',
    isPeak: true,
    startTime: '16:00:00',
    endTime: '23:00:00',
    pricePerHour: 650_000,
    validFrom: '2026-01-01',
    validTo: null,
    isActive: true,
  },
];

const opHours: OperatingHourInput[] = Array.from({ length: 7 }, (_, i) => ({
  dayOfWeek: i,
  openTime: '07:00:00',
  closeTime: '23:00:00',
  isOpen: true,
}));

const holidays: HolidayInput[] = [];

describe('WhatsApp helper and schedule slot builder', () => {
  it('builds clean wa.me URLs', () => {
    expect(buildWhatsAppUrl('0812-3456-7890', 'Halo Admin')).toBe(
      'https://wa.me/6281234567890?text=Halo%20Admin',
    );
    expect(buildWhatsAppUrl('085284661686', 'Halo Admin')).toBe(
      'https://wa.me/6285284661686?text=Halo%20Admin',
    );
  });

  it('parses tstzrange bounds properly', () => {
    const parsed = parseTstzrangeBounds('["2026-12-01 10:00:00+07","2026-12-01 12:00:00+07")');
    expect(parsed).not.toBeNull();
    expect(parsed?.startAt.toISOString()).toBe('2026-12-01T03:00:00.000Z');
    expect(parsed?.endAt.toISOString()).toBe('2026-12-01T05:00:00.000Z');
  });

  it('marks past, blacked-out, HOLD, BOOKED, and AVAILABLE slots accurately without PII', () => {
    const now = new Date('2026-12-01T08:30:00+07:00');
    const result = buildDayScheduleSlots({
      date: '2026-12-01',
      now,
      settings: { minBookingHours: 1, maxBookingHours: 4, maxAdvanceDays: 30 },
      operatingHours: opHours,
      pricingRules: rules,
      holidays,
      blackouts: [
        {
          startAt: new Date('2026-12-01T14:00:00+07:00'),
          endAt: new Date('2026-12-01T15:00:00+07:00'),
          reason: 'Maintenance',
        },
      ],
      occupancies: [
        {
          startAt: new Date('2026-12-01T10:00:00+07:00'),
          endAt: new Date('2026-12-01T11:00:00+07:00'),
          status: 'HOLD',
        },
        {
          startAt: new Date('2026-12-01T11:00:00+07:00'),
          endAt: new Date('2026-12-01T12:00:00+07:00'),
          status: 'BOOKED',
        },
      ],
    });

    expect(result.isOpen).toBe(true);
    const byHour = new Map(result.slots.map((s) => [s.hour, s]));
    expect(byHour.get(7)?.status).toBe('UNAVAILABLE');
    expect(byHour.get(8)?.status).toBe('UNAVAILABLE');
    expect(byHour.get(9)?.status).toBe('AVAILABLE');
    expect(byHour.get(10)?.status).toBe('HOLD');
    expect(byHour.get(11)?.status).toBe('BOOKED');
    expect(byHour.get(14)?.status).toBe('UNAVAILABLE');
    expect(byHour.get(14)?.blackoutReason).toBe('Maintenance');
    expect(byHour.get(14)?.reason).toContain('Maintenance');
    expect(byHour.get(16)?.pricePerHour).toBe(650_000);
    expect(byHour.get(16)?.isPeak).toBe(true);
  });

  it('finds nearest available multi-hour suggestions excluding taken hour', () => {
    const now = new Date('2026-12-01T08:00:00+07:00');
    const suggestions = findNearestAvailableSlots({
      date: '2026-12-01',
      desiredHours: 2,
      now,
      settings: { minBookingHours: 1, maxBookingHours: 4, maxAdvanceDays: 30 },
      operatingHours: opHours,
      pricingRules: rules,
      holidays,
      blackouts: [],
      occupancies: [
        {
          startAt: new Date('2026-12-01T10:00:00+07:00'),
          endAt: new Date('2026-12-01T12:00:00+07:00'),
          status: 'BOOKED',
        },
      ],
      excludeStartHour: 10,
    });

    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions[0]?.startHour).toBe(8);
    expect(suggestions[0]?.hours).toBe(2);
  });

  it('exposes lateNightExtension for 22:00-24:00 (2h) without exceeding 07:00-22:00 slot list', () => {
    const now = new Date('2026-12-01T08:00:00+07:00');
    const availableRes = buildDayScheduleSlots({
      date: '2026-12-02',
      now,
      settings: { minBookingHours: 1, maxBookingHours: 2, maxAdvanceDays: 30 },
      operatingHours: opHours,
      pricingRules: rules,
      holidays,
      blackouts: [],
      occupancies: [],
    });

    expect(availableRes.slots.map((s) => s.hour)).not.toContain(23);
    expect(availableRes.slots.find((s) => s.hour === 22)?.status).toBe('AVAILABLE');
    expect(availableRes.lateNightExtension).toEqual({
      available: true,
      pricePerHour: 650_000,
    });

    const occupiedRes = buildDayScheduleSlots({
      date: '2026-12-02',
      now,
      settings: { minBookingHours: 1, maxBookingHours: 2, maxAdvanceDays: 30 },
      operatingHours: opHours,
      pricingRules: rules,
      holidays,
      blackouts: [],
      occupancies: [
        {
          startAt: new Date('2026-12-02T23:00:00+07:00'),
          endAt: new Date('2026-12-03T00:00:00+07:00'),
          status: 'BOOKED',
        },
      ],
    });
    expect(occupiedRes.lateNightExtension?.available).toBe(false);
  });

  it('exposes 3-hour 22:00-01:00 availability and detects 00:00-01:00 next-day occupancy', () => {
    const now = new Date('2026-12-01T08:00:00+07:00');
    const available3h = buildDayScheduleSlots({
      date: '2026-12-02',
      now,
      settings: { minBookingHours: 1, maxBookingHours: 3, maxAdvanceDays: 30 },
      operatingHours: opHours,
      pricingRules: rules,
      holidays,
      blackouts: [],
      occupancies: [],
    });

    expect(available3h.lateNightExtension).toEqual({
      available: true,
      pricePerHour: 650_000,
      thirdHourAvailable: true,
      thirdHourPricePerHour: 650_000,
    });

    const occupiedAfterMidnight = buildDayScheduleSlots({
      date: '2026-12-02',
      now,
      settings: { minBookingHours: 1, maxBookingHours: 3, maxAdvanceDays: 30 },
      operatingHours: opHours,
      pricingRules: rules,
      holidays,
      blackouts: [],
      occupancies: [
        {
          startAt: new Date('2026-12-03T00:00:00+07:00'),
          endAt: new Date('2026-12-03T01:00:00+07:00'),
          status: 'BOOKED',
        },
      ],
    });
    expect(occupiedAfterMidnight.lateNightExtension?.available).toBe(true);
    expect(occupiedAfterMidnight.lateNightExtension?.thirdHourAvailable).toBe(false);
  });

  it('includes 23:00 - 00:00 as standard close-order slot when closeTime is 24:00:00', () => {
    const now = new Date('2026-12-01T08:00:00+07:00');
    const opHours24: OperatingHourInput[] = Array.from({ length: 7 }, (_, i) => ({
      dayOfWeek: i,
      openTime: '07:00:00',
      closeTime: '24:00:00',
      isOpen: true,
    }));
    const rules24: PricingRuleInput[] = [
      rules[0]!,
      { ...rules[1]!, endTime: '24:00:00' },
    ];

    const res = buildDayScheduleSlots({
      date: '2026-12-02',
      now,
      settings: { minBookingHours: 1, maxBookingHours: 3, maxAdvanceDays: 30 },
      operatingHours: opHours24,
      pricingRules: rules24,
      holidays,
      blackouts: [],
      occupancies: [],
    });

    const lastSlot = res.slots[res.slots.length - 1];
    expect(lastSlot?.hour).toBe(23);
    expect(lastSlot?.label).toBe('23:00 - 00:00');
    expect(lastSlot?.status).toBe('AVAILABLE');
    expect(lastSlot?.pricePerHour).toBe(650_000);
    expect(res.lateNightExtension).toBeUndefined();
  });
});

describe('createCustomerBooking service', () => {
  const actor: AuthUser = {
    id: 'cust-1',
    phone: '+6281200000001',
    name: 'Pelanggan Satu',
    address: 'Jakarta',
    role: 'customer',
    mustChangePassword: false,
    status: 'ACTIVE',
  };

  function createQuotePool(options: { insertThrows23P01?: boolean } = {}) {
    const queries: string[] = [];
    const baseVenueRow = {
      id: 1,
      name: 'SOB.7 Mini Soccer',
      address: 'Jakarta',
      description: 'Lapangan',
      lat: -6.2,
      lng: 106.8,
      map_url: 'https://maps.google.com',
      photos: [],
      facilities: [],
      whatsapp_number: '6281100000002',
      timezone: 'Asia/Jakarta',
      dp_mode: 'PERCENT',
      dp_min_percent: 50,
      dp_min_amount: 100_000,
      settlement_deadline_hours: 24,
      hold_minutes: 15,
      min_booking_hours: 1,
      max_booking_hours: 6,
      max_advance_days: 30,
      policy_version: 'v1',
      is_active: true,
      updated_at: new Date('2026-11-01T00:00:00Z'),
    };

    const handler = async (sql: string) => {
      queries.push(sql);
      if (sql.includes('FROM venue_settings')) return { rows: [baseVenueRow] };
      if (sql.includes('FROM operating_hours')) {
        return {
          rows: opHours.map((o) => ({
            day_of_week: o.dayOfWeek,
            open_time: o.openTime,
            close_time: o.closeTime,
            is_open: o.isOpen,
          })),
        };
      }
      if (sql.includes('FROM pricing_rules')) {
        return {
          rows: rules.map((r, i) => ({
            id: `r-${i}`,
            field_id: 1,
            day_type: r.dayType,
            label: r.label,
            is_peak: r.isPeak,
            start_time: r.startTime,
            end_time: r.endTime,
            price_per_hour: r.pricePerHour,
            valid_from: r.validFrom,
            valid_to: r.validTo,
            is_active: r.isActive,
          })),
        };
      }
      if (sql.includes('FROM holidays')) return { rows: [] };
      if (sql.includes('FROM blackouts')) return { rows: [] };
      if (sql.includes('get_public_slot_occupancies')) {
        return {
          rows: [
            {
              time_range: '["2026-12-02 10:00:00+07","2026-12-02 12:00:00+07")',
              occupancy_status: 'HOLD',
            },
          ],
        };
      }
      if (sql.includes('INSERT INTO bookings')) {
        if (options.insertThrows23P01) {
          const err = new Error('exclusion violation') as Error & { code?: string };
          err.code = '23P01';
          throw err;
        }
        return {
          rows: [
            {
              id: 'booking-1',
              code: 'ABCDEF2',
              status: 'PENDING_PAYMENT',
              total_amount: 1_100_000,
              planned_pay_amount: 550_000,
              expires_at: new Date('2026-12-01T08:15:00+07:00'),
              policy_version: 'v1',
            },
          ],
        };
      }
      if (sql.includes('INSERT INTO audit_logs')) return { rows: [{ id: 'audit-1' }] };
      return { rows: [] };
    };

    const fakeClient = { query: vi.fn(handler), release: vi.fn() } as unknown as PoolClient;
    const fakePool = {
      query: vi.fn(handler),
      connect: vi.fn().mockResolvedValue(fakeClient),
    } as unknown as Pool;

    return { fakePool, queries };
  }

  it('cleans expired holds in-transaction and creates PENDING_PAYMENT booking with policy metadata', async () => {
    const { fakePool, queries } = createQuotePool();

    const result = await createCustomerBooking(
      actor,
      {
        date: '2026-12-02',
        startHour: 15,
        hours: 2,
        paymentChoice: 'DP',
        dpAmount: 550_000,
        acceptNoRefundPolicy: true,
      },
      { ipAddress: '127.0.0.1' },
      { pool: fakePool, now: new Date('2026-12-01T08:00:00+07:00') },
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.booking.status).toBe('PENDING_PAYMENT');
      expect(result.booking.totalAmount).toBe(1_100_000);
      expect(result.booking.minDpAmount).toBe(550_000);
      expect(result.booking.policyVersion).toBe('v1');
    }
    expect(queries.some((q) => q.includes('expire_stale_booking_holds'))).toBe(true);
  });

  it('handles 23P01 exclusion violation with friendly error and nearest slot suggestions', async () => {
    const { fakePool } = createQuotePool({ insertThrows23P01: true });

    const result = await createCustomerBooking(
      actor,
      {
        date: '2026-12-02',
        startHour: 10,
        hours: 2,
        paymentChoice: 'FULL',
        acceptNoRefundPolicy: true,
      },
      { ipAddress: '127.0.0.1' },
      { pool: fakePool, now: new Date('2026-12-01T08:00:00+07:00') },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
      expect(result.code).toBe('SLOT_TAKEN');
      expect(result.suggestions?.length).toBeGreaterThan(0);
    }
  });
});
