'use client';

import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import {
  ArrowRight,
  Ban,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Lock,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  Sunrise,
  X,
} from 'lucide-react';
import { cn } from 'cn';
import {
  addIsoDays,
  extractBlackoutReason,
  formatClockRange,
  formatIdr,
  formatJakartaDate,
  isoToLocalDate,
  localDateToIso,
} from '@/lib/format';
import { calculateMinimumDp } from '@/modules/booking/pricing';
import type { DayScheduleResponse, ScheduleSlotItem } from '@/modules/booking/schedule';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

const SHORT_DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

type StatusFilter = 'all' | 'available' | 'peak';
type TimePeriodFilter = 'all' | 'morning' | 'afternoon' | 'night';

function buildDateStrip(
  todayIso: string,
  maxAdvanceDays: number,
): Array<{ iso: string; day: string; num: string; month: string; isWeekend: boolean }> {
  const [y, m, d] = todayIso.split('-').map(Number);
  const count = Math.min(maxAdvanceDays + 1, 60);
  const list: Array<{ iso: string; day: string; num: string; month: string; isWeekend: boolean }> =
    [];

  for (let i = 0; i < count; i += 1) {
    const dt = new Date(Date.UTC(y!, m! - 1, d! + i));
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    const dow = dt.getUTCDay();
    list.push({
      iso: `${yyyy}-${mm}-${dd}`,
      day: SHORT_DAYS[dow] ?? '',
      num: dd,
      month: SHORT_MONTHS[dt.getUTCMonth()] ?? '',
      isWeekend: dow === 0 || dow === 6,
    });
  }
  return list;
}

export function ScheduleExplorer({
  initialDate,
  todayIso,
  initialSchedule,
  isAuthenticated,
}: {
  initialDate: string;
  todayIso: string;
  initialSchedule: DayScheduleResponse;
  isAuthenticated: boolean;
}) {
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [selectedHours, setSelectedHours] = useState<number[]>([]);
  const [lateNightHours, setLateNightHours] = useState<1 | 2 | 3>(1);
  const [selectionWarning, setSelectionWarning] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [periodFilter, setPeriodFilter] = useState<TimePeriodFilter>('all');
  const [calendarOpen, setCalendarOpen] = useState(false);

  const dateStripRef = useRef<HTMLDivElement | null>(null);

  const { data: schedule, isFetching } = useQuery<DayScheduleResponse>({
    queryKey: ['public-schedule', selectedDate],
    queryFn: async () => {
      const res = await fetch(`/api/schedule?date=${encodeURIComponent(selectedDate)}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error('Gagal memuat jadwal');
      }
      return res.json() as Promise<DayScheduleResponse>;
    },
    initialData: selectedDate === initialSchedule.date ? initialSchedule : undefined,
    staleTime: 4_000,
    refetchInterval: 7_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchIntervalInBackground: false,
  });

  const activeSchedule = schedule ?? initialSchedule;
  const dateStrip = useMemo(
    () => buildDateStrip(todayIso, activeSchedule.maxAdvanceDays),
    [todayIso, activeSchedule.maxAdvanceDays],
  );

  // Sinkronkan bila slot yang sedang dipilih baru saja diambil oleh pengguna lain
  const validSelectedHours = useMemo(() => {
    const slotMap = new Map(activeSchedule.slots.map((s) => [s.hour, s]));
    const stillAvailable = selectedHours.every((h) => slotMap.get(h)?.status === 'AVAILABLE');
    return stillAvailable ? selectedHours : [];
  }, [activeSchedule.slots, selectedHours]);

  const selectNewDate = (dateIso: string, scrollIntoCenter = false) => {
    setSelectedDate(dateIso);
    setSelectedHours([]);
    setLateNightHours(1);
    setSelectionWarning(null);
    if (scrollIntoCenter) {
      requestAnimationFrame(() => {
        const btn = dateStripRef.current?.querySelector(`[data-date-iso="${dateIso}"]`);
        btn?.scrollIntoView({ inline: 'center', behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  const handleSlotClick = (slot: ScheduleSlotItem) => {
    if (slot.status !== 'AVAILABLE') return;
    setSelectionWarning(null);
    setLateNightHours(1);

    const current = validSelectedHours;
    if (current.length === 0) {
      setSelectedHours([slot.hour]);
      return;
    }

    const minH = current[0]!;
    const maxH = current[current.length - 1]!;

    if (current.includes(slot.hour)) {
      if (current.length === 1) {
        setSelectedHours([]);
        return;
      }
      if (slot.hour === minH) {
        setSelectedHours(current.slice(1));
        return;
      }
      if (slot.hour === maxH) {
        setSelectedHours(current.slice(0, -1));
        return;
      }
      setSelectedHours([slot.hour]);
      return;
    }

    if (slot.hour === maxH + 1 || slot.hour === minH - 1) {
      const next = [...current, slot.hour].sort((a, b) => a - b);
      if (next.length > activeSchedule.maxBookingHours) {
        setSelectionWarning(`Maksimal pemesanan ${activeSchedule.maxBookingHours} jam berurutan.`);
        return;
      }
      setSelectedHours(next);
      return;
    }

    setSelectedHours([slot.hour]);
  };

  const dayStats = useMemo(() => {
    const openable = activeSchedule.slots.filter((s) => s.status !== 'UNAVAILABLE');
    const available = activeSchedule.slots.filter((s) => s.status === 'AVAILABLE');
    const prices = available.map((s) => s.pricePerHour).filter((p): p is number => p !== null);
    const minPrice = prices.length > 0 ? Math.min(...prices) : null;
    const pct = openable.length > 0 ? Math.round((available.length / openable.length) * 100) : 0;
    return {
      availableCount: available.length,
      totalOpenCount: openable.length,
      minPrice,
      pct,
    };
  }, [activeSchedule.slots]);

  const filteredSlots = useMemo(() => {
    return activeSchedule.slots.filter((slot) => {
      if (statusFilter === 'available' && slot.status !== 'AVAILABLE') return false;
      if (statusFilter === 'peak' && !slot.isPeak) return false;
      if (periodFilter === 'morning' && slot.hour >= 12) return false;
      if (periodFilter === 'afternoon' && (slot.hour < 12 || slot.hour >= 18)) return false;
      if (periodFilter === 'night' && slot.hour < 18) return false;
      return true;
    });
  }, [activeSchedule.slots, statusFilter, periodFilter]);

  const slotGroups = useMemo(() => {
    const groups = [
      {
        id: 'morning',
        title: 'Sesi Pagi',
        rangeLabel: 'Sebelum 12:00 WIB',
        icon: Sunrise,
        slots: filteredSlots.filter((s) => s.hour < 12),
      },
      {
        id: 'afternoon',
        title: 'Sesi Siang & Sore',
        rangeLabel: '12:00 – 17:59 WIB',
        icon: Sun,
        slots: filteredSlots.filter((s) => s.hour >= 12 && s.hour < 18),
      },
      {
        id: 'night',
        title: 'Sesi Malam (Lampu Stadion)',
        rangeLabel: '18:00 WIB – Selesai',
        icon: Moon,
        slots: filteredSlots.filter((s) => s.hour >= 18),
      },
    ];
    return groups.filter((g) => g.slots.length > 0);
  }, [filteredSlots]);

  const selectedSlots = activeSchedule.slots.filter((s) => validSelectedHours.includes(s.hour));
  const isLateNight22Selected =
    selectedSlots.length === 1 &&
    selectedSlots[0]?.hour === 22 &&
    activeSchedule.maxBookingHours >= 2;
  const lateNightExtension = activeSchedule.lateNightExtension;
  const canBookLate2 =
    Boolean(lateNightExtension?.available) && activeSchedule.maxBookingHours >= 2;
  const canBookLate3 =
    canBookLate2 &&
    Boolean(lateNightExtension?.thirdHourAvailable) &&
    activeSchedule.maxBookingHours >= 3;
  const effectiveLateNightHours: 1 | 2 | 3 = !isLateNight22Selected
    ? 1
    : lateNightHours === 3 && canBookLate3
      ? 3
      : lateNightHours >= 2 && canBookLate2
        ? 2
        : 1;
  const effectiveHoursCount = isLateNight22Selected
    ? effectiveLateNightHours
    : selectedSlots.length;
  const totalAmount =
    selectedSlots.reduce((sum, s) => sum + (s.pricePerHour ?? 0), 0) +
    (effectiveLateNightHours >= 2 ? (lateNightExtension?.pricePerHour ?? 0) : 0) +
    (effectiveLateNightHours === 3 ? (lateNightExtension?.thirdHourPricePerHour ?? 0) : 0);
  const selectedHoursForDp =
    effectiveLateNightHours === 3
      ? [22, 23, 24]
      : effectiveLateNightHours === 2
        ? [22, 23]
        : selectedSlots.map((s) => s.hour);
  const minDpAmount = calculateMinimumDp(
    totalAmount,
    {
      mode: activeSchedule.dpMode,
      minPercent: activeSchedule.dpMinPercent,
      minAmount: activeSchedule.dpMinAmount,
      nightMinAmount: activeSchedule.dpNightMinAmount,
    },
    { selectedHours: selectedHoursForDp },
  );

  const canProceed =
    effectiveHoursCount >= activeSchedule.minBookingHours &&
    effectiveHoursCount <= activeSchedule.maxBookingHours;

  const firstHour = selectedSlots[0]?.hour;
  const bookingPath =
    canProceed && firstHour !== undefined
      ? `/booking/baru?date=${encodeURIComponent(selectedDate)}&startHour=${firstHour}&hours=${effectiveHoursCount}`
      : '/jadwal';

  const continueHref = isAuthenticated
    ? bookingPath
    : `/masuk?next=${encodeURIComponent(bookingPath)}`;

  const tomorrowIso = addIsoDays(todayIso, 1);
  const maxDateIso = addIsoDays(todayIso, activeSchedule.maxAdvanceDays);
  const readableSelectedDate = formatJakartaDate(`${selectedDate}T12:00:00+07:00`);
  const relativeBadge =
    selectedDate === todayIso ? 'Hari Ini' : selectedDate === tomorrowIso ? 'Besok' : null;

  const scrollDateStrip = (offsetPx: number) => {
    dateStripRef.current?.scrollBy({ left: offsetPx, behavior: 'smooth' });
  };

  return (
    <div className="space-y-5 pb-40 sm:space-y-6 sm:pb-32">
      {/* Elevated Date Picker Card */}
      <div className="overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-xl shadow-blue-950/[0.05]">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#040b1f] via-blue-600 to-emerald-400" />
        <div className="p-4 sm:p-6">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-black text-slate-900 sm:text-xl">
                  {readableSelectedDate}
                </h2>
                {relativeBadge && (
                  <Badge className="bg-blue-600 text-white hover:bg-blue-700">
                    {relativeBadge}
                  </Badge>
                )}
                {!activeSchedule.isOpen ? (
                  <Badge variant="secondary">Tutup</Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="border-emerald-200 bg-emerald-50 text-emerald-700"
                  >
                    {dayStats.availableCount} slot tersedia
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-500">
                {activeSchedule.isOpen && dayStats.minPrice !== null
                  ? `Tarif mulai ${formatIdr(dayStats.minPrice)}/jam • Maks ${activeSchedule.maxBookingHours} jam • ${
                      activeSchedule.dpMode === 'FIXED' &&
                      (activeSchedule.dpNightMinAmount ?? activeSchedule.dpMinAmount) >
                        activeSchedule.dpMinAmount
                        ? `DP ${formatIdr(activeSchedule.dpMinAmount)}/jam (07–17) / ${formatIdr(
                            activeSchedule.dpNightMinAmount ?? activeSchedule.dpMinAmount,
                          )}/jam (17+)`
                        : `DP mulai ${formatIdr(activeSchedule.dpMinAmount)}/jam`
                    } • Free wasit & minuman 1 karton`
                  : 'Pilih tanggal lain pada kalender untuk melihat ketersediaan'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedDate !== todayIso && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => selectNewDate(todayIso)}
                  className="rounded-xl border-blue-200 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                >
                  Ke Hari Ini
                </Button>
              )}

              <Dialog open={calendarOpen} onOpenChange={setCalendarOpen}>
                <DialogTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-xl border-slate-200 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    />
                  }
                >
                  <CalendarIcon className="mr-1.5 h-3.5 w-3.5 text-blue-600" />
                  Pilih Kalender
                </DialogTrigger>
                <DialogContent className="sm:max-w-sm">
                  <DialogHeader>
                    <DialogTitle>Pilih Tanggal Bermain</DialogTitle>
                    <DialogDescription>
                      Tersedia pemesanan hingga {activeSchedule.maxAdvanceDays} hari ke depan.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="flex justify-center pt-2">
                    <Calendar
                      mode="single"
                      selected={isoToLocalDate(selectedDate)}
                      onSelect={(dt) => {
                        if (!dt) return;
                        selectNewDate(localDateToIso(dt), true);
                        setCalendarOpen(false);
                      }}
                      disabled={[
                        { before: isoToLocalDate(todayIso) },
                        { after: isoToLocalDate(maxDateIso) },
                      ]}
                    />
                  </div>
                </DialogContent>
              </Dialog>

              <div className="hidden items-center gap-1 sm:flex">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label="Geser tanggal ke kiri"
                  onClick={() => scrollDateStrip(-280)}
                  className="rounded-xl"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label="Geser tanggal ke kanan"
                  onClick={() => scrollDateStrip(280)}
                  className="rounded-xl"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>

          {/* Strip Pemilih Tanggal */}
          <div
            ref={dateStripRef}
            className="mt-4 flex gap-2.5 overflow-x-auto pb-1.5"
            aria-label="Pemilih tanggal"
          >
            {dateStrip.map((d) => {
              const active = d.iso === selectedDate;
              const isToday = d.iso === todayIso;
              return (
                <button
                  key={d.iso}
                  type="button"
                  data-date-iso={d.iso}
                  onClick={() => selectNewDate(d.iso)}
                  className={cn(
                    'group relative flex min-w-[74px] shrink-0 flex-col items-center rounded-2xl border px-3 py-3 text-center transition-all duration-200',
                    active
                      ? 'border-blue-600 bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-lg shadow-blue-600/25 -translate-y-0.5'
                      : d.isWeekend
                        ? 'border-blue-100 bg-blue-50/40 text-slate-800 hover:border-blue-300 hover:bg-blue-50'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50',
                  )}
                >
                  {isToday && (
                    <span
                      aria-label="Hari ini"
                      className={cn(
                        'absolute right-2 top-2 h-1.5 w-1.5 rounded-full',
                        active ? 'bg-emerald-300' : 'bg-emerald-500',
                      )}
                    />
                  )}
                  <span
                    className={cn(
                      'text-[11px] font-semibold uppercase tracking-wide',
                      active ? 'text-blue-100' : d.isWeekend ? 'text-blue-600' : 'text-slate-500',
                    )}
                  >
                    {d.day}
                  </span>
                  <span className="mt-0.5 text-xl font-black leading-tight tabular-nums">
                    {d.num}
                  </span>
                  <span
                    className={cn(
                      'text-[11px] font-medium',
                      active ? 'text-blue-100' : 'text-slate-500',
                    )}
                  >
                    {d.month}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Occupancy Progress Bar */}
          {activeSchedule.isOpen && dayStats.totalOpenCount > 0 && (
            <div className="mt-4 flex items-center gap-3 pt-1">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-500"
                  style={{ width: `${dayStats.pct}%` }}
                />
              </div>
              <span className="font-mono text-[11px] font-semibold text-slate-500">
                {dayStats.pct}% tersedia
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Filter Bar + Legend + Sync Status */}
      <div className="space-y-3.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:space-y-4 sm:p-4">
        <div className="flex flex-col justify-between gap-2.5 lg:flex-row lg:items-center lg:gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
              {(
                [
                  { id: 'all', label: 'Semua Jam' },
                  { id: 'available', label: `Tersedia (${dayStats.availableCount})` },
                  { id: 'peak', label: 'Tarif Malam' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={cn(
                    'truncate rounded-xl border px-2 py-2 text-center text-[11px] font-semibold transition-all sm:px-3 sm:py-1.5 sm:text-xs',
                    statusFilter === tab.id
                      ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <span className="mx-1 hidden h-4 w-px bg-slate-200 sm:inline-block" />

            <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
              {(
                [
                  { id: 'all', label: 'Semua Sesi' },
                  { id: 'morning', label: 'Pagi' },
                  { id: 'afternoon', label: 'Siang–Sore' },
                  { id: 'night', label: 'Malam' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPeriodFilter(tab.id)}
                  className={cn(
                    'truncate rounded-xl border px-1.5 py-2 text-center text-[11px] font-medium transition-all sm:px-3 sm:py-1.5 sm:text-xs',
                    periodFilter === tab.id
                      ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="inline-flex items-center gap-2 self-start rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 lg:self-auto">
            {isFetching ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-blue-600" />
            ) : (
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
            )}
            <span>{isFetching ? 'Memperbarui jadwal...' : 'Sinkron otomatis tiap 7 detik'}</span>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-blue-300 bg-white" /> Tersedia
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-blue-600 bg-blue-600" /> Dipilih
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-amber-300 bg-amber-100" /> Ditahan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-slate-800" /> Sudah Dipesan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded border border-rose-300 bg-rose-100" /> Diblokir Admin
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-slate-200" /> Tidak Tersedia
          </span>
        </div>
      </div>

      {selectionWarning && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 shadow-sm"
        >
          <span>{selectionWarning}</span>
          <button
            type="button"
            aria-label="Tutup peringatan"
            onClick={() => setSelectionWarning(null)}
            className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {selectedHours.length > 0 && validSelectedHours.length === 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          Slot yang Anda pilih baru saja berubah status. Silakan pilih slot tersedia lainnya.
        </div>
      )}

      {/* Grid Slot 1 Jam Dikelompokkan Per Sesi Waktu */}
      {!activeSchedule.isOpen ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
          <p className="text-base font-bold text-slate-800">
            Lapangan tutup pada {readableSelectedDate}.
          </p>
          <p className="text-sm text-slate-500">
            Silakan pilih tanggal lain melalui daftar tanggal di atas atau kalender.
          </p>
        </div>
      ) : slotGroups.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-4">
          <p className="text-base font-semibold text-slate-800">
            Tidak ada slot yang sesuai filter pada {readableSelectedDate}.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setStatusFilter('all');
              setPeriodFilter('all');
            }}
          >
            <RotateCcw className="mr-2 h-4 w-4" />
            Tampilkan Semua Jam
          </Button>
        </div>
      ) : (
        <div className="space-y-8">
          {slotGroups.map((group) => {
            const GroupIcon = group.icon;
            const groupAvailCount = group.slots.filter((s) => s.status === 'AVAILABLE').length;
            return (
              <div key={group.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                      <GroupIcon className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                        {group.title}
                      </h3>
                      <p className="text-[11px] text-slate-500">{group.rangeLabel}</p>
                    </div>
                  </div>
                  <Badge variant="secondary" className="text-[11px]">
                    {groupAvailCount} slot tersedia
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 lg:grid-cols-4">
                  {group.slots.map((slot) => {
                    const isSelected = validSelectedHours.includes(slot.hour);
                    const isAvailable = slot.status === 'AVAILABLE';
                    const isHold = slot.status === 'HOLD';
                    const isBooked = slot.status === 'BOOKED';
                    const blackoutReason = extractBlackoutReason(slot.reason, slot.blackoutReason);
                    const isBlackout = Boolean(blackoutReason);

                    let styleClass =
                      'border-slate-200/90 bg-slate-100/80 text-slate-400 cursor-not-allowed dark:border-slate-800 dark:bg-slate-900/50';
                    if (isSelected) {
                      styleClass =
                        'border-blue-600 border-l-4 border-l-emerald-400 bg-gradient-to-br from-[#0a2472] via-blue-600 to-blue-700 text-white shadow-xl shadow-blue-600/30 ring-2 ring-sky-300 -translate-y-0.5 cursor-pointer dark:ring-sky-400/70';
                    } else if (isAvailable) {
                      styleClass =
                        'border-blue-200 border-l-4 border-l-emerald-500 bg-white text-slate-900 hover:-translate-y-0.5 hover:border-blue-500 hover:bg-blue-50/40 hover:shadow-md hover:shadow-blue-600/15 cursor-pointer dark:border-blue-500/35 dark:border-l-emerald-400 dark:bg-[#0d1930] dark:text-slate-100 dark:hover:border-sky-400 dark:hover:bg-blue-950/60';
                    } else if (isHold) {
                      styleClass =
                        'border-amber-300 bg-amber-50/90 text-amber-900 cursor-not-allowed dark:border-amber-500/40 dark:bg-amber-950/45 dark:text-amber-200';
                    } else if (isBooked) {
                      styleClass =
                        'border-slate-800 bg-gradient-to-br from-slate-900 to-slate-800 text-white cursor-not-allowed dark:border-slate-700/80 dark:from-slate-950 dark:to-slate-900/90 dark:opacity-85';
                    } else if (isBlackout) {
                      styleClass =
                        'border-rose-200 bg-rose-50/80 text-rose-900 cursor-not-allowed dark:border-rose-500/35 dark:bg-rose-950/35 dark:text-rose-100';
                    }

                    return (
                      <button
                        key={slot.hour}
                        type="button"
                        disabled={!isAvailable}
                        onClick={() => handleSlotClick(slot)}
                        data-slot-hour={slot.hour}
                        data-slot-status={slot.status}
                        className={cn(
                          'group flex flex-col items-start justify-between rounded-2xl border p-3 text-left transition-all duration-200 sm:p-4',
                          styleClass,
                        )}
                      >
                        <div className="flex w-full flex-wrap items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-bold sm:gap-1.5 sm:text-sm">
                            <Clock
                              className={cn(
                                'h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5',
                                isSelected
                                  ? 'text-blue-100'
                                  : isAvailable
                                    ? 'text-blue-600'
                                    : isHold
                                      ? 'text-amber-600'
                                      : isBlackout
                                        ? 'text-rose-500'
                                        : isBooked
                                          ? 'text-slate-400'
                                          : 'text-slate-400',
                              )}
                            />
                            {slot.label}
                          </span>

                          {slot.isPeak && (
                            <Badge
                              variant={isSelected ? 'secondary' : 'outline'}
                              className={cn(
                                'h-5 px-1.5 text-[9px] font-bold sm:px-2 sm:text-[10px]',
                                !isSelected &&
                                  isAvailable &&
                                  'border-amber-200 bg-amber-50 text-amber-800',
                                !isSelected &&
                                  isBooked &&
                                  'border-white/20 bg-white/10 text-slate-200',
                              )}
                            >
                              <Flame className="mr-0.5 h-2.5 w-2.5" />
                              Tarif Malam
                            </Badge>
                          )}
                        </div>

                        <div className="mt-3 flex w-full flex-wrap items-end justify-between gap-1.5 sm:mt-4 sm:gap-2">
                          <div>
                            <p
                              className={cn(
                                'font-display text-sm font-black tabular-nums sm:text-base',
                                isSelected
                                  ? 'text-white'
                                  : isAvailable
                                    ? 'text-blue-700'
                                    : isBooked
                                      ? 'text-slate-200'
                                      : '',
                              )}
                            >
                              {slot.pricePerHour !== null ? formatIdr(slot.pricePerHour) : '-'}
                            </p>
                          </div>

                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold sm:px-2 sm:text-[11px]',
                              isSelected
                                ? 'bg-white/20 text-white'
                                : isAvailable
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : isHold
                                    ? 'bg-amber-100 text-amber-800'
                                    : isBlackout
                                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200'
                                      : isBooked
                                        ? 'bg-white/10 text-slate-200'
                                        : 'text-slate-400',
                            )}
                          >
                            {isSelected ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                Dipilih
                              </>
                            ) : isAvailable ? (
                              'Tersedia'
                            ) : isHold ? (
                              'Ditahan'
                            ) : isBlackout ? (
                              <>
                                <Ban className="h-3 w-3" />
                                Diblokir
                              </>
                            ) : isBooked ? (
                              <>
                                <Lock className="h-3 w-3" />
                                Dipesan
                              </>
                            ) : (
                              'Tidak Tersedia'
                            )}
                          </span>
                        </div>

                        {blackoutReason ? (
                          <p
                            title={`Diblokir: ${blackoutReason}`}
                            className="mt-2 line-clamp-2 w-full rounded-lg border border-rose-200/80 bg-white/85 px-2 py-1 text-[11px] font-semibold leading-snug text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/60 dark:text-rose-200"
                          >
                            Alasan: {blackoutReason}
                          </p>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {isLateNight22Selected && (
            <div className="rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50 via-sky-50 to-emerald-50/70 p-4 shadow-sm dark:border-blue-500/35 dark:from-blue-950/60 dark:via-slate-900 dark:to-emerald-950/40 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Moon className="h-4 w-4 text-blue-600" />
                    Pilihan Durasi Jam Terakhir (Mulai 22:00 WIB)
                  </p>
                  <p className="text-xs text-slate-600">
                    Jam operasional hingga 22:00 WIB (Close Order). Booking mulai 22:00 dapat
                    memilih 1 jam (23:00)
                    {activeSchedule.maxBookingHours >= 3
                      ? ', 2 jam (24:00), atau 3 jam (01:00 WIB)'
                      : ' atau 2 jam hingga 24:00 WIB'}
                    .
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={effectiveLateNightHours === 1 ? 'default' : 'outline'}
                    onClick={() => setLateNightHours(1)}
                    className="rounded-xl text-xs font-semibold"
                  >
                    1 Jam (22:00 – 23:00)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={effectiveLateNightHours === 2 ? 'default' : 'outline'}
                    disabled={!canBookLate2}
                    onClick={() => setLateNightHours(2)}
                    className="rounded-xl text-xs font-semibold"
                  >
                    {canBookLate2 && lateNightExtension?.pricePerHour !== null
                      ? `2 Jam (22:00 – 24:00) · +${formatIdr(lateNightExtension!.pricePerHour!)}`
                      : `2 Jam s.d. 24:00 (${lateNightExtension?.reason ?? 'Tidak tersedia'})`}
                  </Button>
                  {activeSchedule.maxBookingHours >= 3 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant={effectiveLateNightHours === 3 ? 'default' : 'outline'}
                      disabled={!canBookLate3}
                      onClick={() => setLateNightHours(3)}
                      className="rounded-xl text-xs font-semibold"
                    >
                      {canBookLate3 &&
                      lateNightExtension?.pricePerHour != null &&
                      lateNightExtension?.thirdHourPricePerHour != null
                        ? `3 Jam (22:00 – 01:00) · +${formatIdr(
                            lateNightExtension.pricePerHour +
                              lateNightExtension.thirdHourPricePerHour,
                          )}`
                        : `3 Jam s.d. 01:00 (${lateNightExtension?.thirdHourReason ?? 'Tidak tersedia'})`}
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Floating Bottom Matchday HUD Bar */}
      <div className="pointer-events-none fixed inset-x-0 bottom-2.5 z-40 px-2.5 sm:bottom-3 sm:px-4">
        <div className="pointer-events-auto container mx-auto flex flex-col gap-2.5 rounded-2xl border border-sky-400/30 bg-[#040b1f]/95 px-4 py-3 text-white shadow-2xl shadow-blue-950/35 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-5 sm:py-3.5">
          {selectedSlots.length === 0 ? (
            <div className="flex items-center gap-2.5 text-sm text-blue-100/90">
              <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-emerald-400" />
              <span>
                Pilih minimal{' '}
                <strong className="text-white">{activeSchedule.minBookingHours}</strong> slot jam
                berurutan (maks{' '}
                <strong className="text-white">{activeSchedule.maxBookingHours}</strong> jam) untuk
                melanjutkan.
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-black text-white">
                    {readableSelectedDate}
                  </span>
                  <Badge className="border-sky-400/30 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30">
                    {`${formatClockRange(selectedSlots[0]!.hour, effectiveHoursCount)} WIB`} (
                    {effectiveHoursCount} jam)
                  </Badge>
                </div>
                <p className="text-xs text-blue-100/80">
                  Total:{' '}
                  <strong className="font-display text-sm text-white">
                    {formatIdr(totalAmount)}
                  </strong>{' '}
                  &bull; DP Min:{' '}
                  <strong className="text-emerald-300">{formatIdr(minDpAmount)}</strong>
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2.5">
            {selectedSlots.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedHours([]);
                  setLateNightHours(1);
                  setSelectionWarning(null);
                }}
                className="h-11 rounded-xl border-white/20 bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/20 hover:text-white"
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset
              </Button>
            )}

            {canProceed ? (
              <Link
                href={continueHref}
                className={cn(
                  buttonVariants({ size: 'lg' }),
                  'group h-11 w-full flex-1 rounded-xl bg-gradient-to-r from-blue-500 to-emerald-500 px-6 text-sm font-black text-white shadow-lg shadow-blue-500/30 hover:from-blue-400 hover:to-emerald-400 sm:w-auto sm:flex-initial',
                )}
              >
                Lanjutkan
                <ArrowRight
                  aria-hidden="true"
                  className="ml-2 h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                />
              </Link>
            ) : (
              <Button
                size="lg"
                disabled
                className="h-11 w-full rounded-xl bg-white/15 px-6 text-sm font-bold text-white/50 sm:w-auto"
              >
                Lanjutkan
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
