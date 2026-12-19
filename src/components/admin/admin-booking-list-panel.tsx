'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  Phone,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Ticket,
  Wallet,
} from 'lucide-react';
import type { BookingStatus, PaymentStatus } from '@/db/types';
import { formatIdr, formatJakartaDate, formatJakartaTimeRange } from '@/lib/format';
import {
  formatRefereeDisplayLabel,
  getBookingSourceLabel,
  getBookingStatusMeta,
  isNoRefereeValue,
} from '@/lib/labels';
import { cn } from '@/lib/utils';
import type { AdminBookingItem } from '@/modules/admin/booking-service';
import { QuickThermalReceiptButton } from '@/components/admin/quick-thermal-receipt-button';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BookingStatusBadge, PaymentStatusBadge } from '@/components/ui/status-badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export type BookingPaymentTab = 'ALL' | PaymentStatus;

const BOOKING_STATUS_OPTIONS: BookingStatus[] = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'CHECKED_IN',
  'COMPLETED',
  'NO_SHOW',
];

const PAYMENT_TAB_META: Array<{
  id: BookingPaymentTab;
  label: string;
  emptyLabel: string;
  activeClass: string;
  badgeActiveClass: string;
  badgeIdleClass: string;
}> = [
  {
    id: 'ALL',
    label: 'Semua Status Pembayaran',
    emptyLabel: 'semua status pembayaran',
    activeClass: 'border-blue-600 bg-blue-600 text-white shadow-sm shadow-blue-600/20',
    badgeActiveClass: 'bg-white/20 text-white',
    badgeIdleClass: 'bg-slate-100 text-slate-700',
  },
  {
    id: 'UNPAID',
    label: 'Belum Bayar',
    emptyLabel: 'status Belum Bayar',
    activeClass: 'border-rose-600 bg-rose-600 text-white shadow-sm shadow-rose-600/20',
    badgeActiveClass: 'bg-white/20 text-white',
    badgeIdleClass: 'bg-rose-50 text-rose-700',
  },
  {
    id: 'PARTIAL',
    label: 'Baru DP',
    emptyLabel: 'status Baru DP',
    activeClass: 'border-amber-500 bg-amber-500 text-white shadow-sm shadow-amber-500/20',
    badgeActiveClass: 'bg-white/25 text-white',
    badgeIdleClass: 'bg-amber-50 text-amber-800',
  },
  {
    id: 'PAID',
    label: 'Lunas',
    emptyLabel: 'status Lunas',
    activeClass: 'border-emerald-600 bg-emerald-600 text-white shadow-sm shadow-emerald-600/20',
    badgeActiveClass: 'bg-white/20 text-white',
    badgeIdleClass: 'bg-emerald-50 text-emerald-700',
  },
];

function getRowAccentClass(booking: AdminBookingItem): string {
  if (booking.needsAdminReview) {
    return 'border-l-4 border-l-amber-500 bg-amber-50/35 hover:bg-amber-50/70';
  }
  if (booking.paymentStatus === 'PAID') {
    return 'border-l-4 border-l-emerald-500 hover:bg-emerald-50/30';
  }
  if (booking.paymentStatus === 'PARTIAL') {
    return 'border-l-4 border-l-sky-500 hover:bg-sky-50/35';
  }
  return 'border-l-4 border-l-rose-400 hover:bg-rose-50/30';
}

export function AdminBookingListPanel({
  bookings,
  initialQuery = '',
  initialDate = '',
  initialStatus = '',
  initialPaymentTab = 'ALL',
}: {
  bookings: AdminBookingItem[];
  initialQuery?: string;
  initialDate?: string;
  initialStatus?: BookingStatus | '';
  initialPaymentTab?: BookingPaymentTab;
}) {
  const [activeTab, setActiveTab] = useState<BookingPaymentTab>(initialPaymentTab);

  const tabCounts = useMemo(() => {
    let unpaid = 0;
    let partial = 0;
    let paid = 0;
    let needsReview = 0;
    let totalRemaining = 0;

    for (const b of bookings) {
      if (b.paymentStatus === 'UNPAID') unpaid += 1;
      else if (b.paymentStatus === 'PARTIAL') partial += 1;
      else if (b.paymentStatus === 'PAID') paid += 1;

      if (b.needsAdminReview) needsReview += 1;
      if (b.remainingAmount > 0) totalRemaining += b.remainingAmount;
    }

    return {
      ALL: bookings.length,
      UNPAID: unpaid,
      PARTIAL: partial,
      PAID: paid,
      needsReview,
      totalRemaining,
    };
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    if (activeTab === 'ALL') return bookings;
    return bookings.filter((b) => b.paymentStatus === activeTab);
  }, [bookings, activeTab]);

  const activeTabMeta =
    PAYMENT_TAB_META.find((tab) => tab.id === activeTab) ?? PAYMENT_TAB_META[0]!;
  const hasSearchFilters = Boolean(initialQuery || initialDate || initialStatus);

  return (
    <div className="space-y-5">
      {/* Ringkasan Cepat Status Daftar Booking */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-blue-100 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">Total Pesanan Aktif</p>
            <span className="flex size-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Ticket className="size-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-2xl font-black text-slate-900">
            {tabCounts.ALL}{' '}
            <span className="text-sm font-semibold text-slate-500">booking</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {hasSearchFilters ? 'Sesuai pencarian & filter aktif' : 'Booking aktif terbaru'}
          </p>
        </div>

        <div
          className={cn(
            'rounded-2xl border p-4 shadow-xs',
            tabCounts.needsReview > 0
              ? 'border-amber-300 bg-amber-50/70'
              : 'border-slate-200 bg-white',
          )}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600">Perlu Konfirmasi Bukti</p>
            <span
              className={cn(
                'flex size-8 items-center justify-center rounded-xl',
                tabCounts.needsReview > 0
                  ? 'bg-amber-200/80 text-amber-900'
                  : 'bg-slate-100 text-slate-500',
              )}
            >
              <AlertCircle className="size-4" />
            </span>
          </div>
          <p
            className={cn(
              'mt-2 font-display text-2xl font-black',
              tabCounts.needsReview > 0 ? 'text-amber-900' : 'text-slate-900',
            )}
          >
            {tabCounts.needsReview}{' '}
            <span className="text-sm font-semibold text-slate-500">pesanan</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            {tabCounts.needsReview > 0
              ? 'Segera buka rincian untuk cek bukti bayar'
              : 'Semua bukti bayar sudah diverifikasi'}
          </p>
        </div>

        <div className="rounded-2xl border border-sky-200/80 bg-sky-50/40 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600">Baru DP / Sisa Tagihan</p>
            <span className="flex size-8 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
              <Wallet className="size-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-2xl font-black text-sky-900">
            {tabCounts.PARTIAL}{' '}
            <span className="text-sm font-semibold text-slate-500">baru DP</span>
          </p>
          <p className="mt-0.5 text-xs font-semibold text-amber-800">
            Total sisa: {formatIdr(tabCounts.totalRemaining)}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600">Pembayaran Lunas</p>
            <span className="flex size-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="size-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-2xl font-black text-emerald-800">
            {tabCounts.PAID}{' '}
            <span className="text-sm font-semibold text-slate-500">lunas</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            Belum bayar: <strong className="text-rose-700">{tabCounts.UNPAID}</strong> pesanan
          </p>
        </div>
      </div>

      {/* Form Pencarian & Filter Pesanan (Tanpa Dropdown Status Pembayaran) */}
      <form
        method="GET"
        action="/admin/booking"
        className="rounded-2xl border border-blue-100 bg-white p-4 shadow-sm sm:p-5"
      >
        <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          <SlidersHorizontal className="size-3.5 text-blue-600" />
          <span>Pencarian &amp; Filter Pesanan</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <label
              htmlFor="bookingSearchInput"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Cari Pesanan
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                id="bookingSearchInput"
                name="q"
                defaultValue={initialQuery}
                placeholder="Kode booking / nama tim / no HP..."
                className="pl-9"
              />
            </div>
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="bookingDateFilter"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Tanggal Main
            </label>
            <Input
              id="bookingDateFilter"
              name="date"
              type="date"
              defaultValue={initialDate}
              aria-label="Filter tanggal"
            />
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="bookingStatusFilter"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Status Pesanan
            </label>
            <select
              id="bookingStatusFilter"
              name="status"
              defaultValue={initialStatus}
              aria-label="Filter status booking"
              className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm font-medium text-slate-800"
            >
              <option value="">Semua Status Pesanan</option>
              {BOOKING_STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {getBookingStatusMeta(opt).label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2 lg:col-span-2">
            <Button
              type="submit"
              className="h-9 flex-1 bg-blue-600 font-bold text-white shadow-xs hover:bg-blue-700"
            >
              <Search className="mr-1.5 size-4" />
              Tampilkan
            </Button>
            <Link
              href="/admin/booking"
              aria-label="Reset filter"
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className: 'h-9 px-3 font-semibold text-slate-700 hover:bg-slate-100',
              })}
            >
              <RotateCcw className="size-3.5 sm:mr-1" />
              <span className="hidden sm:inline">Reset</span>
            </Link>
          </div>
        </div>
      </form>

      {/* Tab Status Pembayaran: Semua, Belum Bayar, Baru DP, Lunas */}
      <div
        data-testid="booking-payment-tabs"
        role="tablist"
        aria-label="Tab Status Pembayaran"
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/90 bg-slate-50/90 p-2 shadow-xs"
      >
        {PAYMENT_TAB_META.map((tab) => {
          const isActive = activeTab === tab.id;
          const count = tabCounts[tab.id];
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-all sm:text-sm',
                isActive
                  ? tab.activeClass
                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50 hover:text-slate-900',
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  'inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums',
                  isActive ? tab.badgeActiveClass : tab.badgeIdleClass,
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tabel Daftar Booking Modern */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 border-t-4 border-t-blue-600 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
              <CreditCard className="size-4" />
            </span>
            <div>
              <h2 className="font-display text-sm font-extrabold text-slate-900 sm:text-base">
                {activeTabMeta.label}
              </h2>
              <p className="text-xs text-slate-500">
                Menampilkan <strong className="text-slate-800">{filteredBookings.length}</strong>{' '}
                dari {bookings.length} pesanan aktif.
              </p>
            </div>
          </div>
          {activeTab !== 'ALL' ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setActiveTab('ALL')}
              className="text-xs font-bold text-blue-700 hover:bg-blue-50"
            >
              Lihat Semua Status
            </Button>
          ) : null}
        </div>

        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50/90 hover:bg-slate-50/90">
              <TableHead className="py-3 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Kode &amp; Sumber
              </TableHead>
              <TableHead className="py-3 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Jadwal Main
              </TableHead>
              <TableHead className="py-3 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Pelanggan &amp; Wasit
              </TableHead>
              <TableHead className="py-3 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Status Pesanan
              </TableHead>
              <TableHead className="py-3 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Rincian Pembayaran
              </TableHead>
              <TableHead className="py-3 text-right text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Aksi
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredBookings.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center">
                  <div className="mx-auto flex max-w-sm flex-col items-center gap-2 text-slate-500">
                    <span className="flex size-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                      <Ticket className="size-5" />
                    </span>
                    <p className="text-sm font-bold text-slate-700">
                      Tidak ada pesanan untuk {activeTabMeta.emptyLabel}
                    </p>
                    <p className="text-xs text-slate-500">
                      Coba ubah tab status pembayaran atau reset filter pencarian di atas.
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredBookings.map((b) => {
                const paidPercent =
                  b.totalAmount > 0
                    ? Math.min(100, Math.round((b.paidAmount / b.totalAmount) * 100))
                    : 0;

                return (
                  <TableRow
                    key={b.id}
                    className={cn('transition-colors', getRowAccentClass(b))}
                  >
                    <TableCell className="py-3.5 align-top">
                      <div className="flex flex-col items-start gap-1.5">
                        <Link
                          href={`/admin/booking/${encodeURIComponent(b.code)}`}
                          className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50/90 px-2.5 py-1 font-mono text-xs font-black tracking-wider text-blue-900 transition hover:bg-blue-100"
                        >
                          {b.code}
                        </Link>
                        <span
                          className={cn(
                            'inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold',
                            b.source === 'offline'
                              ? 'bg-violet-100 text-violet-800'
                              : 'bg-slate-100 text-slate-600',
                          )}
                        >
                          {getBookingSourceLabel(b.source)}
                        </span>
                      </div>
                    </TableCell>

                    <TableCell className="py-3.5 align-top">
                      <div className="space-y-1">
                        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                          <CalendarDays className="size-3.5 shrink-0 text-blue-600" />
                          <span>{formatJakartaDate(b.startAt)}</span>
                        </p>
                        <p className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                          <Clock className="size-3 text-slate-500" />
                          <span>{formatJakartaTimeRange(b.startAt, b.endAt)}</span>
                        </p>
                      </div>
                    </TableCell>

                    <TableCell className="py-3.5 align-top">
                      <p className="text-sm font-bold text-slate-900">{b.customerName}</p>
                      <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs text-slate-600">
                        <Phone className="size-3 text-slate-400" />
                        <span>{b.customerPhone}</span>
                      </p>
                      {b.refereeName ? (
                        <div className="mt-1.5">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                              isNoRefereeValue(b.refereeName)
                                ? 'border-slate-200 bg-slate-100 text-slate-600'
                                : 'border-blue-200 bg-blue-50 text-blue-800',
                            )}
                          >
                            <Shield className="size-3" />
                            <span>{formatRefereeDisplayLabel(b.refereeName)}</span>
                          </span>
                        </div>
                      ) : null}
                    </TableCell>

                    <TableCell className="py-3.5 align-top">
                      <div className="flex flex-col items-start gap-1.5">
                        <BookingStatusBadge status={b.status} />
                        {b.needsAdminReview ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                            <AlertCircle className="size-3 shrink-0" />
                            Perlu Konfirmasi Transfer
                          </span>
                        ) : null}
                      </div>
                    </TableCell>

                    <TableCell className="py-3.5 align-top">
                      <div className="min-w-[165px] space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <PaymentStatusBadge status={b.paymentStatus} />
                          <span className="font-mono text-[11px] font-bold text-slate-500">
                            {paidPercent}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={cn(
                              'h-full rounded-full transition-all',
                              b.paymentStatus === 'PAID'
                                ? 'bg-emerald-500'
                                : b.paymentStatus === 'PARTIAL'
                                  ? 'bg-sky-500'
                                  : 'bg-rose-400',
                            )}
                            style={{ width: `${paidPercent}%` }}
                          />
                        </div>
                        <p className="font-semibold text-slate-700">
                          <span className="text-slate-900">{formatIdr(b.paidAmount)}</span>{' '}
                          <span className="text-slate-400">/</span> {formatIdr(b.totalAmount)}
                        </p>
                        {b.remainingAmount > 0 ? (
                          <span className="inline-flex rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-800">
                            Sisa {formatIdr(b.remainingAmount)}
                          </span>
                        ) : (
                          <span className="inline-flex rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                            Lunas Penuh
                          </span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell className="py-3.5 text-right align-top">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {b.paidAmount > 0 || b.paymentStatus === 'PAID' ? (
                          <QuickThermalReceiptButton
                            booking={b}
                            className="h-8 border-emerald-300 bg-emerald-50 px-2.5 text-xs font-bold text-emerald-800 shadow-2xs hover:bg-emerald-100"
                          />
                        ) : null}
                        <Link
                          href={`/admin/booking/${encodeURIComponent(b.code)}`}
                          className={buttonVariants({
                            size: 'sm',
                            className:
                              'h-8 bg-blue-600 px-3 text-xs font-bold text-white shadow-xs hover:bg-blue-700',
                          })}
                        >
                          <span>Kelola</span>
                          <ArrowRight className="ml-1 size-3.5" />
                        </Link>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
