'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownCircle,
  CalendarDays,
  Download,
  FileDown,
  FileSpreadsheet,
  RotateCcw,
  ArrowUpCircle,
  CheckCircle2,
  Droplets,
  Info,
  Settings2,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatJakartaDate, formatJakartaDateTime, formatJakartaSchedule } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  buildInventoryExportQuery,
  InventoryDateBar,
  resolveInventoryPeriodSelection,
  type InventoryPeriodSelection,
} from '@/components/admin/inventory-date-bar';
import {
  adjustWaterStockAction,
  updateWaterStockSettingsAction,
  resetWaterStockAction,
} from '@/modules/inventory/actions';
import type { WaterStockOverview } from '@/modules/inventory/service';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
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

export function WaterStockPanel({
  overview,
  period,
}: {
  overview: WaterStockOverview;
  period?: InventoryPeriodSelection;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [stateOverride, setStateOverride] = useState<{
    source: WaterStockOverview;
    state: WaterStockOverview['state'];
  } | null>(null);
  const localState = stateOverride?.source === overview ? stateOverride.state : overview.state;
  const fallbackToday = new Date().toISOString().slice(0, 10);
  const selectedDate = overview.selectedDate ?? fallbackToday;
  const todayDate = overview.todayDate ?? selectedDate;
  const effectivePeriod = resolveInventoryPeriodSelection({
    period,
    selectedDate,
    fromDate: overview.fromDate,
    toDate: overview.toDate,
    todayDate,
  });
  const isMultiDayPeriod = effectivePeriod.fromDate !== effectivePeriod.toDate;
  const hasExplicitDateContext = Boolean(overview.selectedDate && overview.todayDate);
  const isHistoricalDate = hasExplicitDateContext && selectedDate < todayDate;
  const isFutureDate = hasExplicitDateContext && !isMultiDayPeriod && selectedDate > todayDate;
  const activeStockDateParam =
    hasExplicitDateContext && !isMultiDayPeriod && selectedDate !== todayDate && !isFutureDate
      ? selectedDate
      : undefined;
  const formattedSelectedDate = formatJakartaDate(`${selectedDate}T12:00:00+07:00`);
  const daySummary = overview.selectedDaySummary;
  const displayedCartons =
    hasExplicitDateContext && (isMultiDayPeriod || selectedDate !== todayDate) && daySummary
      ? daySummary.closingCartons
      : localState.currentCartons;
  const exportQuery = buildInventoryExportQuery(effectivePeriod);
  const pdfExportHref = `/api/admin/water-stock/export?format=pdf&${exportQuery}`;
  const xlsxExportHref = `/api/admin/water-stock/export?format=xlsx&${exportQuery}`;
  const csvExportHref = `/api/admin/water-stock/export?format=csv&${exportQuery}`;

  const [addQty, setAddQty] = useState('');
  const [addNotes, setAddNotes] = useState('');

  const [reduceDialogOpen, setReduceDialogOpen] = useState(false);
  const [reduceQty, setReduceQty] = useState('1');
  const [reduceNotes, setReduceNotes] = useState('');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetNotes, setResetNotes] = useState('');

  function handleResetWaterStock(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    startTransition(async () => {
      const res = await resetWaterStockAction({
        notes: resetNotes.trim() || undefined,
        ...(activeStockDateParam ? { stockDate: activeStockDateParam } : {}),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.data) {
        setStateOverride({ source: overview, state: res.data.state });
      }
      toast.success(res.message ?? 'Stok air dus berhasil direset ke 0.');
      setResetDialogOpen(false);
      setResetNotes('');
      router.refresh();
    });
  }
  const [itemNameInput, setItemNameInput] = useState(overview.state.itemName);
  const [minAlertInput, setMinAlertInput] = useState(String(overview.state.minAlertCartons));

  const isEmpty = displayedCartons === 0;
  const isLow = displayedCartons <= localState.minAlertCartons;

  function handleAddCartons(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await adjustWaterStockAction({
        movementType: 'IN',
        quantity: Number(addQty || 0),
        notes: addNotes.trim() || undefined,
        ...(activeStockDateParam ? { stockDate: activeStockDateParam } : {}),
      });
      if (!res.ok) {
        toast.error(res.error ?? 'Gagal menambah stok air dus.');
        return;
      }
      if (res.data) {
        setStateOverride({ source: overview, state: res.data });
      }
      toast.success(res.message ?? 'Stok air dus ditambahkan.');
      setAddQty('');
      setAddNotes('');
      router.refresh();
    });
  }

  function handleReduceCartons(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await adjustWaterStockAction({
        movementType: 'OUT',
        quantity: Number(reduceQty || 0),
        notes: reduceNotes.trim() || undefined,
        ...(activeStockDateParam ? { stockDate: activeStockDateParam } : {}),
      });
      if (!res.ok) {
        toast.error(res.error ?? 'Gagal mengurangi stok air dus.');
        return;
      }
      if (res.data) {
        setStateOverride({ source: overview, state: res.data });
      }
      toast.success(res.message ?? 'Stok air dus dikurangi.');
      setReduceDialogOpen(false);
      setReduceQty('1');
      setReduceNotes('');
      router.refresh();
    });
  }

  function handleUpdateSettings(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateWaterStockSettingsAction({
        itemName: itemNameInput,
        minAlertCartons: Number(minAlertInput || 0),
      });
      if (!res.ok) {
        toast.error(res.error ?? 'Gagal menyimpan pengaturan stok air.');
        return;
      }
      if (res.data) {
        setStateOverride({ source: overview, state: res.data });
      }
      toast.success(res.message ?? 'Pengaturan stok air diperbarui.');
      setSettingsOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Filter Periode & Ekspor Laporan Stok Air (PDF, Excel, CSV) */}
      <InventoryDateBar
        basePath="/admin/stok-air"
        selectedDate={selectedDate}
        todayDate={todayDate}
        period={effectivePeriod}
        title="Laporan & Pengelolaan Stok Air per Dus"
        description="Pilih periode harian, bulanan (1 bulan), atau rentang tanggal untuk memantau stok awal, penambahan, pemakaian booking, serta ekspor PDF, Excel, atau CSV."
        rightActions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={pdfExportHref}
              className={buttonVariants({
                variant: 'default',
                size: 'sm',
                className: 'h-9 bg-rose-600 font-bold text-white hover:bg-rose-700',
              })}
            >
              <FileDown className="mr-1.5 h-4 w-4" />
              Export PDF
            </a>
            <a
              href={xlsxExportHref}
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className:
                  'h-9 border-emerald-200 bg-emerald-50/70 font-semibold text-emerald-800 hover:bg-emerald-100',
              })}
            >
              <FileSpreadsheet className="mr-1.5 h-4 w-4 text-emerald-700" />
              Export Excel
            </a>
            <a
              href={csvExportHref}
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className: 'h-9 border-slate-300 font-semibold text-slate-700 hover:bg-slate-50',
              })}
            >
              <Download className="mr-1.5 h-4 w-4 text-slate-600" />
              Export CSV
            </a>
          </div>
        }
      />

      {isFutureDate ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 sm:text-sm">
          Anda sedang melihat tanggal yang akan datang ({formattedSelectedDate}). Penambahan dan
          pengurangan manual stok air hanya tersedia untuk hari ini atau tanggal sebelumnya.
        </div>
      ) : null}

      {/* Aturan Otomatis Jatah Air Booking */}
      <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50/75 p-4 text-xs leading-relaxed text-sky-950 sm:text-sm">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
        <div>
          <p className="font-bold">Aturan Otomatis Air Minum per Dus untuk Pelanggan Booking</p>
          <p className="mt-0.5 text-sky-900/90">
            <strong>1 Jam Booking = 1 Dus Air</strong> (misalnya booking{' '}
            <strong>2 jam = 2 dus</strong>, <strong>3 jam = 3 dus</strong>). Stok air otomatis
            berkurang <strong>1 kali</strong> per booking saat pelanggan{' '}
            <strong>melunasi pembayaran</strong> atau <strong>melakukan check-in</strong> di loket.
          </p>
        </div>
      </div>

      {/* Kartu Stok Utama + Form Tambah Stok */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div
          className={cn(
            'rounded-2xl border p-5 shadow-sm lg:col-span-5',
            isEmpty
              ? 'border-rose-200 bg-rose-50/60'
              : isLow
                ? 'border-amber-200 bg-amber-50/60'
                : 'border-emerald-200 bg-white',
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {isMultiDayPeriod
                  ? `Stok Akhir (${effectivePeriod.fromDate} s/d ${effectivePeriod.toDate})`
                  : isHistoricalDate
                    ? `Stok Akhir (${formattedSelectedDate})`
                    : 'Stok Tersedia Sekarang'}
              </p>
              <h2 className="mt-0.5 text-lg font-extrabold text-slate-900">
                {localState.itemName}
              </h2>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setItemNameInput(localState.itemName);
                setMinAlertInput(String(localState.minAlertCartons));
                setSettingsOpen(true);
              }}
            >
              <Settings2 className="mr-1 h-3.5 w-3.5" />
              Atur Batas
            </Button>
          </div>

          <div className="mt-4 flex items-baseline gap-2">
            <Droplets
              className={cn(
                'h-7 w-7 shrink-0',
                isEmpty ? 'text-rose-600' : isLow ? 'text-amber-600' : 'text-sky-600',
              )}
            />
            <span className="font-display text-4xl font-black tracking-tight text-slate-900">
              {displayedCartons}
            </span>
            <span className="text-base font-bold text-slate-600">dus</span>
          </div>

          {daySummary ? (
            <p className="mt-2 text-xs text-slate-600">
              {isMultiDayPeriod ? 'Awal periode' : 'Awal hari'}:{' '}
              <span className="font-bold text-slate-800">{daySummary.openingCartons} dus</span> ·
              Masuk:{' '}
              <span className="font-bold text-emerald-700">+{daySummary.inCartons} dus</span> ·
              Keluar:{' '}
              <span className="font-bold text-rose-700">-{daySummary.totalOutCartons} dus</span>
              {isHistoricalDate || isMultiDayPeriod
                ? ` · Fisik saat ini: ${localState.currentCartons} dus`
                : ''}
            </p>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {isEmpty ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                <AlertTriangle className="h-3.5 w-3.5" />
                Stok Kosong — Segera Tambah Dus Masuk
              </span>
            ) : isLow ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" />
                Stok Menipis (&le; {localState.minAlertCartons} dus)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Stok Aman (Batas peringatan {localState.minAlertCartons} dus)
              </span>
            )}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-slate-200/80 pt-4 text-xs">
            <div className="rounded-xl bg-white/80 p-2.5 border border-slate-200/70">
              <p className="text-slate-500">Kebutuhan Booking Aktif</p>
              <p className="mt-0.5 font-display text-base font-black text-slate-900">
                {overview.summary.pendingAllocationCartons} dus
              </p>
              <p className="text-[11px] text-slate-500">
                {overview.summary.pendingAllocationBookingsCount} booking belum dipotong
              </p>
            </div>
            <div className="rounded-xl bg-white/80 p-2.5 border border-slate-200/70">
              <p className="text-slate-500">Total Keluar Booking</p>
              <p className="mt-0.5 font-display text-base font-black text-slate-900">
                {overview.summary.totalDeductedForBookings} dus
              </p>
              <p className="text-[11px] text-slate-500">
                {overview.summary.totalShortfallCartons > 0
                  ? `${overview.summary.totalShortfallCartons} dus belum terpotong`
                  : 'Semua jatah tercukupi'}
              </p>
            </div>
          </div>
        </div>

        {/* Form Tambah / Penyesuaian Manual Stok Dus */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Tambah atau Sesuaikan Stok Air (Dus)
              </h2>
              <p className="text-xs text-slate-500">
                Catat setiap dus air baru yang masuk ke gudang/kasir agar potongan otomatis booking
                selalu akurat.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={localState.currentCartons <= 0 || isFutureDate}
              className="border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
              onClick={() => setReduceDialogOpen(true)}
            >
              <ArrowDownCircle className="mr-1 h-3.5 w-3.5" />
              Kurangi Manual
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={localState.currentCartons <= 0 || isFutureDate}
              className="border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
              onClick={() => {
                setResetNotes('');
                setResetDialogOpen(true);
              }}
            >
              <RotateCcw className="mr-1 h-3.5 w-3.5" />
              Reset ke 0
            </Button>
          </div>

          <form onSubmit={handleAddCartons} className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="water-add-qty">Jumlah Dus Masuk *</FieldLabel>
                <Input
                  id="water-add-qty"
                  type="number"
                  min={1}
                  step={1}
                  required
                  disabled={isFutureDate}
                  value={addQty}
                  onChange={(e) => setAddQty(e.target.value)}
                  placeholder="Contoh: 20"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="water-add-notes">Catatan Restock (Opsional)</FieldLabel>
                <Input
                  id="water-add-notes"
                  disabled={isFutureDate}
                  value={addNotes}
                  onChange={(e) => setAddNotes(e.target.value)}
                  placeholder="Contoh: Kiriman agen pagi"
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Terakhir diperbarui: {formatJakartaDateTime(localState.updatedAt)}
              </p>
              <Button
                type="submit"
                disabled={isPending || isFutureDate}
                className="bg-emerald-600 font-bold text-white hover:bg-emerald-700"
              >
                <ArrowUpCircle className="mr-1.5 h-4 w-4" />
                {isPending ? 'Menyimpan...' : 'Tambah Stok Air Masuk'}
              </Button>
            </div>
          </form>
        </div>
      </div>

      {/* Rekap Harian Stok Air per Dus (7 Hari Terakhir) */}
      {(overview.dailyRecap?.length ?? 0) > 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-sky-600" />
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Laporan Stok Air Harian (7 Hari Terakhir)
                </h2>
                <p className="text-xs text-slate-500">
                  Menampilkan posisi stok awal, dus masuk, pemakaian keluar, dan sisa akhir setiap
                  harinya — baik ada pengurangan maupun tidak ada mutasi.
                </p>
              </div>
            </div>
            <Badge variant="outline" className="border-slate-200 bg-slate-50">
              s.d. {formattedSelectedDate}
            </Badge>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/80">
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Stok Awal</TableHead>
                  <TableHead>Dus Masuk</TableHead>
                  <TableHead>Keluar Booking</TableHead>
                  <TableHead>Keluar Manual</TableHead>
                  <TableHead>Stok Akhir</TableHead>
                  <TableHead>Aktivitas</TableHead>
                  <TableHead className="text-right">Lihat Hari</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {overview.dailyRecap!.map((row) => {
                  const isActiveRow = row.date === selectedDate;
                  const hasActivity = row.inCartons > 0 || row.totalOutCartons > 0;
                  return (
                    <TableRow
                      key={row.date}
                      className={isActiveRow ? 'bg-sky-50/70' : undefined}
                    >
                      <TableCell className="font-semibold text-slate-900">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{formatJakartaDate(`${row.date}T12:00:00+07:00`)}</span>
                          {row.date === todayDate ? (
                            <Badge className="bg-emerald-600 text-[10px] text-white">Hari Ini</Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs font-semibold text-slate-700">
                        {row.openingCartons} dus
                      </TableCell>
                      <TableCell className="font-mono text-xs font-bold text-emerald-700">
                        {row.inCartons > 0 ? `+${row.inCartons} dus` : '0 dus'}
                      </TableCell>
                      <TableCell className="font-mono text-xs font-bold text-sky-700">
                        {row.bookingDeductedCartons > 0
                          ? `-${row.bookingDeductedCartons} dus (${row.bookingsCount})`
                          : '0 dus'}
                      </TableCell>
                      <TableCell className="font-mono text-xs font-bold text-rose-700">
                        {row.manualOutCartons > 0 ? `-${row.manualOutCartons} dus` : '0 dus'}
                      </TableCell>
                      <TableCell className="font-mono text-xs font-extrabold text-slate-900">
                        {row.closingCartons} dus
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                            hasActivity
                              ? 'border-blue-200 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-slate-50 text-slate-500',
                          )}
                        >
                          {hasActivity ? 'Ada mutasi' : 'Tidak ada mutasi'}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant={isActiveRow ? 'default' : 'outline'}
                          onClick={() =>
                            router.push(`/admin/stok-air?date=${encodeURIComponent(row.date)}`)
                          }
                          className={isActiveRow ? 'bg-blue-600 text-white' : ''}
                        >
                          {isActiveRow ? 'Sedang Dibuka' : 'Lihat'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : null}

      {/* Monitoring Jatah Air per Booking */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Pemakaian Air per Booking ({formattedSelectedDate})
            </h2>
            <p className="text-xs text-slate-500">
              Otomatis berkurang 1 dus per jam bermain (1–3 dus per booking) saat pelunasan /
              check-in pada tanggal jadwal ini.
            </p>
          </div>
          <Badge variant="outline" className="border-slate-200 bg-slate-50">
            {overview.recentBookings.length} booking pada hari ini
          </Badge>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/80">
                <TableHead>Kode Booking</TableHead>
                <TableHead>Pelanggan</TableHead>
                <TableHead>Jadwal &amp; Durasi</TableHead>
                <TableHead>Status Booking &amp; Bayar</TableHead>
                <TableHead>Status Stok Air</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {overview.recentBookings.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-sm text-slate-500">
                    Belum ada booking aktif atau terbaru untuk dipantau alokasi airnya.
                  </TableCell>
                </TableRow>
              ) : (
                overview.recentBookings.map((b) => (
                  <TableRow key={b.bookingId}>
                    <TableCell>
                      <Link
                        href={`/admin/booking/${encodeURIComponent(b.bookingCode)}`}
                        className="font-mono text-sm font-bold text-blue-700 hover:underline"
                      >
                        {b.bookingCode}
                      </Link>
                    </TableCell>
                    <TableCell className="font-semibold text-slate-900">{b.customerName}</TableCell>
                    <TableCell className="text-xs text-slate-600">
                      <p>{formatJakartaSchedule(b.startAt, b.endAt)}</p>
                      <p className="mt-0.5 font-semibold text-sky-700">
                        {b.bookingHours} jam &rarr; {b.requiredCartons} dus air
                      </p>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <BookingStatusBadge status={b.status} />
                        <PaymentStatusBadge status={b.paymentStatus} />
                      </div>
                    </TableCell>
                    <TableCell>
                      {b.deducted ? (
                        b.shortfallCartons > 0 ? (
                          <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                            Terpotong {b.actualCartons} dus · Kurang {b.shortfallCartons} dus
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                            Terpotong {b.actualCartons} dus (
                            {b.triggerEvent === 'PAID' ? 'Saat Pelunasan' : 'Saat Check-in'})
                          </span>
                        )
                      ) : (
                        <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          Menunggu Pelunasan / Check-in
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Riwayat Mutasi Stok Air per Dus */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-slate-900">
            Riwayat Pergerakan Stok Air ({formattedSelectedDate})
          </h2>
          <Badge variant="outline" className="border-slate-200 bg-slate-50">
            {overview.movements.length} mutasi pada hari ini
          </Badge>
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/80">
                <TableHead>Waktu</TableHead>
                <TableHead>Aktivitas</TableHead>
                <TableHead>Kode Booking</TableHead>
                <TableHead>Jumlah</TableHead>
                <TableHead>Perubahan Stok</TableHead>
                <TableHead>Catatan</TableHead>
                <TableHead>Petugas</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {overview.movements.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-sm text-slate-500">
                    Belum ada riwayat pergerakan stok air dus.
                  </TableCell>
                </TableRow>
              ) : (
                overview.movements.map((mov) => (
                  <TableRow key={mov.id}>
                    <TableCell className="whitespace-nowrap text-xs text-slate-600">
                      {formatJakartaDateTime(mov.createdAt)}
                    </TableCell>
                    <TableCell>
                      {mov.movementType === 'IN' ? (
                        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                          Dus Masuk
                        </span>
                      ) : mov.movementType === 'BOOKING_DEDUCTION' ? (
                        <span className="inline-flex rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-bold text-sky-700">
                          Otomatis Booking ({mov.triggerEvent === 'PAID' ? 'Lunas' : 'Check-in'})
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-700">
                          Kurang Manual
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs font-bold text-slate-800">
                      {mov.bookingCode ? (
                        <Link
                          href={`/admin/booking/${encodeURIComponent(mov.bookingCode)}`}
                          className="text-blue-700 hover:underline"
                        >
                          {mov.bookingCode}
                        </Link>
                      ) : (
                        '-'
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-sm font-bold">
                      {mov.movementType === 'IN' ? '+' : '-'}
                      {mov.actualCartons} dus
                      {mov.shortfallCartons > 0 ? (
                        <span className="block text-[11px] font-semibold text-amber-700">
                          (jatah {mov.requestedCartons} dus)
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-slate-600">
                      {mov.stockBefore} &rarr; {mov.stockAfter} dus
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">{mov.notes || '-'}</TableCell>
                    <TableCell className="text-xs text-slate-600">
                      {mov.createdByName ||
                        (mov.movementType === 'BOOKING_DEDUCTION' ? 'Sistem' : 'Admin')}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Dialog Pengurangan Manual */}
      <Dialog open={reduceDialogOpen} onOpenChange={setReduceDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Kurangi Stok Air Secara Manual</DialogTitle>
            <DialogDescription>
              Stok tersedia saat ini {localState.currentCartons} dus. Gunakan untuk dus rusak atau
              penyesuaian stok fisik.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReduceCartons} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="water-reduce-qty">Jumlah Dus Keluar *</FieldLabel>
              <Input
                id="water-reduce-qty"
                type="number"
                min={1}
                max={localState.currentCartons}
                step={1}
                required
                value={reduceQty}
                onChange={(e) => setReduceQty(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="water-reduce-notes">Alasan / Catatan *</FieldLabel>
              <Input
                id="water-reduce-notes"
                required
                value={reduceNotes}
                onChange={(e) => setReduceNotes(e.target.value)}
                placeholder="Contoh: Kemasan dus rusak / bocor"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setReduceDialogOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={isPending} className="bg-rose-600 text-white">
                {isPending ? 'Memproses...' : 'Kurangi Stok'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Pengaturan Label & Batas Peringatan */}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Pengaturan Stok Air Booking</DialogTitle>
            <DialogDescription>
              Sesuaikan label produk air minum per dus dan batas pengingat stok menipis.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdateSettings} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="water-setting-name">Nama / Label Air Dus *</FieldLabel>
              <Input
                id="water-setting-name"
                required
                value={itemNameInput}
                onChange={(e) => setItemNameInput(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="water-setting-min">
                Batas Pengingat Stok Menipis (dus)
              </FieldLabel>
              <Input
                id="water-setting-min"
                type="number"
                min={0}
                step={1}
                required
                value={minAlertInput}
                onChange={(e) => setMinAlertInput(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setSettingsOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={isPending} className="bg-blue-600 text-white">
                {isPending ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Reset Stok Air ke 0 */}
      <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset Stok Air ke 0 Dus?</DialogTitle>
            <DialogDescription>
              Stok &quot;{localState.itemName}&quot; saat ini berjumlah {localState.currentCartons}{' '}
              dus dan akan dikembalikan menjadi 0 dus agar pencatatan dapat dimulai ulang dari 0.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResetWaterStock} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="water-reset-notes">Catatan Reset (Opsional)</FieldLabel>
              <Input
                id="water-reset-notes"
                value={resetNotes}
                onChange={(e) => setResetNotes(e.target.value)}
                placeholder="Contoh: Stok opname / reset mulai dari 0"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setResetDialogOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                className="bg-amber-600 text-white hover:bg-amber-700"
              >
                {isPending ? 'Mereset...' : 'Ya, Reset ke 0'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
