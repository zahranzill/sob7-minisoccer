import { describe, it, expect } from 'vitest';
import {
  calculateBookingPrice,
  calculateMinimumDp,
  PricingError,
  type HolidayInput,
  type PricingRuleInput,
} from '@/modules/booking/pricing';

const sampleRules: PricingRuleInput[] = [
  {
    dayType: 'WEEKDAY',
    label: 'Weekday Pagi/Siang',
    isPeak: false,
    startTime: '00:00:00',
    endTime: '16:00:00',
    pricePerHour: 450_000,
    validFrom: '2026-01-01',
    validTo: null,
    isActive: true,
  },
  {
    dayType: 'WEEKDAY',
    label: 'Weekday Jam Ramai',
    isPeak: true,
    startTime: '16:00:00',
    endTime: '24:00:00',
    pricePerHour: 650_000,
    validFrom: '2026-01-01',
    validTo: null,
    isActive: true,
  },
  {
    dayType: 'WEEKEND',
    label: 'Weekend Reguler',
    isPeak: false,
    startTime: '00:00:00',
    endTime: '16:00:00',
    pricePerHour: 600_000,
    validFrom: '2026-01-01',
    validTo: null,
    isActive: true,
  },
  {
    dayType: 'WEEKEND',
    label: 'Weekend Jam Ramai',
    isPeak: true,
    startTime: '16:00:00',
    endTime: '24:00:00',
    pricePerHour: 800_000,
    validFrom: '2026-01-01',
    validTo: null,
    isActive: true,
  },
  {
    dayType: 'HOLIDAY',
    label: 'Libur Reguler',
    isPeak: false,
    startTime: '00:00:00',
    endTime: '16:00:00',
    pricePerHour: 700_000,
    validFrom: '2026-01-01',
    validTo: null,
    isActive: true,
  },
  {
    dayType: 'HOLIDAY',
    label: 'Libur Jam Ramai',
    isPeak: true,
    startTime: '16:00:00',
    endTime: '24:00:00',
    pricePerHour: 900_000,
    validFrom: '2026-01-01',
    validTo: null,
    isActive: true,
  },
];

const sampleHolidays: HolidayInput[] = [
  { holidayDate: '2026-12-25', name: 'Hari Natal', isActive: true },
  { holidayDate: '2026-12-26', name: 'Libur Nonaktif', isActive: false },
];

describe('calculateBookingPrice', () => {
  it('calculates weekday vs weekend pricing accurately', () => {
    // Selasa 2026-12-01 (Weekday) 10:00-12:00 WIB
    const weekday = calculateBookingPrice({
      startAt: new Date('2026-12-01T10:00:00+07:00'),
      endAt: new Date('2026-12-01T12:00:00+07:00'),
      rules: sampleRules,
      holidays: sampleHolidays,
    });
    expect(weekday.hours).toBe(2);
    expect(weekday.totalAmount).toBe(900_000);
    expect(weekday.breakdown.every((b) => b.dayType === 'WEEKDAY')).toBe(true);

    // Minggu 2026-12-06 (Weekend) 10:00-12:00 WIB
    const weekend = calculateBookingPrice({
      startAt: new Date('2026-12-06T10:00:00+07:00'),
      endAt: new Date('2026-12-06T12:00:00+07:00'),
      rules: sampleRules,
      holidays: sampleHolidays,
    });
    expect(weekend.hours).toBe(2);
    expect(weekend.totalAmount).toBe(1_200_000);
    expect(weekend.breakdown.every((b) => b.dayType === 'WEEKEND')).toBe(true);
  });

  it('splits multi-hour slots crossing peak boundary (15:00-18:00)', () => {
    const res = calculateBookingPrice({
      startAt: new Date('2026-12-02T15:00:00+07:00'),
      endAt: new Date('2026-12-02T18:00:00+07:00'),
      rules: sampleRules,
      holidays: sampleHolidays,
    });

    expect(res.hours).toBe(3);
    expect(res.breakdown.map((b) => b.pricePerHour)).toEqual([450_000, 650_000, 650_000]);
    expect(res.totalAmount).toBe(1_750_000);
  });

  it('handles multi-hour slots crossing midnight from weekday to weekend', () => {
    // Jumat 2026-12-04 22:00 WIB s/d Sabtu 2026-12-05 02:00 WIB
    const res = calculateBookingPrice({
      startAt: new Date('2026-12-04T22:00:00+07:00'),
      endAt: new Date('2026-12-05T02:00:00+07:00'),
      rules: sampleRules,
      holidays: sampleHolidays,
    });

    expect(res.hours).toBe(4);
    expect(
      res.breakdown.map((b) => ({ date: b.localDate, dayType: b.dayType, p: b.pricePerHour })),
    ).toEqual([
      { date: '2026-12-04', dayType: 'WEEKDAY', p: 650_000 },
      { date: '2026-12-04', dayType: 'WEEKDAY', p: 650_000 },
      { date: '2026-12-05', dayType: 'WEEKEND', p: 600_000 },
      { date: '2026-12-05', dayType: 'WEEKEND', p: 600_000 },
    ]);
    expect(res.totalAmount).toBe(2_500_000);
  });

  it('uses HOLIDAY tariff on active holidays and ignores inactive holidays', () => {
    // Jumat 2026-12-25 (Natal, active holiday) 15:00-17:00 WIB
    const holidayRes = calculateBookingPrice({
      startAt: new Date('2026-12-25T15:00:00+07:00'),
      endAt: new Date('2026-12-25T17:00:00+07:00'),
      rules: sampleRules,
      holidays: sampleHolidays,
    });
    expect(holidayRes.breakdown.map((b) => b.dayType)).toEqual(['HOLIDAY', 'HOLIDAY']);
    expect(holidayRes.totalAmount).toBe(700_000 + 900_000);

    // Sabtu 2026-12-26 (inactive holiday -> falls back to WEEKEND)
    const normalWeekend = calculateBookingPrice({
      startAt: new Date('2026-12-26T10:00:00+07:00'),
      endAt: new Date('2026-12-26T11:00:00+07:00'),
      rules: sampleRules,
      holidays: sampleHolidays,
    });
    expect(normalWeekend.totalAmount).toBe(600_000);
  });

  it('respects effectiveFrom / validTo date versioning without altering earlier dates', () => {
    const versionedRules: PricingRuleInput[] = [
      {
        dayType: 'WEEKDAY',
        startTime: '07:00:00',
        endTime: '16:00:00',
        pricePerHour: 450_000,
        validFrom: '2026-01-01',
        validTo: '2026-12-09',
        isActive: true,
      },
      {
        dayType: 'WEEKDAY',
        startTime: '07:00:00',
        endTime: '16:00:00',
        pricePerHour: 525_000,
        validFrom: '2026-12-10',
        validTo: null,
        isActive: true,
      },
    ];

    const before = calculateBookingPrice({
      startAt: new Date('2026-12-09T10:00:00+07:00'),
      endAt: new Date('2026-12-09T12:00:00+07:00'),
      rules: versionedRules,
      holidays: [],
    });
    expect(before.totalAmount).toBe(900_000);

    const after = calculateBookingPrice({
      startAt: new Date('2026-12-10T10:00:00+07:00'),
      endAt: new Date('2026-12-10T12:00:00+07:00'),
      rules: versionedRules,
      holidays: [],
    });
    expect(after.totalAmount).toBe(1_050_000);
  });

  it('quotes 22:00-24:00 (2h ending midnight) using late rule fallback when rule ends at 23:00', () => {
    const legacyRules: PricingRuleInput[] = [
      {
        dayType: 'WEEKDAY',
        startTime: '07:00:00',
        endTime: '16:00:00',
        pricePerHour: 450_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        dayType: 'WEEKDAY',
        startTime: '16:00:00',
        endTime: '23:00:00',
        pricePerHour: 650_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
    ];

    const lateQuote = calculateBookingPrice({
      startAt: new Date('2026-12-02T22:00:00+07:00'),
      endAt: new Date('2026-12-03T00:00:00+07:00'),
      rules: legacyRules,
      holidays: [],
    });
    expect(lateQuote.hours).toBe(2);
    expect(lateQuote.totalAmount).toBe(1_300_000);
  });

  it('menghitung tarif resmi Weekday (325/425/525) & Weekend (350/450/550) termasuk 3 jam, lintas sesi & s.d. 24:00', () => {
    const officialRules: PricingRuleInput[] = [
      {
        dayType: 'WEEKDAY',
        label: 'Pagi',
        isPeak: false,
        startTime: '07:00:00',
        endTime: '14:00:00',
        pricePerHour: 325_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        dayType: 'WEEKDAY',
        label: 'Sore',
        isPeak: false,
        startTime: '14:00:00',
        endTime: '17:00:00',
        pricePerHour: 425_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        dayType: 'WEEKDAY',
        label: 'Malam',
        isPeak: true,
        startTime: '17:00:00',
        endTime: '23:00:00',
        pricePerHour: 525_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        dayType: 'WEEKEND',
        label: 'Pagi',
        isPeak: false,
        startTime: '07:00:00',
        endTime: '14:00:00',
        pricePerHour: 350_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        dayType: 'WEEKEND',
        label: 'Sore',
        isPeak: false,
        startTime: '14:00:00',
        endTime: '17:00:00',
        pricePerHour: 450_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        dayType: 'WEEKEND',
        label: 'Malam',
        isPeak: true,
        startTime: '17:00:00',
        endTime: '23:00:00',
        pricePerHour: 550_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
    ];

    // Weekday (Kamis 2026-12-03) 13:00 - 15:00 WIB -> Rp325.000 + Rp425.000 = Rp750.000
    const crossMorningAfternoon = calculateBookingPrice({
      startAt: new Date('2026-12-03T13:00:00+07:00'),
      endAt: new Date('2026-12-03T15:00:00+07:00'),
      rules: officialRules,
      holidays: [],
    });
    expect(crossMorningAfternoon.totalAmount).toBe(750_000);
    expect(crossMorningAfternoon.breakdown.map((b) => b.label)).toEqual(['Pagi', 'Sore']);

    // Weekday 3 jam (16:00 - 19:00 WIB) -> Rp425.000 + Rp525.000 + Rp525.000 = Rp1.475.000
    const crossAfternoonNight = calculateBookingPrice({
      startAt: new Date('2026-12-03T16:00:00+07:00'),
      endAt: new Date('2026-12-03T19:00:00+07:00'),
      rules: officialRules,
      holidays: [],
    });
    expect(crossAfternoonNight.hours).toBe(3);
    expect(crossAfternoonNight.totalAmount).toBe(1_475_000);
    expect(crossAfternoonNight.breakdown.map((b) => b.isPeak)).toEqual([false, true, true]);

    // Weekend (Sabtu 2026-12-05) 3 jam Pagi-Sore (12:00 - 15:00) -> 350rb + 350rb + 450rb = Rp1.150.000
    const weekendThreeHours = calculateBookingPrice({
      startAt: new Date('2026-12-05T12:00:00+07:00'),
      endAt: new Date('2026-12-05T15:00:00+07:00'),
      rules: officialRules,
      holidays: [],
    });
    expect(weekendThreeHours.totalAmount).toBe(1_150_000);

    // Weekend 22:00 - 24:00 WIB -> Rp550.000 x 2 = Rp1.100.000
    const lateCloseWeekend = calculateBookingPrice({
      startAt: new Date('2026-12-05T22:00:00+07:00'),
      endAt: new Date('2026-12-06T00:00:00+07:00'),
      rules: officialRules,
      holidays: [],
    });
    expect(lateCloseWeekend.totalAmount).toBe(1_100_000);
    expect(lateCloseWeekend.breakdown.map((b) => b.pricePerHour)).toEqual([550_000, 550_000]);

    // Close order 22:00 selama 3 jam hingga 01:00 WIB (Weekday Rabu malam -> Kamis dini hari)
    const lateClose3hWeekday = calculateBookingPrice({
      startAt: new Date('2026-12-02T22:00:00+07:00'),
      endAt: new Date('2026-12-03T01:00:00+07:00'),
      rules: officialRules,
      holidays: [],
    });
    expect(lateClose3hWeekday.hours).toBe(3);
    expect(lateClose3hWeekday.totalAmount).toBe(1_575_000);
    expect(lateClose3hWeekday.breakdown.map((b) => b.pricePerHour)).toEqual([
      525_000, 525_000, 525_000,
    ]);
  });

  it('rejects non-whole-hour boundaries', () => {
    expect(() =>
      calculateBookingPrice({
        startAt: new Date('2026-12-01T10:30:00+07:00'),
        endAt: new Date('2026-12-01T11:30:00+07:00'),
        rules: sampleRules,
        holidays: [],
      }),
    ).toThrow(PricingError);
  });
});

describe('calculateMinimumDp', () => {
  it('calculates PERCENT DP and rounds UP to nearest rupiah', () => {
    expect(
      calculateMinimumDp(650_000, { mode: 'PERCENT', minPercent: 30, minAmount: 100_000 }),
    ).toBe(195_000);

    expect(
      calculateMinimumDp(900_000, { mode: 'PERCENT', minPercent: 50, minAmount: 100_000 }),
    ).toBe(450_000);

    // 450_001 * 33% = 148_500.33 -> dibulatkan ke atas menjadi 148_501
    expect(
      calculateMinimumDp(450_001, { mode: 'PERCENT', minPercent: 33, minAmount: 100_000 }),
    ).toBe(148_501);
  });

  it('calculates FIXED nominal DP and caps at totalAmount when total is smaller', () => {
    expect(calculateMinimumDp(900_000, { mode: 'FIXED', minPercent: 50, minAmount: 250_000 })).toBe(
      250_000,
    );

    expect(calculateMinimumDp(150_000, { mode: 'FIXED', minPercent: 50, minAmount: 250_000 })).toBe(
      150_000,
    );

    expect(
      calculateMinimumDp(500_000, { mode: 'FIXED', minPercent: 50, minAmount: 199_999.2 }),
    ).toBe(200_000);
  });

  it('menghitung DP per jam: Rp100.000/jam (07:00-17:00) dan Rp150.000/jam (17:00-22:00+) otomatis dikalikan durasi', () => {
    const tieredPolicy = {
      mode: 'FIXED' as const,
      minPercent: 30,
      minAmount: 100_000,
      nightMinAmount: 150_000,
    };

    // 08:00 - 09:00 WIB (1 jam pagi = Rp325.000) -> DP Rp100.000
    expect(
      calculateMinimumDp(325_000, tieredPolicy, {
        startAt: new Date('2026-12-03T08:00:00+07:00'),
        endAt: new Date('2026-12-03T09:00:00+07:00'),
      }),
    ).toBe(100_000);

    // 08:00 - 11:00 WIB (3 jam pagi Weekday = Rp975.000) -> DP 3 x Rp100.000 = Rp300.000
    expect(
      calculateMinimumDp(975_000, tieredPolicy, {
        startAt: new Date('2026-12-03T08:00:00+07:00'),
        endAt: new Date('2026-12-03T11:00:00+07:00'),
      }),
    ).toBe(300_000);

    // 14:00 - 17:00 WIB (3 jam sore Weekend = Rp1.350.000, selesai pas 17:00) -> DP 3 x Rp100.000 = Rp300.000
    expect(
      calculateMinimumDp(1_350_000, tieredPolicy, {
        selectedHours: [14, 15, 16],
      }),
    ).toBe(300_000);

    // 16:00 - 18:00 WIB (2 jam lintas 17:00) -> DP Rp100.000 + Rp150.000 = Rp250.000
    expect(
      calculateMinimumDp(950_000, tieredPolicy, {
        startHour: 16,
        hours: 2,
      }),
    ).toBe(250_000);

    // 15:00 - 18:00 WIB (3 jam lintas 17:00) -> DP Rp100.000 + Rp100.000 + Rp150.000 = Rp350.000
    expect(
      calculateMinimumDp(1_375_000, tieredPolicy, {
        selectedHours: [15, 16, 17],
      }),
    ).toBe(350_000);

    // 17:00 - 20:00 WIB (3 jam malam = Rp1.575.000) -> DP 3 x Rp150.000 = Rp450.000
    expect(
      calculateMinimumDp(1_575_000, tieredPolicy, {
        startAt: new Date('2026-12-03T17:00:00+07:00'),
        endAt: new Date('2026-12-03T20:00:00+07:00'),
      }),
    ).toBe(450_000);

    // 22:00 - 24:00 WIB (2 jam close order) -> DP 2 x Rp150.000 = Rp300.000
    expect(
      calculateMinimumDp(1_100_000, tieredPolicy, {
        selectedHours: [22, 23],
      }),
    ).toBe(300_000);

    // 22:00 - 01:00 WIB (3 jam lintas tengah malam) -> DP 3 x Rp150.000 = Rp450.000
    expect(
      calculateMinimumDp(1_575_000, tieredPolicy, {
        startAt: new Date('2026-12-03T22:00:00+07:00'),
        endAt: new Date('2026-12-04T01:00:00+07:00'),
      }),
    ).toBe(450_000);
  });
});
