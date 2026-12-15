'use client';

import { useActionState, useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  History,
  Search,
  Shield,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatIdr, formatJakartaDateTime, formatJakartaSchedule } from '@/lib/format';
import { NO_REFEREE_VALUE } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { updateBookingRefereeAction, type AdminActionState } from '@/modules/admin/actions';
import { recordFieldMaintenanceAction } from '@/modules/admin/operations-actions';
import { computeRefereeFee, REFEREE_FEE_PER_HOUR } from '@/modules/admin/operations-constants';
import type {
  FieldAndRefereeOverview,
  MaintenanceStatusLevel,
} from '@/modules/admin/operations-service';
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
import { BookingStatusBadge } from '@/components/ui/status-badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export function formatHoursText(hours: number): string {
  const clean = Math.round(hours * 100) / 100;
  return Number.isInteger(clean) ? String(clean) : String(clean).replace('.', ',');
}

function getMaintenanceVisuals(status: MaintenanceStatusLevel) {
  if (status === 'OVERDUE') {
    return {
      badgeClass: 'border-rose-300 bg-rose-100 text-rose-800',
      boxClass: 'border-rose-300 bg-rose-50/80 text-rose-950',
      barClass: 'bg-rose-600',
      accentBorder: 'border-t-rose-600',
      iconBg: 'bg-rose-100 text-rose-700',
    };
  }
  if (status === 'DUE_SOON') {
    return {
      badgeClass: 'border-amber-300 bg-amber-100 text-amber-900',
      boxClass: 'border-amber-300 bg-amber-50/80 text-amber-950',
      barClass: 'bg-amber-500',
      accentBorder: 'border-t-amber-500',
      iconBg: 'bg-amber-100 text-amber-700',
    };
  }
  return {
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    boxClass: 'border-blue-100 bg-blue-50/60 text-slate-800',
    barClass: 'bg-blue-600',
    accentBorder: 'border-t-emerald-600',
    iconBg: 'bg-emerald-50 text-emerald-700',
  };
}

export function FieldOperationsCompactStrip({
  overview,
  role,
}: {
  overview: FieldAndRefereeOverview;
  role: 'admin' | 'owner';
}) {
  const { fieldMaintenance, referees, refereeSummary } = overview;
  const visuals = getMaintenanceVisuals(fieldMaintenance.status);
  const topReferees = referees.slice(0, 4);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Ringkasan Pemakaian Lapangan & Status Maintenance 75-100 Jam */}
      <div
        className={cn(
          'rounded-2xl border border-slate-200 border-t-4 bg-white p-5 shadow-sm',
          visuals.accentBorder,
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                visuals.iconBg,
              )}
            >
              {fieldMaintenance.needsMaintenance ? (
                <AlertTriangle className="size-5" />
              ) : (
                <Wrench className="size-5" />
              )}
            </span>
            <div>
              <h3 className="font-display text-base font-extrabold text-slate-900">
                Pemakaian Lapangan &amp; Maintenance
              </h3>
              <p className="text-xs text-slate-500">
                Ambang perawatan berkala: minimal 75 jam – 100 jam pemakaian
              </p>
            </div>
          </div>
          <span
            className={cn(
              'rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
              visuals.badgeClass,
            )}
          >
            {fieldMaintenance.statusLabel}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <p className="text-[11px] font-medium text-slate-500">Hari Ini</p>
            <p className="mt-0.5 font-display text-lg font-extrabold text-slate-900">
              {formatHoursText(fieldMaintenance.todayUsedHours)} jam
            </p>
            {fieldMaintenance.todayScheduledHours > 0 ? (
              <p className="text-[10px] text-slate-500">
                +{formatHoursText(fieldMaintenance.todayScheduledHours)} jam terjadwal
              </p>
            ) : (
              <p className="text-[10px] text-slate-500">Jam aktual main</p>
            )}
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <p className="text-[11px] font-medium text-slate-500">Siklus Saat Ini</p>
            <p className="mt-0.5 font-display text-lg font-extrabold text-slate-900">
              {formatHoursText(fieldMaintenance.cycleHours)} / 100 jam
            </p>
            <p className="text-[10px] text-slate-500">
              {fieldMaintenance.cycleMatchCount} pertandingan
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <p className="text-[11px] font-medium text-slate-500">Bulan Ini</p>
            <p className="mt-0.5 font-display text-lg font-extrabold text-slate-900">
              {formatHoursText(fieldMaintenance.monthUsedHours)} jam
            </p>
            <p className="text-[10px] text-slate-500">Total pemakaian</p>
          </div>
        </div>

        {/* Progress Bar dengan penanda 75 jam */}
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
            <span>Progres Menuju Maintenance (75–100 jam)</span>
            <span>{fieldMaintenance.progressToMaxPercent}% dari 100 jam</span>
          </div>
          <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={cn('h-full rounded-full transition-all duration-500', visuals.barClass)}
              style={{ width: `${fieldMaintenance.progressToMaxPercent}%` }}
            />
            <div
              aria-hidden="true"
              title="Batas minimal maintenance: 75 jam"
              className="absolute inset-y-0 left-[75%] w-0.5 bg-slate-800/50"
            />
          </div>
          <p className={cn('rounded-xl border px-3 py-2 text-xs', visuals.boxClass)}>
            {fieldMaintenance.statusDescription}
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <span className="text-[11px] text-slate-500">
            {fieldMaintenance.lastMaintenance
              ? `Maintenance terakhir: ${formatJakartaDateTime(fieldMaintenance.lastMaintenance.performedAt)}`
              : 'Belum ada catatan pemeliharaan sebelumnya'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/admin/operations/export?type=maintenance&from=${encodeURIComponent(overview.fromDate)}&to=${encodeURIComponent(overview.toDate)}`}
              className={buttonVariants({
                size: 'xs',
                className: 'bg-rose-600 text-white hover:bg-rose-700',
              })}
            >
              <FileText className="mr-1 size-3.5" />
              Ekspor PDF
            </a>
            <Link
              href="/admin/pemeliharaan"
              className={buttonVariants({
                variant: fieldMaintenance.needsMaintenance ? 'default' : 'outline',
                size: 'xs',
              })}
            >
              {fieldMaintenance.needsMaintenance
                ? 'Catat / Kelola Maintenance'
                : 'Detail Harian & Maintenance'}
              <ArrowRight className="ml-1 size-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* Ringkasan Jam Kerja Wasit */}
      <div className="rounded-2xl border border-slate-200 border-t-4 border-t-blue-600 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Users className="size-5" />
            </span>
            <div>
              <h3 className="font-display text-base font-extrabold text-slate-900">
                Jam Kerja &amp; Upah Wasit
              </h3>
              <p className="text-xs text-slate-500">
                Tarif {formatIdr(refereeSummary.feePerHour ?? REFEREE_FEE_PER_HOUR)} / jam
                (check-in / selesai)
              </p>
            </div>
          </div>
          <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
            {refereeSummary.totalReferees} Wasit Aktif
          </span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <p className="text-[11px] font-medium text-slate-500">Hari Ini</p>
            <p className="mt-0.5 font-display text-lg font-extrabold text-slate-900">
              {formatHoursText(refereeSummary.todayHours)} jam
            </p>
            <p className="text-[10px] font-semibold text-emerald-700">
              {formatIdr(refereeSummary.todayFee ?? computeRefereeFee(refereeSummary.todayHours))} ·{' '}
              {refereeSummary.todayMatches} laga
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <p className="text-[11px] font-medium text-slate-500">Bulan Ini</p>
            <p className="mt-0.5 font-display text-lg font-extrabold text-slate-900">
              {formatHoursText(refereeSummary.monthHours)} jam
            </p>
            <p className="text-[10px] font-semibold text-emerald-700">
              {formatIdr(refereeSummary.monthFee ?? computeRefereeFee(refereeSummary.monthHours))} ·{' '}
              {refereeSummary.monthMatches} laga
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
            <p className="text-[11px] font-medium text-slate-500">Belum Ada Wasit</p>
            <p
              className={cn(
                'mt-0.5 font-display text-lg font-extrabold',
                refereeSummary.unassignedCount > 0 ? 'text-amber-700' : 'text-emerald-700',
              )}
            >
              {refereeSummary.unassignedCount}
            </p>
            <p className="text-[10px] text-slate-500">Laga belum terisi</p>
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {topReferees.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-4 text-center text-xs text-slate-500">
              Belum ada data wasit tercatat.{' '}
              {role === 'admin'
                ? 'Isi nama wasit saat konfirmasi check-in pertandingan.'
                : 'Nama wasit tercatat otomatis saat admin melakukan check-in.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/50">
              {topReferees.map((ref) => (
                <div
                  key={ref.key}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-900">{ref.refereeName}</p>
                    <p className="text-[11px] text-slate-500">
                      Hari ini: {formatHoursText(ref.todayHours)} jam ({ref.todayMatches} laga)
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-extrabold text-blue-700">
                      {formatHoursText(ref.totalHours)} jam ·{' '}
                      <span className="text-emerald-700">
                        {formatIdr(ref.totalFee ?? computeRefereeFee(ref.totalHours))}
                      </span>
                    </p>
                    <p className="text-[10px] text-slate-500">{ref.totalMatches} laga total</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <span className="text-[11px] text-slate-500">
            Total tercatat: {formatHoursText(refereeSummary.totalHoursAllTime)} jam (
            {formatIdr(
              refereeSummary.totalFeeAllTime ?? computeRefereeFee(refereeSummary.totalHoursAllTime),
            )}{' '}
            · {refereeSummary.totalMatchesAllTime} laga)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/admin/operations/export?type=referee&from=${encodeURIComponent(overview.fromDate)}&to=${encodeURIComponent(overview.toDate)}`}
              className={buttonVariants({
                size: 'xs',
                className: 'bg-rose-600 text-white hover:bg-rose-700',
              })}
            >
              <FileText className="mr-1 size-3.5" />
              Ekspor PDF
            </a>
            <Link
              href="/admin/wasit"
              className={buttonVariants({ variant: 'outline', size: 'xs' })}
            >
              Lihat Semua Wasit
              <ArrowRight className="ml-1 size-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function UnassignedBookingAssignRow({
  item,
  suggestions,
  onAssigned,
}: {
  item: FieldAndRefereeOverview['unassignedBookings'][number];
  suggestions: string[];
  onAssigned: () => void;
}) {
  const [name, setName] = useState('');
  const [state, action, pending] = useActionState<AdminActionState | undefined, FormData>(
    updateBookingRefereeAction,
    undefined,
  );

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(state.message ?? 'Nama wasit berhasil disimpan.');
      onAssigned();
    } else if (state.error) {
      toast.error(state.error);
    }
  }, [state, onAssigned]);

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-amber-200 bg-white p-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-0.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-bold text-slate-900">{item.bookingCode}</span>
          <BookingStatusBadge status={item.status} />
          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
            {formatHoursText(item.hours)} jam
          </span>
        </div>
        <p className="font-semibold text-slate-800">{item.customerName}</p>
        <p className="text-slate-500">{formatJakartaSchedule(item.startAt, item.endAt)}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <form action={action} className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input type="hidden" name="bookingCode" value={item.bookingCode} />
          <div className="w-full sm:w-52">
            <Input
              name="refereeName"
              list={`unassigned-ref-${item.bookingId}`}
              placeholder="Ketik nama wasit..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            {suggestions.length > 0 ? (
              <datalist id={`unassigned-ref-${item.bookingId}`}>
                {suggestions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            ) : null}
          </div>
          <Button type="submit" size="sm" disabled={pending || name.trim().length < 2}>
            {pending ? 'Menyimpan...' : 'Simpan Wasit'}
          </Button>
        </form>
        <form action={action}>
          <input type="hidden" name="bookingCode" value={item.bookingCode} />
          <input type="hidden" name="refereeName" value={NO_REFEREE_VALUE} />
          <Button type="submit" size="sm" variant="outline" disabled={pending}>
            Tidak Pakai Wasit
          </Button>
        </form>
      </div>
    </div>
  );
}

function DateRangeFilterBar({
  fromDate,
  toDate,
  summaryText,
  fromId,
  toId,
}: {
  fromDate: string;
  toDate: string;
  summaryText: string;
  fromId: string;
  toId: string;
}) {
  return (
    <form
      method="get"
      className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <div>
        <Field>
          <FieldLabel htmlFor={fromId}>Dari Tanggal</FieldLabel>
          <Input id={fromId} name="from" type="date" defaultValue={fromDate} />
        </Field>
      </div>
      <div>
        <Field>
          <FieldLabel htmlFor={toId}>Sampai Tanggal</FieldLabel>
          <Input id={toId} name="to" type="date" defaultValue={toDate} />
        </Field>
      </div>
      <Button type="submit" variant="outline">
        Terapkan Rentang Tanggal
      </Button>
      <span className="ml-auto text-xs text-slate-500">{summaryText}</span>
    </form>
  );
}

export function FieldMaintenancePanel({
  overview: initialOverview,
  fromDate,
  toDate,
}: {
  overview: FieldAndRefereeOverview;
  fromDate: string;
  toDate: string;
}) {
  const router = useRouter();
  const [recordedOverview, setRecordedOverview] = useState<{
    base: FieldAndRefereeOverview;
    next: FieldAndRefereeOverview;
  } | null>(null);
  const [maintenanceModalOpen, setMaintenanceModalOpen] = useState(false);
  const [maintenanceNotes, setMaintenanceNotes] = useState('');
  const [isMaintenancePending, startMaintenanceTransition] = useTransition();

  const overview =
    recordedOverview && recordedOverview.base === initialOverview
      ? recordedOverview.next
      : initialOverview;

  const { fieldMaintenance, dailyUsage } = overview;
  const visuals = getMaintenanceVisuals(fieldMaintenance.status);

  function handleRecordMaintenance() {
    startMaintenanceTransition(async () => {
      const res = await recordFieldMaintenanceAction({
        notes: maintenanceNotes.trim() || undefined,
      });
      if (!res.ok) {
        toast.error(res.error ?? 'Gagal mencatat pemeliharaan lapangan.');
        return;
      }
      if (res.data) {
        setRecordedOverview({ base: initialOverview, next: res.data.overview });
      }
      setMaintenanceNotes('');
      setMaintenanceModalOpen(false);
      toast.success(res.message ?? 'Pemeliharaan lapangan berhasil dicatat.');
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <div
        className={cn(
          'rounded-2xl border border-slate-200 border-t-4 bg-white p-6 shadow-sm',
          visuals.accentBorder,
        )}
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-lg font-extrabold text-slate-900">
                Pemakaian Lapangan &amp; Jadwal Pemeliharaan (75–100 Jam)
              </h2>
              <span
                className={cn(
                  'rounded-full border px-3 py-0.5 text-xs font-bold',
                  visuals.badgeClass,
                )}
              >
                {fieldMaintenance.statusLabel}
              </span>
            </div>
            <p className="text-sm text-slate-600">
              Pantau berapa jam lapangan terpakai per hari dan akumulasi sejak pemeliharaan
              terakhir. Ketika menyentuh rentang <strong>75 – 100 jam</strong>, lapangan perlu
              menjalani pemeliharaan/maintenance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={`/api/admin/operations/export?type=maintenance&from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}`}
              className={buttonVariants({
                size: 'sm',
                className: 'bg-rose-600 text-white hover:bg-rose-700',
              })}
            >
              <FileText className="mr-1.5 size-4" />
              Ekspor PDF
            </a>
            <Button
              type="button"
              onClick={() => setMaintenanceModalOpen(true)}
              variant={fieldMaintenance.needsMaintenance ? 'default' : 'outline'}
              className="shrink-0"
            >
              <Wrench className="mr-1.5 size-4" />
              Catat Pemeliharaan Selesai
            </Button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Jam Siklus Ini</span>
              <Wrench className="size-4 text-slate-400" />
            </div>
            <p className="mt-1.5 font-display text-2xl font-black text-slate-900">
              {formatHoursText(fieldMaintenance.cycleHours)} jam
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Dari target 75–100 jam ({fieldMaintenance.cycleMatchCount} pertandingan)
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Dipakai Hari Ini</span>
              <Clock className="size-4 text-blue-500" />
            </div>
            <p className="mt-1.5 font-display text-2xl font-black text-slate-900">
              {formatHoursText(fieldMaintenance.todayUsedHours)} jam
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Terjadwal hari ini: {formatHoursText(fieldMaintenance.todayTotalBookedHours)} jam
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Bulan Ini</span>
              <CalendarDays className="size-4 text-emerald-600" />
            </div>
            <p className="mt-1.5 font-display text-2xl font-black text-slate-900">
              {formatHoursText(fieldMaintenance.monthUsedHours)} jam
            </p>
            <p className="mt-1 text-xs text-slate-500">Akumulasi bulan berjalan</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Total Sejak Awal</span>
              <History className="size-4 text-slate-400" />
            </div>
            <p className="mt-1.5 font-display text-2xl font-black text-slate-900">
              {formatHoursText(fieldMaintenance.totalLifetimeUsedHours)} jam
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {fieldMaintenance.logs.length} kali pemeliharaan tercatat
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-700">
            <span>Indikator Ambang Batas Maintenance</span>
            <span>{formatHoursText(fieldMaintenance.cycleHours)} / 100 jam (Minimal 75 jam)</span>
          </div>
          <div className="relative h-4 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={cn('h-full rounded-full transition-all duration-500', visuals.barClass)}
              style={{ width: `${fieldMaintenance.progressToMaxPercent}%` }}
            />
            <div
              aria-hidden="true"
              title="Ambang minimal maintenance: 75 jam"
              className="absolute inset-y-0 left-[75%] w-0.5 bg-slate-900/60"
            />
          </div>
          <div className="flex justify-between text-[11px] font-medium text-slate-500">
            <span>0 jam</span>
            <span>75 jam (Mulai Maintenance)</span>
            <span>100 jam (Batas Maksimal)</span>
          </div>
          <div className={cn('rounded-xl border p-3.5 text-xs', visuals.boxClass)}>
            <div className="flex items-start gap-2">
              {fieldMaintenance.needsMaintenance ? (
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
              )}
              <p>{fieldMaintenance.statusDescription}</p>
            </div>
          </div>
        </div>
      </div>

      <DateRangeFilterBar
        fromId="opsFromDate"
        toId="opsToDate"
        fromDate={fromDate}
        toDate={toDate}
        summaryText={`Menampilkan ${dailyUsage.length} hari (${fromDate} s/d ${toDate})`}
      />

      {/* Tabel Pemakaian Lapangan Per Hari + Riwayat Maintenance */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
          <div className="border-b border-slate-100 px-5 py-4">
            <h3 className="font-display text-base font-extrabold text-slate-900">
              Pemakaian Lapangan Per Hari
            </h3>
            <p className="text-xs text-slate-500">
              Rincian jam lapangan terpakai setiap hari (check-in / selesai) serta jadwal
              terkonfirmasi.
            </p>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tanggal</TableHead>
                <TableHead className="text-right">Pertandingan</TableHead>
                <TableHead className="text-right">Jam Terpakai</TableHead>
                <TableHead className="text-right">Jam Terjadwal</TableHead>
                <TableHead className="text-right">Total Jam Booking</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dailyUsage.map((row) => (
                <TableRow key={row.date}>
                  <TableCell>
                    <p className="font-semibold text-slate-900">{row.dayLabel}</p>
                    <p className="font-mono text-[11px] text-slate-500">{row.date}</p>
                  </TableCell>
                  <TableCell className="text-right text-xs text-slate-700">
                    {row.matchCount} laga
                  </TableCell>
                  <TableCell className="text-right font-bold text-slate-900">
                    {formatHoursText(row.playedHours)} jam
                  </TableCell>
                  <TableCell className="text-right text-xs text-slate-600">
                    {formatHoursText(row.scheduledHours)} jam
                  </TableCell>
                  <TableCell className="text-right font-semibold text-blue-700">
                    {formatHoursText(row.totalBookedHours)} jam
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="font-display text-base font-extrabold text-slate-900">
            Riwayat Pemeliharaan
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Setiap maintenance yang dicatat mereset perhitungan jam siklus berikutnya.
          </p>
          <div className="mt-4 space-y-3">
            {fieldMaintenance.logs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                Belum ada riwayat pemeliharaan lapangan yang dicatat.
              </div>
            ) : (
              fieldMaintenance.logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {formatJakartaDateTime(log.performedAt)}
                    </span>
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 font-bold text-blue-800">
                      {formatHoursText(log.hoursAtMaintenance)} jam
                    </span>
                  </div>
                  {log.performedByName ? (
                    <p className="mt-1 text-slate-600">Dicatat oleh: {log.performedByName}</p>
                  ) : null}
                  {log.notes ? <p className="mt-1 text-slate-700">Catatan: {log.notes}</p> : null}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Dialog Konfirmasi Catat Pemeliharaan Lapangan */}
      <Dialog open={maintenanceModalOpen} onOpenChange={setMaintenanceModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Catat Pemeliharaan Lapangan Selesai?</DialogTitle>
            <DialogDescription>
              Pemakaian siklus saat ini tercatat{' '}
              <strong>{formatHoursText(fieldMaintenance.cycleHours)} jam</strong>. Mencatat
              pemeliharaan akan menyimpan riwayat perawatan dan mereset hitungan siklus berikutnya
              ke 0 jam.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Field>
              <FieldLabel htmlFor="maintenanceNotes">Catatan Pemeliharaan (opsional)</FieldLabel>
              <Input
                id="maintenanceNotes"
                maxLength={500}
                placeholder="Contoh: Sikat rumput sintetis, tambah rubber infill, cek gawang"
                value={maintenanceNotes}
                onChange={(e) => setMaintenanceNotes(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setMaintenanceModalOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="button"
                disabled={isMaintenancePending}
                onClick={handleRecordMaintenance}
              >
                {isMaintenancePending ? 'Menyimpan...' : 'Ya, Simpan Pemeliharaan'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function RefereeWorkloadPanel({
  overview,
  fromDate,
  toDate,
  todayDate,
}: {
  overview: FieldAndRefereeOverview;
  fromDate: string;
  toDate: string;
  todayDate?: string;
}) {
  const router = useRouter();
  const [refSearch, setRefSearch] = useState('');
  const [expandedRefereeKey, setExpandedRefereeKey] = useState<string | null>(null);

  const { referees, knownReferees, refereeSummary, unassignedBookings } = overview;
  const effectiveToday = todayDate ?? toDate;
  const isDailyFilter = fromDate === toDate;
  const isTodayDailyFilter = isDailyFilter && fromDate === effectiveToday;
  const dailyDateValue = isDailyFilter ? fromDate : effectiveToday;
  const filterSummaryText = isDailyFilter
    ? isTodayDailyFilter
      ? `Filter Harian (Hari Ini): ${fromDate}`
      : `Filter Harian: ${fromDate}`
    : `Periode dipilih: ${fromDate} s/d ${toDate}`;

  const filteredReferees = referees.filter((r) => {
    const q = refSearch.trim().toLowerCase();
    if (!q) return true;
    return r.refereeName.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        {/* Filter Harian (Per Hari Ini / Pilih Tanggal Harian) */}
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 pb-3">
          <form method="get" className="flex flex-wrap items-end gap-2.5">
            <div>
              <Field>
                <FieldLabel htmlFor="refDailyDate">Filter Harian (Per Tanggal)</FieldLabel>
                <Input
                  id="refDailyDate"
                  name="date"
                  type="date"
                  defaultValue={dailyDateValue}
                  key={`daily-${dailyDateValue}`}
                />
              </Field>
            </div>
            <Button type="submit" variant={isDailyFilter ? 'default' : 'outline'}>
              <CalendarDays className="mr-1.5 size-4" />
              Terapkan Harian
            </Button>
            <Link
              href={`/admin/wasit?date=${encodeURIComponent(effectiveToday)}`}
              className={buttonVariants({
                variant: isTodayDailyFilter ? 'default' : 'outline',
                className: isTodayDailyFilter
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100',
              })}
            >
              Hari Ini ({effectiveToday})
            </Link>
            <Link
              href="/admin/wasit"
              className={buttonVariants({
                variant: !isDailyFilter ? 'secondary' : 'ghost',
                size: 'sm',
              })}
            >
              30 Hari Terakhir
            </Link>
          </form>

          <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">
            {filterSummaryText}
          </span>
        </div>

        {/* Filter Rentang Tanggal */}
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div>
            <Field>
              <FieldLabel htmlFor="refFromDate">Dari Tanggal</FieldLabel>
              <Input
                id="refFromDate"
                name="from"
                type="date"
                defaultValue={fromDate}
                key={`from-${fromDate}`}
              />
            </Field>
          </div>
          <div>
            <Field>
              <FieldLabel htmlFor="refToDate">Sampai Tanggal</FieldLabel>
              <Input
                id="refToDate"
                name="to"
                type="date"
                defaultValue={toDate}
                key={`to-${toDate}`}
              />
            </Field>
          </div>
          <Button type="submit" variant="outline">
            Terapkan Rentang Tanggal
          </Button>
        </form>
      </div>

      <div className="rounded-2xl border border-slate-200 border-t-4 border-t-blue-600 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-extrabold text-slate-900">
                Rekap Jam Kerja &amp; Upah Wasit
              </h2>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-extrabold text-emerald-800">
                Tarif {formatIdr(refereeSummary.feePerHour ?? REFEREE_FEE_PER_HOUR)} / jam
              </span>
            </div>
            <p className="text-sm text-slate-600">
              Menghitung total jam bertugas dan akumulasi fee wasit (Rp 30.000 per 1 jam) dari
              setiap booking yang sudah check-in maupun selesai bermain.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={refSearch}
                onChange={(e) => setRefSearch(e.target.value)}
                placeholder="Cari nama wasit..."
                className="pl-9"
              />
            </div>
            <a
              href={`/api/admin/operations/export?type=referee&from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}${refSearch.trim() ? `&q=${encodeURIComponent(refSearch.trim())}` : ''}`}
              className={buttonVariants({
                size: 'sm',
                className: 'bg-rose-600 text-white hover:bg-rose-700',
              })}
            >
              <FileText className="mr-1.5 size-4" />
              Ekspor PDF
            </a>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
            <p className="text-xs font-semibold text-slate-500">Jumlah Wasit &amp; Tarif</p>
            <p className="mt-1 font-display text-2xl font-black text-slate-900">
              {refereeSummary.totalReferees} Wasit
            </p>
            <p className="mt-0.5 text-xs font-semibold text-emerald-700">
              Fee {formatIdr(refereeSummary.feePerHour ?? REFEREE_FEE_PER_HOUR)} / jam
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
            <p className="text-xs font-semibold text-slate-500">Jam &amp; Upah Hari Ini</p>
            <p className="mt-1 font-display text-2xl font-black text-slate-900">
              {formatHoursText(refereeSummary.todayHours)} jam
            </p>
            <p className="mt-0.5 text-xs font-bold text-emerald-700">
              {formatIdr(refereeSummary.todayFee ?? computeRefereeFee(refereeSummary.todayHours))} ·{' '}
              <span className="font-normal text-slate-500">
                {refereeSummary.todayMatches} pertandingan
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
            <p className="text-xs font-semibold text-slate-500">Jam &amp; Upah Bulan Ini</p>
            <p className="mt-1 font-display text-2xl font-black text-slate-900">
              {formatHoursText(refereeSummary.monthHours)} jam
            </p>
            <p className="mt-0.5 text-xs font-bold text-emerald-700">
              {formatIdr(refereeSummary.monthFee ?? computeRefereeFee(refereeSummary.monthHours))} ·{' '}
              <span className="font-normal text-slate-500">
                {refereeSummary.monthMatches} pertandingan
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
            <p className="text-xs font-semibold text-slate-600">Total Jam &amp; Upah Keseluruhan</p>
            <p className="mt-1 font-display text-2xl font-black text-emerald-700">
              {formatIdr(
                refereeSummary.totalFeeAllTime ??
                  computeRefereeFee(refereeSummary.totalHoursAllTime),
              )}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              {formatHoursText(refereeSummary.totalHoursAllTime)} jam &middot;{' '}
              {refereeSummary.totalMatchesAllTime} pertandingan
            </p>
          </div>
        </div>

        <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nama Wasit</TableHead>
                <TableHead className="text-right">Hari Ini</TableHead>
                <TableHead className="text-right">Bulan Ini</TableHead>
                <TableHead className="text-right">Periode Dipilih</TableHead>
                <TableHead className="text-right">Total Keseluruhan</TableHead>
                <TableHead className="text-right">Rincian</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredReferees.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-sm text-slate-500">
                    {refSearch
                      ? `Tidak ada wasit yang cocok dengan "${refSearch}".`
                      : 'Belum ada data jam kerja wasit. Isi nama wasit saat check-in booking.'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredReferees.map((ref) => {
                  const isExpanded = expandedRefereeKey === ref.key;
                  return (
                    <TableRow key={ref.key} className="align-top">
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                            <Shield className="size-4" />
                          </span>
                          <div>
                            <p className="font-bold text-slate-900">{ref.refereeName}</p>
                            <p className="text-[11px] text-slate-500">
                              Terakhir tugas:{' '}
                              {ref.lastMatchAt ? formatJakartaDateTime(ref.lastMatchAt) : '-'}
                            </p>
                          </div>
                        </div>

                        {isExpanded && ref.matches.length > 0 ? (
                          <div className="mt-3 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                            <p className="font-bold text-slate-700">
                              Riwayat Pertandingan Dipimpin ({ref.matches.length} terbaru)
                            </p>
                            {ref.matches.map((m) => (
                              <div
                                key={m.bookingId}
                                className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-1.5"
                              >
                                <div>
                                  <span className="font-mono font-bold text-slate-900">
                                    {m.bookingCode}
                                  </span>{' '}
                                  · {m.customerName}
                                  <p className="text-[11px] text-slate-500">
                                    {formatJakartaSchedule(m.startAt, m.endAt)}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <BookingStatusBadge status={m.status} />
                                  <span className="font-bold text-blue-700">
                                    {formatHoursText(m.hours)} jam
                                  </span>
                                  <span className="font-mono font-bold text-emerald-700">
                                    {formatIdr(m.fee ?? computeRefereeFee(m.hours))}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right">
                        <p className="font-bold text-slate-900">
                          {formatHoursText(ref.todayHours)} jam
                        </p>
                        <p className="text-[11px] font-semibold text-emerald-700">
                          {formatIdr(ref.todayFee ?? computeRefereeFee(ref.todayHours))} ·{' '}
                          {ref.todayMatches} laga
                        </p>
                      </TableCell>
                      <TableCell className="text-right">
                        <p className="font-bold text-slate-900">
                          {formatHoursText(ref.monthHours)} jam
                        </p>
                        <p className="text-[11px] font-semibold text-emerald-700">
                          {formatIdr(ref.monthFee ?? computeRefereeFee(ref.monthHours))} ·{' '}
                          {ref.monthMatches} laga
                        </p>
                      </TableCell>
                      <TableCell className="text-right">
                        <p className="font-bold text-slate-900">
                          {formatHoursText(ref.periodHours)} jam
                        </p>
                        <p className="text-[11px] font-semibold text-emerald-700">
                          {formatIdr(ref.periodFee ?? computeRefereeFee(ref.periodHours))} ·{' '}
                          {ref.periodMatches} laga
                        </p>
                      </TableCell>
                      <TableCell className="text-right">
                        <p className="font-extrabold text-blue-700">
                          {formatHoursText(ref.totalHours)} jam
                        </p>
                        <p className="text-[11px] font-extrabold text-emerald-700">
                          {formatIdr(ref.totalFee ?? computeRefereeFee(ref.totalHours))}
                        </p>
                        <p className="text-[10px] text-slate-500">{ref.totalMatches} laga</p>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => setExpandedRefereeKey(isExpanded ? null : ref.key)}
                        >
                          {isExpanded ? (
                            <>
                              Tutup
                              <ChevronUp className="ml-1 size-3.5" />
                            </>
                          ) : (
                            <>
                              Lihat Laga
                              <ChevronDown className="ml-1 size-3.5" />
                            </>
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Laga Check-in/Selesai yang belum memiliki Nama Wasit */}
      {unassignedBookings.length > 0 ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-sm space-y-3">
          <div className="flex items-start gap-2.5">
            <UserCheck className="mt-0.5 size-5 shrink-0 text-amber-700" />
            <div>
              <h3 className="font-display text-base font-extrabold text-amber-950">
                Pertandingan Check-in / Selesai Belum Diisi Wasit ({unassignedBookings.length})
              </h3>
              <p className="text-xs text-amber-900">
                Lengkapi nama wasit untuk pertandingan berikut agar jam kerja wasit terhitung
                lengkap.
              </p>
            </div>
          </div>
          <div className="space-y-2.5">
            {unassignedBookings.map((item) => (
              <UnassignedBookingAssignRow
                key={item.bookingId}
                item={item}
                suggestions={knownReferees}
                onAssigned={() => router.refresh()}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
