import type {
  BookingSource,
  BookingStatus,
  PaymentRecordStatus,
  PaymentStatus,
  PaymentType,
  UserStatus,
} from '@/db/types';

export interface StatusBadgeMeta {
  label: string;
  code: string;
  className: string;
}

export function getBookingStatusMeta(status: BookingStatus): StatusBadgeMeta {
  switch (status) {
    case 'PENDING_PAYMENT':
      return {
        label: 'Menunggu Pembayaran',
        code: status,
        className: 'border-amber-200 bg-amber-50 text-amber-800',
      };
    case 'CONFIRMED':
      return {
        label: 'Terkonfirmasi',
        code: status,
        className: 'border-blue-200 bg-blue-50 text-blue-800',
      };
    case 'CHECKED_IN':
      return {
        label: 'Sudah Check-in',
        code: status,
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      };
    case 'COMPLETED':
      return {
        label: 'Selesai',
        code: status,
        className: 'border-slate-200 bg-slate-100 text-slate-700',
      };
    case 'CANCELLED':
      return {
        label: 'Dibatalkan',
        code: status,
        className: 'border-rose-200 bg-rose-50 text-rose-700',
      };
    case 'EXPIRED':
      return {
        label: 'Waktu Bayar Habis',
        code: status,
        className: 'border-slate-200 bg-slate-100 text-slate-500',
      };
    case 'NO_SHOW':
      return {
        label: 'Tidak Hadir',
        code: status,
        className: 'border-orange-200 bg-orange-50 text-orange-800',
      };
  }
}

export function getPaymentStatusMeta(status: PaymentStatus): StatusBadgeMeta {
  switch (status) {
    case 'UNPAID':
      return {
        label: 'Belum Bayar',
        code: status,
        className: 'border-rose-200 bg-rose-50 text-rose-700',
      };
    case 'PARTIAL':
      return {
        label: 'Baru DP',
        code: status,
        className: 'border-sky-200 bg-sky-50 text-sky-800',
      };
    case 'PAID':
      return {
        label: 'Lunas',
        code: status,
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      };
  }
}

export function getPaymentRecordStatusMeta(status: PaymentRecordStatus): StatusBadgeMeta {
  switch (status) {
    case 'PENDING':
      return {
        label: 'Menunggu',
        code: status,
        className: 'border-amber-200 bg-amber-50 text-amber-800',
      };
    case 'PAID':
      return {
        label: 'Berhasil',
        code: status,
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      };
    case 'FAILED':
      return {
        label: 'Gagal',
        code: status,
        className: 'border-rose-200 bg-rose-50 text-rose-700',
      };
    case 'EXPIRED':
      return {
        label: 'Kedaluwarsa',
        code: status,
        className: 'border-slate-200 bg-slate-100 text-slate-500',
      };
    case 'CANCELLED':
      return {
        label: 'Dibatalkan',
        code: status,
        className: 'border-rose-200 bg-rose-50 text-rose-700',
      };
  }
}

export function getBookingSourceLabel(source: BookingSource): string {
  return source === 'offline' ? 'Langsung di Lokasi (Kasir)' : 'Pemesanan Online';
}

export function getPaymentTypeLabel(type: PaymentType): string {
  switch (type) {
    case 'DP':
      return 'Uang Muka / Awal (DP)';
    case 'PELUNASAN':
      return 'Pelunasan Sisa';
  }
}

export function getUserStatusMeta(status: UserStatus): StatusBadgeMeta {
  switch (status) {
    case 'ACTIVE':
      return {
        label: 'Aktif',
        code: status,
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      };
    case 'SUSPENDED':
      return {
        label: 'Ditangguhkan',
        code: status,
        className: 'border-amber-200 bg-amber-50 text-amber-800',
      };
    case 'INACTIVE':
      return {
        label: 'Nonaktif',
        code: status,
        className: 'border-rose-200 bg-rose-50 text-rose-700',
      };
  }
}

export const NO_REFEREE_VALUE = 'Tanpa Wasit';
export const NO_REFEREE_DISPLAY_LABEL = 'Tidak pakai wasit';

/** Cek apakah nilai wasit merepresentasikan pilihan eksplisit tidak memakai wasit. */
export function isNoRefereeValue(raw: unknown): boolean {
  if (raw === null || raw === undefined) return false;
  const clean = String(raw).trim().replace(/\s+/g, ' ').toLowerCase();
  return clean === 'tanpa wasit' || clean === 'tidak pakai wasit';
}

/** Format label ringkas wasit untuk badge booking di halaman Admin/Owner. */
export function formatRefereeDisplayLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (!clean) return null;
  return isNoRefereeValue(clean) ? NO_REFEREE_VALUE : `Wasit: ${clean}`;
}
