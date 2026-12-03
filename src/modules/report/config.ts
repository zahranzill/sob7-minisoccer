import type { UserRole } from '@/db/types';

export interface ReportRoleScope {
  /** Menampilkan total pendapatan, DP diterima, pelunasan, dan sisa tagihan. */
  canViewFinancialSummary: boolean;
  /** Menampilkan rincian per transaksi pembayaran & metode (online vs tunai). */
  canViewPaymentBreakdown: boolean;
  /** Menampilkan nomor HP penuh pelanggan di rincian & ekspor (false = dimasking). */
  canViewCustomerPhone: boolean;
  /** Mengizinkan unduh ekspor CSV, Excel, & PDF. */
  canExport: boolean;
  /** Batas jumlah hari ke belakang yang dapat ditarik; null = tanpa batas. */
  maxHistoryDays: number | null;
}

/**
 * KONFIGURASI TUNGGAL CAKUPAN DATA LAPORAN PER PERAN
 *
 * Ubah objek ini di satu tempat apabila keputusan bisnis membedakan visibilitas
 * antara peran `admin` dan `owner` (mis. membatasi admin hanya harian / tanpa piutang penuh).
 */
export const REPORT_ROLE_SCOPES: Record<Extract<UserRole, 'admin' | 'owner'>, ReportRoleScope> = {
  admin: {
    canViewFinancialSummary: true,
    canViewPaymentBreakdown: true,
    canViewCustomerPhone: true,
    canExport: true,
    maxHistoryDays: null,
  },
  owner: {
    canViewFinancialSummary: true,
    canViewPaymentBreakdown: true,
    canViewCustomerPhone: true,
    canExport: true,
    maxHistoryDays: null,
  },
};

export function getReportScopeForRole(role: UserRole): ReportRoleScope | null {
  if (role === 'owner') {
    return REPORT_ROLE_SCOPES.owner;
  }
  if (role === 'admin') {
    return REPORT_ROLE_SCOPES.admin;
  }
  return null;
}

export function maskPhoneForReport(phone: string): string {
  if (phone.length <= 7) {
    return '****';
  }
  return `${phone.slice(0, 5)}****${phone.slice(-3)}`;
}

export type ReportBookingFilter =
  'all' | 'checked_in' | 'completed' | 'confirmed' | 'unpaid' | 'pending';

export const REPORT_BOOKING_FILTER_LABELS: Record<ReportBookingFilter, string> = {
  all: 'Semua Status',
  checked_in: 'Sudah Check-in',
  completed: 'Selesai',
  confirmed: 'Terkonfirmasi',
  unpaid: 'Belum Lunas / DP',
  pending: 'Menunggu Bayar',
};

export function parseReportBookingFilter(raw: string | null | undefined): ReportBookingFilter {
  if (
    raw === 'checked_in' ||
    raw === 'completed' ||
    raw === 'confirmed' ||
    raw === 'unpaid' ||
    raw === 'pending'
  ) {
    return raw;
  }
  return 'all';
}

export function filterReportBookings<T extends { status: string; remainingAmount: number }>(
  bookings: T[],
  filter: ReportBookingFilter,
): T[] {
  if (filter === 'checked_in') return bookings.filter((b) => b.status === 'CHECKED_IN');
  if (filter === 'completed') return bookings.filter((b) => b.status === 'COMPLETED');
  if (filter === 'confirmed') return bookings.filter((b) => b.status === 'CONFIRMED');
  if (filter === 'pending') return bookings.filter((b) => b.status === 'PENDING_PAYMENT');
  if (filter === 'unpaid') {
    return bookings.filter(
      (b) => b.remainingAmount > 0 && b.status !== 'CANCELLED' && b.status !== 'EXPIRED',
    );
  }
  return bookings;
}
