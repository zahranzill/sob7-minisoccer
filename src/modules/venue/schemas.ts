import { z } from 'zod';
import { DEFAULT_OWNER_BANK_ACCOUNT } from './types';

const WHOLE_HOUR_TIME_REGEX = /^([01]\d|2[0-3]):00(?::00)?$|^24:00(?::00)?$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const updateVenueSchema = z.object({
  name: z.string().trim().min(2, 'Nama venue minimal 2 karakter').max(120),
  address: z.string().trim().min(5, 'Alamat venue minimal 5 karakter').max(300),
  description: z.string().trim().max(1000).optional().default(''),
  lat: z.number().min(-90, 'Latitude tidak valid').max(90, 'Latitude tidak valid').nullable(),
  lng: z.number().min(-180, 'Longitude tidak valid').max(180, 'Longitude tidak valid').nullable(),
  mapUrl: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || /^https?:\/\//.test(v),
      'URL peta harus diawali http:// atau https://',
    )
    .optional()
    .default(''),
  photos: z.array(z.string().trim().min(1)).max(20),
  facilities: z.array(z.string().trim().min(1)).max(30),
  whatsappNumber: z
    .string()
    .trim()
    .regex(/^(0|62|\+62)8[1-9][0-9]{6,12}$/, 'Nomor WhatsApp admin tidak valid')
    .optional()
    .default('6285284661686'),
  bankName: z
    .string()
    .trim()
    .min(2, 'Nama bank minimal 2 karakter')
    .max(80)
    .optional()
    .default(DEFAULT_OWNER_BANK_ACCOUNT.bankName),
  bankAccountNumber: z
    .string()
    .trim()
    .regex(/^[0-9\s-]{0,40}$/, 'Nomor rekening hanya boleh berisi angka, spasi, atau tanda hubung')
    .optional()
    .default(DEFAULT_OWNER_BANK_ACCOUNT.accountNumber),
  bankAccountHolder: z
    .string()
    .trim()
    .min(2, 'Nama pemilik rekening minimal 2 karakter')
    .max(120)
    .optional()
    .default(DEFAULT_OWNER_BANK_ACCOUNT.accountHolder),
});

export const updateDpSettingsSchema = z
  .object({
    dpMode: z.enum(['PERCENT', 'FIXED']),
    dpMinPercent: z.number().int().min(1, 'DP minimal 1%').max(100, 'DP maksimal 100%'),
    dpMinAmount: z.number().int().min(1000, 'Nominal DP siang/sore minimal Rp1.000'),
    dpNightMinAmount: z.number().int().min(1000, 'Nominal DP malam minimal Rp1.000').optional(),
    settlementDeadlineHours: z.number().int().min(0, 'Batas pelunasan minimal 0 jam'),
    holdMinutes: z.number().int().min(1, 'Lama hold minimal 1 menit').max(1440),
    minBookingHours: z.number().int().min(1, 'Durasi minimal 1 jam').max(12),
    maxBookingHours: z.number().int().min(1).max(24),
    maxAdvanceDays: z.number().int().min(1, 'Minimal 1 hari ke depan').max(365),
  })
  .refine((d) => d.maxBookingHours >= d.minBookingHours, {
    path: ['maxBookingHours'],
    message: 'Durasi maksimum harus >= durasi minimum',
  });

export const operatingHourItemSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    openTime: z.string().regex(WHOLE_HOUR_TIME_REGEX, 'Jam buka harus jam bulat (HH:00)'),
    closeTime: z.string().regex(WHOLE_HOUR_TIME_REGEX, 'Jam tutup harus jam bulat (HH:00)'),
    isOpen: z.boolean(),
  })
  .refine((d) => d.closeTime > d.openTime, {
    path: ['closeTime'],
    message: 'Jam tutup harus lebih besar dari jam buka',
  });

export const updateOperatingHoursSchema = z
  .array(operatingHourItemSchema)
  .length(7, 'Harus mencakup 7 hari operasional (Minggu-Sabtu)');

export const pricingRuleEntrySchema = z
  .object({
    label: z.string().trim().min(1, 'Label tarif wajib diisi').max(80),
    isPeak: z.boolean(),
    startTime: z.string().regex(WHOLE_HOUR_TIME_REGEX, 'Jam mulai harus jam bulat (HH:00)'),
    endTime: z.string().regex(WHOLE_HOUR_TIME_REGEX, 'Jam selesai harus jam bulat (HH:00)'),
    pricePerHour: z.number().int().min(1000, 'Harga per jam minimal Rp1.000'),
  })
  .refine((d) => d.endTime > d.startTime, {
    path: ['endTime'],
    message: 'Jam selesai harus lebih besar dari jam mulai',
  });

export const publishPricingScheduleSchema = z.object({
  dayType: z.enum(['ALL', 'WEEKDAY', 'WEEKEND', 'HOLIDAY']),
  effectiveFrom: z.string().regex(ISO_DATE_REGEX, 'Tanggal berlaku harus format YYYY-MM-DD'),
  rules: z.array(pricingRuleEntrySchema).min(1, 'Minimal 1 segmen tarif harus diisi'),
});

export const upsertHolidaySchema = z.object({
  holidayDate: z.string().regex(ISO_DATE_REGEX, 'Tanggal libur harus format YYYY-MM-DD'),
  name: z.string().trim().min(2, 'Nama hari libur minimal 2 karakter').max(120),
  isActive: z.boolean().default(true),
});
