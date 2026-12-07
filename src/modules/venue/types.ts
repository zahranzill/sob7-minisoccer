import type { DayType } from '@/db/types';

export const DEFAULT_OWNER_BANK_ACCOUNT = {
  bankName: 'BCA',
  accountNumber: '1484817777',
  accountHolder: 'Indra Achdiat',
} as const;

export interface VenueSettingsRecord {
  id: number;
  name: string;
  address: string;
  description: string | null;
  lat: number | null;
  lng: number | null;
  mapUrl: string | null;
  photos: string[];
  facilities: string[];
  whatsappNumber: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountHolder?: string;
  timezone: string;
  dpMode: 'PERCENT' | 'FIXED';
  dpMinPercent: number;
  dpMinAmount: number;
  dpNightMinAmount?: number;
  settlementDeadlineHours: number;
  holdMinutes: number;
  minBookingHours: number;
  maxBookingHours: number;
  maxAdvanceDays: number;
  policyVersion: string;
  isActive: boolean;
  updatedAt: string;
}

export interface OperatingHourRecord {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  isOpen: boolean;
}

export interface PricingRuleRecord {
  id: string;
  fieldId: number;
  dayType: DayType;
  label: string | null;
  isPeak: boolean;
  startTime: string;
  endTime: string;
  pricePerHour: number;
  validFrom: string;
  validTo: string | null;
  isActive: boolean;
}

export interface HolidayRecord {
  id: string;
  holidayDate: string;
  name: string;
  isActive: boolean;
}

export interface BlackoutRecord {
  id: string;
  fieldId: number;
  startAt: string;
  endAt: string;
  reason: string;
}
