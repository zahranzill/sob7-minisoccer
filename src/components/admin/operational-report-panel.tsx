'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { formatIdr, formatJakartaDateTime, formatJakartaSchedule } from '@/lib/format';
import {
  formatRefereeDisplayLabel,
  getBookingSourceLabel,
  getPaymentTypeLabel,
  isNoRefereeValue,
} from '@/lib/labels';
import { filterReportBookings, type ReportBookingFilter } from '@/modules/report/config';
import type { OperationalReportData, ReportPeriodMode } from '@/modules/report/service';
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

  const { metrics, scope, bookings, payments } = report;

  const filteredBookings = filterReportBookings(bookings, bookingFilter);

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
              <option value="monthly">Bulanan</option>
              <option value="range">Rentang Tanggal</option>
            </select>
          </div>

          {mode === 'daily' ? (
            <div>
              <label htmlFor="reportDate" className="mb-1 block text-xs font-medium text-slate-600">
                Tanggal
              </label>
              <Input id="reportDate" name="date" type="date" defaultValue={selectedDate} />
            </div>
          ) : mode === 'monthly' ? (
            <div>
              <label
                htmlFor="reportMonth"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                Bulan
              </label>
              <Input id="reportMonth" name="month" type="month" defaultValue={selectedMonth} />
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
                <Input id="reportFrom" name="from" type="date" defaultValue={selectedFrom} />
              </div>
              <div>
                <label htmlFor="reportTo" className="mb-1 block text-xs font-medium text-slate-600">
                  Sampai
                </label>
                <Input id="reportTo" name="to" type="date" defaultValue={selectedTo} />
              </div>
            </>
          )}

          <Button type="submit">Tampilkan</Button>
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

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-blue-100 border-t-4 border-t-blue-600 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Jumlah Booking</span>
            <Calendar className="size-4 text-blue-600" />
          </div>
          <p className="mt-2 font-display text-3xl font-black text-slate-900">
            {metrics.totalBookings}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Check-in: {metrics.checkedInBookings} · Selesai: {metrics.completedBookings} ·
            Konfirmasi: {metrics.confirmedBookings} · Pending: {metrics.pendingPaymentBookings}
          </p>
        </div>

        <div className="rounded-2xl border border-blue-100 border-t-4 border-t-sky-500 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Okupansi Lapangan</span>
            <Users className="size-4 text-sky-600" />
          </div>
          <p className="mt-2 font-display text-3xl font-black text-sky-700">
            {metrics.occupancyPercent}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {metrics.bookedHours} jam terisi dari {metrics.availableOperatingHours} jam buka
          </p>
        </div>

        {scope.canViewFinancialSummary ? (
          <>
            <div className="rounded-2xl border border-emerald-200 border-t-4 border-t-emerald-500 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
                <span>Pendapatan Diterima</span>
                <Wallet className="size-4 text-emerald-600" />
              </div>
              <p className="mt-2 font-display text-2xl font-black text-emerald-700">
                {formatIdr(metrics.totalRevenue)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Transfer / Online: {formatIdr(metrics.onlineReceived)} · Tunai:{' '}
                {formatIdr(metrics.cashReceived)}
              </p>
            </div>

            <div className="rounded-2xl border border-amber-200 border-t-4 border-t-amber-500 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
                <span>DP, Pelunasan &amp; Sisa</span>
                <TrendingUp className="size-4 text-amber-600" />
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-800">
                DP: {formatIdr(metrics.dpReceived)}
              </p>
              <p className="text-sm font-semibold text-slate-800">
                Pelunasan: {formatIdr(metrics.settlementReceived)}
              </p>
              <p className="mt-1 text-xs font-bold text-amber-700">
                Sisa Tagihan: {formatIdr(metrics.remainingReceivable)}
              </p>
            </div>
          </>
        ) : null}
      </div>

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
        </TabsList>

        <TabsContent value="bookings" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-blue-100 bg-white p-3 shadow-sm">
            {[
              { id: 'all', label: `Semua (${bookings.length})` },
              {
                id: 'checked_in',
                label: `Sudah Check-in (${bookings.filter((b) => b.status === 'CHECKED_IN').length})`,
              },
              {
                id: 'completed',
                label: `Selesai (${bookings.filter((b) => b.status === 'COMPLETED').length})`,
              },
              {
                id: 'confirmed',
                label: `Terkonfirmasi (${bookings.filter((b) => b.status === 'CONFIRMED').length})`,
              },
              {
                id: 'unpaid',
                label: `Belum Lunas / DP (${
                  bookings.filter(
                    (b) =>
                      b.remainingAmount > 0 && b.status !== 'CANCELLED' && b.status !== 'EXPIRED',
                  ).length
                })`,
              },
              {
                id: 'pending',
                label: `Menunggu Bayar (${
                  bookings.filter((b) => b.status === 'PENDING_PAYMENT').length
                })`,
              },
            ].map((pill) => (
              <Button
                key={pill.id}
                type="button"
                size="sm"
                variant={bookingFilter === pill.id ? 'default' : 'outline'}
                onClick={() => setBookingFilter(pill.id as ReportBookingFilter)}
                className="rounded-xl"
              >
                {pill.label}
              </Button>
            ))}
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Kode</TableHead>
                  <TableHead>Jadwal</TableHead>
                  <TableHead>Pelanggan</TableHead>
                  <TableHead>Status</TableHead>
                  {scope.canViewFinancialSummary ? (
                    <>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">Dibayar</TableHead>
                      <TableHead className="text-right">Sisa</TableHead>
                    </>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredBookings.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={scope.canViewFinancialSummary ? 7 : 4}
                      className="py-8 text-center text-sm text-slate-500"
                    >
                      Belum ada data booking untuk kategori ini pada periode {report.period.label}.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredBookings.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell>
                        {isOwner ? (
                          <span className="font-mono font-bold text-slate-900">{b.code}</span>
                        ) : (
                          <Link
                            href={`/admin/booking/${encodeURIComponent(b.code)}`}
                            className="font-mono font-bold text-blue-600 hover:underline"
                          >
                            {b.code}
                          </Link>
                        )}
                        <p className="text-xs text-slate-400">{getBookingSourceLabel(b.source)}</p>
                      </TableCell>
                      <TableCell className="text-xs text-slate-700">
                        {formatJakartaSchedule(b.startAt, b.endAt)}
                      </TableCell>
                      <TableCell>
                        <p className="font-medium text-slate-900">{b.customerName}</p>
                        <p className="font-mono text-xs text-slate-500">{b.customerPhone}</p>
                        {b.refereeName ? (
                          <p
                            className={`mt-0.5 text-[11px] font-semibold ${
                              isNoRefereeValue(b.refereeName) ? 'text-slate-500' : 'text-blue-700'
                            }`}
                          >
                            {formatRefereeDisplayLabel(b.refereeName)}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          <BookingStatusBadge status={b.status} />
                          <PaymentStatusBadge status={b.paymentStatus} />
                        </div>
                      </TableCell>
                      {scope.canViewFinancialSummary ? (
                        <>
                          <TableCell className="text-right font-medium">
                            {formatIdr(b.totalAmount)}
                          </TableCell>
                          <TableCell className="text-right text-emerald-700">
                            {formatIdr(b.paidAmount)}
                          </TableCell>
                          <TableCell className="text-right font-semibold text-amber-700">
                            {formatIdr(b.remainingAmount)}
                          </TableCell>
                        </>
                      ) : null}
                    </TableRow>
                  ))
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
                          {getPaymentTypeLabel(p.type)}
                        </TableCell>
                        <TableCell className="text-xs">
                          {p.method === 'cash'
                            ? 'Tunai di Kasir'
                            : p.provider === 'manual_transfer'
                              ? 'Transfer Bank (Owner)'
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
      </Tabs>
    </div>
  );
}
