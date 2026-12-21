'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Banknote,
  Calendar,
  CalendarDays,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Landmark,
  Layers,
  Phone,
  QrCode,
  Shield,
  Store,
  Ticket,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  formatIdr,
  formatJakartaDate,
  formatJakartaDateTime,
  formatJakartaSchedule,
  formatJakartaTimeRange,
} from '@/lib/format';
import {
  formatRefereeDisplayLabel,
  getBookingSourceLabel,
  getPaymentTypeLabel,
  isNoRefereeValue,
} from '@/lib/labels';
import { cn } from '@/lib/utils';
import { filterReportBookings, type ReportBookingFilter } from '@/modules/report/config';
import type {
  OperationalReportData,
  ReportBookingRow,
  ReportPaymentRow,
  ReportPeriodMode,
  ReportSettlementChannel,
} from '@/modules/report/service';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  BookingStatusBadge,
  PaymentRecordStatusBadge,
  PaymentStatusBadge,
} from '@/components/ui/status-badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BusinessMixDiagrams, ReportCharts } from './report-charts';

function resolveSettlementDisplay(
  booking: ReportBookingRow,
  payments: ReportPaymentRow[],
): { channel: ReportSettlementChannel; label: string } | null {
  if (booking.settlementPaymentChannel && booking.settlementPaymentLabel) {
    return {
      channel: booking.settlementPaymentChannel,
      label: booking.settlementPaymentLabel,
    };
  }
  const matching = payments.filter((p) => p.bookingCode === booking.code && p.status === 'PAID');
  const explicit = matching.find((p) => p.type === 'PELUNASAN');
  const candidate =
    explicit ?? (booking.paymentStatus === 'PAID' || booking.remainingAmount === 0 ? matching[0] : undefined);
  if (!candidate) return null;
  if (candidate.method === 'cash') {
    return { channel: 'cash', label: 'Tunai' };
  }
  if (candidate.provider === 'manual_qris' || candidate.provider === 'qris_kasir') {
    return { channel: 'qris', label: 'QRIS' };
  }
  return { channel: 'transfer', label: 'Transfer Bank' };
}

function resolveBookingDpAndSettlement(
  booking: ReportBookingRow,
  payments: ReportPaymentRow[],
): { dpAmount: number; settlementAmount: number; totalPaid: number } {
  if (booking.dpAmount !== undefined || booking.settlementAmount !== undefined) {
    const dpAmount = booking.dpAmount ?? 0;
    const settlementAmount = booking.settlementAmount ?? 0;
    return {
      dpAmount,
      settlementAmount,
      totalPaid: booking.paidAmount,
    };
  }
  const paidForBooking = payments.filter(
    (p) => p.bookingCode === booking.code && p.status === 'PAID',
  );
  if (paidForBooking.length > 0) {
    let dp = 0;
    let settlement = 0;
    for (const p of paidForBooking) {
      if (p.type === 'PELUNASAN') settlement += p.amount;
      else dp += p.amount;
    }
    const diff = Math.max(0, booking.paidAmount - (dp + settlement));
    if (diff > 0) dp += diff;
    return { dpAmount: dp, settlementAmount: settlement, totalPaid: booking.paidAmount };
  }
  if (booking.paymentStatus === 'PAID' || booking.remainingAmount === 0) {
    return { dpAmount: 0, settlementAmount: booking.paidAmount, totalPaid: booking.paidAmount };
  }
  return { dpAmount: booking.paidAmount, settlementAmount: 0, totalPaid: booking.paidAmount };
}

function formatReportHours(hours: number): string {
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1).replace(/\.0$/, '');
}

export function OperationalReportPanel({
  report,
  selectedDate,
  selectedMonth,
  selectedFrom,
  selectedTo,
  isOwner = false,
}: {
  report: OperationalReportData;
  selectedDate: string;
  selectedMonth: string;
  selectedFrom: string;
  selectedTo: string;
  isOwner?: boolean;
}) {
  const [mode, setMode] = useState<ReportPeriodMode>(report.period.mode);
  const [bookingFilter, setBookingFilter] = useState<ReportBookingFilter>('all');

  const exportParams = new URLSearchParams({
    mode: report.period.mode,
    date: selectedDate,
    month: selectedMonth,
    from: selectedFrom,
    to: selectedTo,
  });
  const csvHref = `/api/admin/reports/export?format=csv&${exportParams.toString()}`;
  const xlsxHref = `/api/admin/reports/export?format=xlsx&${exportParams.toString()}`;
  const pdfParams = new URLSearchParams(exportParams);
  if (bookingFilter !== 'all') {
    pdfParams.set('bookingFilter', bookingFilter);
  }
  const pdfHref = `/api/admin/reports/export?format=pdf&${pdfParams.toString()}`;

  const { metrics, scope, bookings, payments, canteen } = report;

  const filteredBookings = filterReportBookings(bookings, bookingFilter);
  const dpOtherPeriod = metrics.dpOtherPeriodReceived ?? 0;
  const scheduledDpTotal =
    metrics.scheduledDpTotal ??
    bookings.reduce(
      (sum, b) => sum + resolveBookingDpAndSettlement(b, payments).dpAmount,
      0,
    );
  const scheduledSettlementTotal =
    metrics.scheduledSettlementTotal ??
    bookings.reduce(
      (sum, b) => sum + resolveBookingDpAndSettlement(b, payments).settlementAmount,
      0,
    );
  const scheduledPaidTotal =
    metrics.scheduledPaidTotal ?? bookings.reduce((sum, b) => sum + b.paidAmount, 0);
  const otherPeriodDpPayments = payments.filter(
    (p) => p.status === 'PAID' && p.type === 'DP' && p.isOtherPeriodBooking && !p.isBookingSettled,
  );
  const canteenRevenue = canteen?.summary.totalRevenue ?? 0;
  const combinedRevenue = metrics.totalRevenue + canteenRevenue;
  const canteenPdfHref =
    report.period.fromDate === report.period.toDate
      ? `/api/admin/canteen/export?date=${encodeURIComponent(report.period.fromDate)}`
      : `/api/admin/canteen/export?mode=range&from=${encodeURIComponent(report.period.fromDate)}&to=${encodeURIComponent(report.period.toDate)}`;

  const filteredBookingTotals = filteredBookings.reduce(
    (acc, b) => {
      const split = resolveBookingDpAndSettlement(b, payments);
      acc.hours += b.hours;
      acc.dp += split.dpAmount;
      acc.settlement += split.settlementAmount;
      acc.paid += split.totalPaid;
      acc.bookingValue += b.totalAmount;
      acc.remaining += b.remainingAmount;
      return acc;
    },
    { hours: 0, dp: 0, settlement: 0, paid: 0, bookingValue: 0, remaining: 0 },
  );

  return (
    <div className="space-y-6">
      <form
        method="GET"
        action="/admin/laporan"
        className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-blue-100 bg-white p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="reportMode" className="mb-1 block text-xs font-medium text-slate-600">
              Periode Laporan
            </label>
            <select
              id="reportMode"
              name="mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as ReportPeriodMode)}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="daily">Harian</option>
              <option value="monthly">Bulanan (1 Bulan)</option>
              <option value="range">Rentang Tanggal</option>
            </select>
          </div>

          {mode === 'daily' ? (
            <div>
              <label htmlFor="reportDate" className="mb-1 block text-xs font-medium text-slate-600">
                Tanggal
              </label>
              <Input key="report-date" id="reportDate" name="date" type="date" defaultValue={selectedDate} />
            </div>
          ) : mode === 'monthly' ? (
            <div>
              <label
                htmlFor="reportMonth"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                Bulan
              </label>
              <Input key="report-month" id="reportMonth" name="month" type="month" defaultValue={selectedMonth} />
            </div>
          ) : (
            <>
              <div>
                <label
                  htmlFor="reportFrom"
                  className="mb-1 block text-xs font-medium text-slate-600"
                >
                  Dari
                </label>
                <Input key="report-from" id="reportFrom" name="from" type="date" defaultValue={selectedFrom} />
              </div>
              <div>
                <label htmlFor="reportTo" className="mb-1 block text-xs font-medium text-slate-600">
                  Sampai
                </label>
                <Input key="report-to" id="reportTo" name="to" type="date" defaultValue={selectedTo} />
              </div>
            </>
          )}

          <Button type="submit">Tampilkan</Button>
          <Link
            href={`/admin/laporan?mode=monthly&month=${encodeURIComponent(selectedMonth)}`}
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Rekap 1 Bulan ({selectedMonth})
          </Link>
        </div>

        {scope.canExport ? (
          <div className="flex flex-wrap gap-2">
            <a href={csvHref} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              <Download className="mr-1.5 size-4" />
              Ekspor CSV
            </a>
            <a href={xlsxHref} className={buttonVariants({ size: 'sm' })}>
              <FileSpreadsheet className="mr-1.5 size-4" />
              Ekspor Excel (.xlsx)
            </a>
            <a
              href={pdfHref}
              className={buttonVariants({
                size: 'sm',
                className: 'bg-rose-600 text-white hover:bg-rose-700',
              })}
            >
              <FileText className="mr-1.5 size-4" />
              Ekspor PDF
            </a>
          </div>
        ) : null}
      </form>

      <div
        className={
          scope.canViewFinancialSummary
            ? 'grid gap-4 sm:grid-cols-2 xl:grid-cols-4'
            : 'grid gap-4 sm:grid-cols-2'
        }
      >
        <div
          data-testid="report-kpi-bookings"
          className="rounded-2xl border border-blue-100 border-t-4 border-t-blue-600 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Jumlah Booking ({report.period.label})</span>
            <Calendar className="size-4 text-blue-600" />
          </div>
          <p className="mt-2 font-display text-3xl font-black text-slate-900">
            {metrics.totalBookings}
          </p>
          <p className="mt-1.5 text-xs text-slate-600">
            Check-in: {metrics.checkedInBookings} · Selesai: {metrics.completedBookings} ·
            Konfirmasi: {metrics.confirmedBookings} · Pending: {metrics.pendingPaymentBookings}
          </p>
        </div>

        <div
          data-testid="report-kpi-hours"
          className="rounded-2xl border border-indigo-200 border-t-4 border-t-indigo-600 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Total Jam Main ({report.period.label})</span>
            <Clock className="size-4 text-indigo-600" />
          </div>
          <p className="mt-2 font-display text-3xl font-black text-indigo-900">
            {formatReportHours(metrics.bookedHours)}{' '}
            <span className="text-base font-bold text-indigo-600">Jam</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-600">
            Akumulasi durasi bermain aktif pada jadwal {report.period.label.toLowerCase()}.
          </p>
        </div>

        {scope.canViewFinancialSummary ? (
          <>
            <div
              data-testid="report-kpi-dp-settlement"
              className="rounded-2xl border border-amber-200 border-t-4 border-t-amber-500 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
                <span>DP &amp; Pelunasan Main ({report.period.label})</span>
                <TrendingUp className="size-4 text-amber-600" />
              </div>
              <div className="mt-2.5 space-y-1.5 text-xs sm:text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">Total DP Main:</span>
                  <span className="font-extrabold text-blue-700">
                    {formatIdr(scheduledDpTotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">Total Pelunasan Main:</span>
                  <span className="font-extrabold text-emerald-700">
                    {formatIdr(scheduledSettlementTotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5">
                  <span className="font-bold text-slate-800">Total Masuk Main:</span>
                  <span className="font-black text-slate-900">
                    {formatIdr(scheduledPaidTotal)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-amber-800">Sisa Belum Lunas:</span>
                  <span className="font-extrabold text-amber-700">
                    {formatIdr(metrics.remainingReceivable)}
                  </span>
                </div>
              </div>
            </div>

            <div
              data-testid="report-kpi-revenue"
              className="rounded-2xl border border-emerald-200 border-t-4 border-t-emerald-500 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
                <span>Pendapatan Diterima ({report.period.label})</span>
                <Wallet className="size-4 text-emerald-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-black text-emerald-700">
                {formatIdr(metrics.totalRevenue)}
              </p>
              <div className="mt-2.5 grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-3">
                <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-2 py-1">
                  <p className="text-[10px] font-semibold text-blue-700">Transfer Manual</p>
                  <p className="font-bold text-slate-900">
                    {formatIdr(metrics.transferReceived ?? metrics.onlineReceived)}
                  </p>
                </div>
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/70 px-2 py-1">
                  <p className="text-[10px] font-semibold text-indigo-700">QRIS</p>
                  <p className="font-bold text-slate-900">
                    {formatIdr(metrics.qrisReceived ?? 0)}
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-100 bg-emerald-50/70 px-2 py-1">
                  <p className="text-[10px] font-semibold text-emerald-700">Cash / Tunai</p>
                  <p className="font-bold text-slate-900">{formatIdr(metrics.cashReceived)}</p>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </div>

      {/* Kartu Terpisah: DP Masuk di Periode Ini untuk Jadwal Hari Berbeda (TIDAK Dijumlahkan) */}
      {scope.canViewFinancialSummary ? (
        <div
          data-testid="report-other-day-dp-card"
          className="rounded-2xl border-2 border-dashed border-sky-300 bg-sky-50/70 p-4 shadow-xs sm:px-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-extrabold text-sky-950">
                  DP Masuk untuk Jadwal Hari Berbeda (Dipisah)
                </h2>
                <span className="rounded-full border border-sky-300 bg-white px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-sky-800">
                  Tidak Dijumlahkan ke Total Main
                </span>
              </div>
              <p className="text-xs text-sky-900/85">
                DP yang dibayarkan pada periode {report.period.label} untuk jadwal bermain di hari
                lain dicatat terpisah agar tidak tercampur dengan total DP &amp; pendapatan main
                periode ini.
              </p>
            </div>
            <div className="shrink-0 rounded-xl border border-sky-200 bg-white px-4 py-2.5 text-left sm:text-right">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700">
                Nominal DP Hari Lain
              </p>
              <p className="font-display text-xl font-black text-sky-900">
                {formatIdr(dpOtherPeriod)}
              </p>
              {dpOtherPeriod > 0 ? (
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Transfer {formatIdr(metrics.dpOtherPeriodTransfer ?? 0)} · QRIS{' '}
                  {formatIdr(metrics.dpOtherPeriodQris ?? 0)} · Tunai{' '}
                  {formatIdr(metrics.dpOtherPeriodCash ?? 0)}
                </p>
              ) : null}
            </div>
          </div>

          {otherPeriodDpPayments.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2 border-t border-sky-200/80 pt-3">
              {otherPeriodDpPayments.map((p) => (
                <div
                  key={p.id}
                  className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-2xs"
                >
                  <span className="font-mono font-extrabold text-blue-800">{p.bookingCode}</span>
                  <span className="font-semibold text-slate-900">{p.customerName}</span>
                  {p.bookingStartAt ? (
                    <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-bold text-sky-800">
                      Main: {formatJakartaDate(p.bookingStartAt)}
                    </span>
                  ) : null}
                  <span className="font-mono font-extrabold text-sky-900">
                    {formatIdr(p.amount)}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {scope.canViewFinancialSummary ? (
        <div className="rounded-2xl border border-blue-200 bg-gradient-to-r from-slate-900 via-[#0a1d56] to-[#12337d] p-5 text-white shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-sky-200">
                <Layers className="size-5" />
              </span>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-sky-200">
                  Total Pemasukan Gabungan ({report.period.fromDate} s/d {report.period.toDate})
                </p>
                <p className="mt-1 font-display text-2xl font-black tracking-tight sm:text-3xl">
                  {formatIdr(combinedRevenue)}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2">
                <p className="text-[11px] font-semibold text-blue-100">Pembookingan Lapangan</p>
                <p className="font-bold text-white">{formatIdr(metrics.totalRevenue)}</p>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2">
                <p className="text-[11px] font-semibold text-emerald-200">Pengelolaan Kantin</p>
                <p className="font-bold text-white">{formatIdr(canteenRevenue)}</p>
              </div>
              <div className="col-span-2 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 sm:col-span-1">
                <p className="text-[11px] font-semibold text-amber-200">Transaksi Kantin</p>
                <p className="font-bold text-white">
                  {canteen?.summary.transactionsCount ?? 0} struk
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <ReportCharts
        series={report.dailySeries}
        canViewFinancialSummary={scope.canViewFinancialSummary}
      />

      {scope.canViewFinancialSummary && scope.canViewPaymentBreakdown ? (
        <BusinessMixDiagrams
          bookings={bookings}
          payments={payments}
          dailySeries={report.dailySeries}
          periodLabel={report.period.label}
          metrics={metrics}
        />
      ) : null}

      <Tabs defaultValue="bookings" className="space-y-4">
        <TabsList>
          <TabsTrigger value="bookings">Rincian per Booking ({bookings.length})</TabsTrigger>
          {scope.canViewPaymentBreakdown ? (
            <TabsTrigger value="payments">Rincian per Pembayaran ({payments.length})</TabsTrigger>
          ) : null}
          <TabsTrigger value="referees">
            Jam Kerja Wasit ({report.referees?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="canteen">
            Laporan Kantin ({canteen?.summary.transactionsCount ?? 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="bookings" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-blue-100 bg-slate-50/90 p-2.5 shadow-xs">
            {[
              { id: 'all', label: 'Semua', count: bookings.length },
              {
                id: 'checked_in',
                label: 'Sudah Check-in',
                count: bookings.filter((b) => b.status === 'CHECKED_IN').length,
              },
              {
                id: 'completed',
                label: 'Selesai',
                count: bookings.filter((b) => b.status === 'COMPLETED').length,
              },
              {
                id: 'confirmed',
                label: 'Terkonfirmasi',
                count: bookings.filter((b) => b.status === 'CONFIRMED').length,
              },
              {
                id: 'unpaid',
                label: 'Belum Lunas / DP',
                count: bookings.filter(
                  (b) =>
                    b.remainingAmount > 0 && b.status !== 'CANCELLED' && b.status !== 'EXPIRED',
                ).length,
              },
              {
                id: 'pending',
                label: 'Menunggu Bayar',
                count: bookings.filter((b) => b.status === 'PENDING_PAYMENT').length,
              },
            ].map((pill) => {
              const active = bookingFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-label={`${pill.label} (${pill.count})`}
                  onClick={() => setBookingFilter(pill.id as ReportBookingFilter)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all',
                    active
                      ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/60',
                  )}
                >
                  <span>{pill.label}</span>
                  <span
                    className={cn(
                      'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums',
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600',
                    )}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            data-testid="report-bookings-table-card"
            className="overflow-hidden rounded-2xl border border-slate-200 border-t-4 border-t-blue-600 bg-white shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/75 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
                  <Ticket className="size-4" />
                </span>
                <div>
                  <h3 className="font-display text-sm font-extrabold text-slate-900 sm:text-base">
                    Rincian per Booking
                  </h3>
                  <p className="text-xs text-slate-500">
                    Menampilkan <strong className="text-slate-800">{filteredBookings.length}</strong>{' '}
                    booking pada periode {report.period.label}.
                  </p>
                </div>
              </div>
              {scope.canViewFinancialSummary && filteredBookings.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-bold text-indigo-800">
                    Jam Main: {formatReportHours(Number(filteredBookingTotals.hours.toFixed(1)))} jam
                  </span>
                  <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 font-bold text-blue-800">
                    Total DP: {formatIdr(filteredBookingTotals.dp)}
                  </span>
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800">
                    Pelunasan: {formatIdr(filteredBookingTotals.settlement)}
                  </span>
                  <span className="rounded-full border border-slate-300 bg-white px-2.5 py-1 font-extrabold text-slate-900">
                    Total: {formatIdr(filteredBookingTotals.paid)}
                  </span>
                </div>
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
                    Status
                  </TableHead>
                  {scope.canViewFinancialSummary ? (
                    <>
                      <TableHead className="py-3 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                        Metode Pelunasan
                      </TableHead>
                      <TableHead className="py-3 text-right text-xs font-extrabold uppercase tracking-wider text-slate-600">
                        DP Masuk
                      </TableHead>
                      <TableHead className="py-3 text-right text-xs font-extrabold uppercase tracking-wider text-slate-600">
                        Pelunasan
                      </TableHead>
                      <TableHead className="py-3 text-right text-xs font-extrabold uppercase tracking-wider text-slate-600">
                        Total
                      </TableHead>
                    </>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredBookings.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={scope.canViewFinancialSummary ? 8 : 4}
                      className="py-10 text-center text-sm text-slate-500"
                    >
                      Belum ada data booking untuk kategori ini pada periode {report.period.label}.
                    </TableCell>
                  </TableRow>
                ) : (
                  <>
                    {filteredBookings.map((b) => {
                      const settlement = resolveSettlementDisplay(b, payments);
                      const split = resolveBookingDpAndSettlement(b, payments);
                      const rowAccent =
                        b.paymentStatus === 'PAID'
                          ? 'border-l-4 border-l-emerald-500 hover:bg-emerald-50/30'
                          : b.paymentStatus === 'PARTIAL'
                            ? 'border-l-4 border-l-sky-500 hover:bg-sky-50/35'
                            : 'border-l-4 border-l-amber-400 hover:bg-amber-50/30';

                      return (
                        <TableRow key={b.id} className={cn('transition-colors', rowAccent)}>
                          <TableCell className="py-3.5 align-top">
                            <div className="flex flex-col items-start gap-1.5">
                              {isOwner ? (
                                <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-black tracking-wider text-slate-900">
                                  {b.code}
                                </span>
                              ) : (
                                <Link
                                  href={`/admin/booking/${encodeURIComponent(b.code)}`}
                                  className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50/90 px-2.5 py-0.5 font-mono text-xs font-black tracking-wider text-blue-900 transition hover:bg-blue-100"
                                >
                                  {b.code}
                                </Link>
                              )}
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
                            {b.startAt && b.endAt ? (
                              <div className="space-y-1">
                                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                                  <CalendarDays className="size-3.5 shrink-0 text-blue-600" />
                                  <span>{formatJakartaDate(b.startAt)}</span>
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                                    <Clock className="size-3 text-slate-500" />
                                    {formatJakartaTimeRange(b.startAt, b.endAt)}
                                  </span>
                                  <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                                    {b.hours} jam
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-500">
                                {formatJakartaSchedule(b.startAt, b.endAt)}
                              </span>
                            )}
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
                              <PaymentStatusBadge status={b.paymentStatus} />
                            </div>
                          </TableCell>

                          {scope.canViewFinancialSummary ? (
                            <>
                              <TableCell className="py-3.5 align-top">
                                {settlement ? (
                                  <span
                                    data-testid={`settlement-method-${b.code}`}
                                    className={cn(
                                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold',
                                      settlement.channel === 'cash'
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                        : settlement.channel === 'qris'
                                          ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                                          : 'border-blue-200 bg-blue-50 text-blue-800',
                                    )}
                                  >
                                    {settlement.channel === 'cash' ? (
                                      <Banknote className="size-3.5 shrink-0 text-emerald-600" />
                                    ) : settlement.channel === 'qris' ? (
                                      <QrCode className="size-3.5 shrink-0 text-indigo-600" />
                                    ) : (
                                      <Landmark className="size-3.5 shrink-0 text-blue-600" />
                                    )}
                                    <span>{settlement.label}</span>
                                  </span>
                                ) : (
                                  <span
                                    data-testid={`settlement-method-${b.code}`}
                                    className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-[11px] font-semibold text-amber-800"
                                  >
                                    Belum Lunas
                                  </span>
                                )}
                              </TableCell>

                              <TableCell className="py-3.5 text-right align-top font-mono text-xs font-bold text-blue-700 sm:text-sm">
                                {formatIdr(split.dpAmount)}
                              </TableCell>
                              <TableCell className="py-3.5 text-right align-top font-mono text-xs font-bold text-emerald-700 sm:text-sm">
                                {formatIdr(split.settlementAmount)}
                              </TableCell>
                              <TableCell className="py-3.5 text-right align-top">
                                <p className="font-mono text-xs font-black text-slate-900 sm:text-sm">
                                  {formatIdr(split.totalPaid)}
                                </p>
                                {b.remainingAmount > 0 ? (
                                  <p className="mt-0.5 text-[11px] font-bold text-amber-700">
                                    Sisa {formatIdr(b.remainingAmount)}
                                  </p>
                                ) : (
                                  <p className="mt-0.5 text-[10px] font-semibold text-emerald-700">
                                    Lunas ({formatIdr(b.totalAmount)})
                                  </p>
                                )}
                              </TableCell>
                            </>
                          ) : null}
                        </TableRow>
                      );
                    })}
                    {scope.canViewFinancialSummary ? (
                      <TableRow
                        data-testid="report-bookings-total-row"
                        className="border-t-2 border-slate-200 bg-slate-100/90 font-extrabold text-slate-900"
                      >
                        <TableCell colSpan={5} className="py-3.5 text-xs uppercase tracking-wider">
                          Total ({filteredBookings.length} booking ·{' '}
                          {formatReportHours(Number(filteredBookingTotals.hours.toFixed(1)))} jam)
                        </TableCell>
                        <TableCell className="py-3.5 text-right font-mono text-xs text-blue-800 sm:text-sm">
                          <span className="block text-[10px] font-semibold uppercase text-slate-500">
                            Total DP
                          </span>
                          {formatIdr(filteredBookingTotals.dp)}
                        </TableCell>
                        <TableCell className="py-3.5 text-right font-mono text-xs text-emerald-700 sm:text-sm">
                          <span className="block text-[10px] font-semibold uppercase text-slate-500">
                            Total Pelunasan
                          </span>
                          {formatIdr(filteredBookingTotals.settlement)}
                        </TableCell>
                        <TableCell className="py-3.5 text-right font-mono text-xs text-slate-900 sm:text-sm">
                          <span className="block text-[10px] font-semibold uppercase text-slate-500">
                            Total Keseluruhan
                          </span>
                          {formatIdr(filteredBookingTotals.paid)}
                          {filteredBookingTotals.remaining > 0 ? (
                            <span className="mt-0.5 block text-[10px] font-bold text-amber-700">
                              Sisa: {formatIdr(filteredBookingTotals.remaining)}
                            </span>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {scope.canViewPaymentBreakdown ? (
          <TabsContent value="payments">
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Waktu</TableHead>
                    <TableHead>Booking</TableHead>
                    <TableHead>Jenis</TableHead>
                    <TableHead>Metode</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Penerima (Tunai)</TableHead>
                    <TableHead className="text-right">Nominal</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="py-8 text-center text-sm text-slate-500">
                        Belum ada transaksi pembayaran pada periode {report.period.label}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    payments.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="text-xs text-slate-600">
                          {formatJakartaDateTime(p.paidAt)}
                        </TableCell>
                        <TableCell>
                          {isOwner ? (
                            <span className="font-mono font-bold text-slate-900">
                              {p.bookingCode}
                            </span>
                          ) : (
                            <Link
                              href={`/admin/booking/${encodeURIComponent(p.bookingCode)}`}
                              className="font-mono font-bold text-blue-600 hover:underline"
                            >
                              {p.bookingCode}
                            </Link>
                          )}
                          <p className="text-xs text-slate-500">{p.customerName}</p>
                        </TableCell>
                        <TableCell className="text-xs font-semibold text-slate-800">
                          <span>{getPaymentTypeLabel(p.type)}</span>
                          {p.type === 'DP' && p.isOtherPeriodBooking ? (
                            <span className="mt-0.5 block text-[10px] font-bold text-sky-700">
                              DP Jadwal Hari Lain
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-xs">
                          {p.method === 'cash'
                            ? 'Tunai di Kasir'
                            : p.provider === 'manual_transfer'
                              ? 'Transfer Bank (Owner)'
                              : p.provider === 'manual_qris'
                                ? 'QRIS (Konfirmasi Admin)'
                                : p.provider === 'manual_transfer_kasir'
                                  ? 'Transfer Bank (Kasir)'
                                  : p.provider === 'qris_kasir'
                                    ? 'QRIS (Kasir)'
                                    : `Online (${p.provider ?? '-'})`}
                        </TableCell>
                        <TableCell>
                          <PaymentRecordStatusBadge status={p.status} />
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {p.receivedByName ?? '-'}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-slate-900">
                          {formatIdr(p.amount)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>
        ) : null}

        <TabsContent value="referees">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nama Wasit</TableHead>
                  <TableHead className="text-right">Pertandingan Dipimpin</TableHead>
                  <TableHead className="text-right">Total Jam Kerja</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!report.referees || report.referees.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="py-8 text-center text-sm text-slate-500">
                      Belum ada catatan jam kerja wasit pada periode {report.period.label}.
                    </TableCell>
                  </TableRow>
                ) : (
                  report.referees.map((ref) => (
                    <TableRow key={ref.refereeName}>
                      <TableCell className="font-semibold text-slate-900">
                        {ref.refereeName}
                      </TableCell>
                      <TableCell className="text-right text-slate-700">
                        {ref.matches} laga
                      </TableCell>
                      <TableCell className="text-right font-bold text-blue-700">
                        {ref.hours} jam
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="canteen" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Store className="size-5" />
              </span>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Laporan Pengelolaan Kantin ({report.period.fromDate} s/d {report.period.toDate})
                </h3>
                <p className="text-xs text-slate-500">
                  Ringkasan omzet kantin, posisi stok produk, dan riwayat penjualan pada periode ini.
                </p>
              </div>
            </div>
            {scope.canExport ? (
              <a
                href={canteenPdfHref}
                className={buttonVariants({
                  size: 'sm',
                  className: 'bg-rose-600 text-white hover:bg-rose-700',
                })}
              >
                <FileText className="mr-1.5 size-4" />
                Ekspor PDF Kantin
              </a>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
                <span>Omzet Kantin</span>
                <Banknote className="size-4 text-emerald-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-black text-emerald-700">
                {formatIdr(canteenRevenue)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {canteen?.summary.transactionsCount ?? 0} transaksi struk
              </p>
            </div>

            <div className="rounded-2xl border border-blue-100 bg-white p-4 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Rincian Bayar Kantin
              </p>
              <div className="mt-2 space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-600">Tunai:</span>
                  <span className="font-bold text-emerald-700">
                    {formatIdr(canteen?.summary.cashRevenue ?? 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-600">Transfer Bank:</span>
                  <span className="font-bold text-blue-700">
                    {formatIdr(canteen?.summary.transferRevenue ?? 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-600">QRIS:</span>
                  <span className="font-bold text-indigo-700">
                    {formatIdr(canteen?.summary.qrisRevenue ?? 0)}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Mutasi Unit Kantin
              </p>
              <p className="mt-2 font-display text-2xl font-black text-slate-900">
                {canteen?.summary.totalOutUnits ?? 0} terjual
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Masuk: +{canteen?.summary.totalInUnits ?? 0} · Stok aktif:{' '}
                {canteen?.summary.totalCurrentUnits ?? 0} unit
              </p>
            </div>

            <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-blue-800">
                Gabungan Booking + Kantin
              </p>
              <p className="mt-2 font-display text-2xl font-black text-blue-900">
                {formatIdr(combinedRevenue)}
              </p>
              <p className="mt-1 text-xs text-blue-700">
                Booking: {formatIdr(metrics.totalRevenue)} + Kantin: {formatIdr(canteenRevenue)}
              </p>
            </div>
          </div>

          {canteen && canteen.dailySeries.length > 1 ? (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 px-4 py-3">
                <h4 className="text-sm font-extrabold text-slate-900">
                  Rekap Harian Kantin ({report.period.fromDate} s/d {report.period.toDate})
                </h4>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tanggal</TableHead>
                    <TableHead className="text-right">Struk</TableHead>
                    <TableHead className="text-right">Masuk (+)</TableHead>
                    <TableHead className="text-right">Terjual (-)</TableHead>
                    <TableHead className="text-right">Tunai</TableHead>
                    <TableHead className="text-right">Transfer</TableHead>
                    <TableHead className="text-right">QRIS</TableHead>
                    <TableHead className="text-right">Total Omzet</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {canteen.dailySeries.map((day) => (
                    <TableRow key={day.date}>
                      <TableCell className="font-mono text-xs font-semibold text-slate-800">
                        {day.date}
                      </TableCell>
                      <TableCell className="text-right text-xs">{day.transactionsCount}</TableCell>
                      <TableCell className="text-right text-xs text-emerald-700">
                        +{day.inUnits}
                      </TableCell>
                      <TableCell className="text-right text-xs text-rose-700">
                        -{day.outUnits}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {formatIdr(day.cashRevenue)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-blue-700">
                        {formatIdr(day.transferRevenue ?? day.nonCashRevenue)}
                      </TableCell>
                      <TableCell className="text-right text-xs font-semibold text-indigo-700">
                        {formatIdr(day.qrisRevenue ?? 0)}
                      </TableCell>
                      <TableCell className="text-right text-xs font-bold text-emerald-700">
                        {formatIdr(day.revenue)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : null}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-3">
              <h4 className="text-sm font-extrabold text-slate-900">
                Rekap Penjualan &amp; Stok per Produk Kantin
              </h4>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nama Barang</TableHead>
                  <TableHead>Kategori</TableHead>
                  <TableHead className="text-right">Harga</TableHead>
                  <TableHead className="text-right">Stok Awal</TableHead>
                  <TableHead className="text-right">Masuk (+)</TableHead>
                  <TableHead className="text-right">Keluar (-)</TableHead>
                  <TableHead className="text-right">Stok Akhir</TableHead>
                  <TableHead className="text-right">Est. Omzet</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!canteen || canteen.items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-8 text-center text-sm text-slate-500">
                      Belum ada data barang kantin.
                    </TableCell>
                  </TableRow>
                ) : (
                  canteen.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-semibold text-slate-900">
                        {item.name}{' '}
                        <span className="text-xs font-normal text-slate-500">({item.unit})</span>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">{item.category}</TableCell>
                      <TableCell className="text-right text-xs">
                        {formatIdr(item.unitPrice)}
                      </TableCell>
                      <TableCell className="text-right text-xs">{item.openingStock}</TableCell>
                      <TableCell className="text-right text-xs text-emerald-700">
                        +{item.periodIn}
                      </TableCell>
                      <TableCell className="text-right text-xs text-rose-700">
                        -{item.periodOut}
                      </TableCell>
                      <TableCell className="text-right text-xs font-bold">
                        {item.closingStock}
                      </TableCell>
                      <TableCell className="text-right text-xs font-semibold text-emerald-700">
                        {formatIdr(item.estimatedRevenue)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-3">
              <h4 className="text-sm font-extrabold text-slate-900">
                Riwayat Transaksi Penjualan Kantin ({canteen?.sales.length ?? 0})
              </h4>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kode Struk</TableHead>
                  <TableHead>Tanggal / Waktu</TableHead>
                  <TableHead>Pelanggan</TableHead>
                  <TableHead>Rincian Produk</TableHead>
                  <TableHead>Metode</TableHead>
                  <TableHead>Kasir</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!canteen || canteen.sales.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-8 text-center text-sm text-slate-500">
                      Belum ada transaksi penjualan kantin pada periode {report.period.label}.
                    </TableCell>
                  </TableRow>
                ) : (
                  canteen.sales.map((sale) => (
                    <TableRow key={sale.id}>
                      <TableCell className="font-mono text-xs font-bold text-blue-700">
                        {sale.receiptCode}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {sale.saleDate} · {formatJakartaDateTime(sale.createdAt)}
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-slate-900">
                        {sale.customerName}
                      </TableCell>
                      <TableCell className="text-xs text-slate-700">{sale.itemsSummary}</TableCell>
                      <TableCell className="text-xs">
                        <span
                          className={
                            sale.paymentMethod === 'qris'
                              ? 'inline-flex rounded-full bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700'
                              : sale.paymentMethod === 'transfer'
                                ? 'inline-flex rounded-full bg-blue-50 px-2 py-0.5 font-bold text-blue-700'
                                : 'inline-flex rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700'
                          }
                        >
                          {sale.paymentMethod === 'cash'
                            ? 'Tunai'
                            : sale.paymentMethod === 'qris'
                              ? 'QRIS'
                              : 'Transfer Bank'}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {sale.cashierName ?? 'Admin'}
                      </TableCell>
                      <TableCell className="text-right text-xs font-bold text-emerald-700">
                        {formatIdr(sale.totalAmount)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
