'use client';

import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import {
  ArrowRight,
  Ban,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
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

function formatFullJakartaDate(isoDate: string): string {
  const dt = new Date(`${isoDate}T12:00:00+07:00`);
  if (Number.isNaN(dt.getTime())) return formatJakartaDate(`${isoDate}T12:00:00+07:00`);
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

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
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [idleHintDismissed, setIdleHintDismissed] = useState(false);
  const [hudMinimized, setHudMinimized] = useState(false);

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
      setHudMinimized(false);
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

  const slotGroups = useMemo(() => {
    const slots = activeSchedule.slots;
    const groups = [
      {
        id: 'morning',
        title: 'Sesi Pagi',
        rangeLabel: 'Sebelum 12:00 WIB',
        icon: Sunrise,
        slots: slots.filter((s) => s.hour < 12),
      },
      {
        id: 'afternoon',
        title: 'Sesi Siang & Sore',
        rangeLabel: '12:00 – 17:59 WIB',
        icon: Sun,
        slots: slots.filter((s) => s.hour >= 12 && s.hour < 18),
      },
      {
        id: 'night',
        title: 'Sesi Malam (Lampu Stadion)',
        rangeLabel: '18:00 – 00:00 WIB',
        icon: Moon,
        slots: slots.filter((s) => s.hour >= 18),
      },
    ];
    return groups.filter((g) => g.slots.length > 0);
  }, [activeSchedule.slots]);

  const selectedSlots = activeSchedule.slots.filter((s) => validSelectedHours.includes(s.hour));
  const isLateNight22Selected =
    selectedSlots.length === 1 &&
    selectedSlots[0]?.hour === 22 &&
    activeSchedule.maxBookingHours >= 2 &&
    Boolean(activeSchedule.lateNightExtension);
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
  const readableSelectedDate = formatFullJakartaDate(selectedDate);
  const relativeBadge =
    selectedDate === todayIso ? 'Hari Ini' : selectedDate === tomorrowIso ? 'Besok' : null;
  const canGoPrevDay = selectedDate > todayIso;
  const canGoNextDay = selectedDate < maxDateIso;

  const scrollDateStrip = (offsetPx: number) => {
    dateStripRef.current?.scrollBy({ left: offsetPx, behavior: 'smooth' });
  };

  return (
    <div className="space-y-5 pb-24 sm:space-y-6 sm:pb-28">
      {/* Redesigned High-Clarity Day & Date Picker */}
      <div className="overflow-hidden rounded-3xl border border-blue-200/80 bg-white shadow-xl shadow-blue-950/[0.06]">
        {/* Header Tanggal Aktif */}
        <div className="bg-gradient-to-br from-[#040b1f] via-[#0b2369] to-[#1d4ed8] px-4 py-4 text-white sm:px-6 sm:py-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-200">
              <CalendarIcon className="h-3.5 w-3.5 text-emerald-300" />
              Pilih Hari &amp; Tanggal Main
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-blue-100">
              {isFetching ? (
                <RefreshCw className="h-3 w-3 animate-spin text-sky-200" />
              ) : (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              )}
              {isFetching ? 'Memperbarui...' : 'Live'}
            </span>
          </div>

          <div className="mt-2.5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl font-black tracking-tight text-white sm:text-2xl">
                  {readableSelectedDate}
                </h2>
                {relativeBadge ? (
                  <span className="rounded-full bg-emerald-400 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-950">
                    {relativeBadge}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-blue-100/90">
                {!activeSchedule.isOpen ? (
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-semibold text-white">
                    Lapangan Tutup
                  </span>
                ) : (
                  <span className="rounded-full bg-emerald-500/20 border border-emerald-300/35 px-2.5 py-0.5 font-bold text-emerald-200">
                    {dayStats.availableCount} slot tersedia
                  </span>
                )}
                {activeSchedule.isOpen && dayStats.minPrice !== null ? (
                  <span>
                    Mulai <strong className="text-white">{formatIdr(dayStats.minPrice)}/jam</strong>{' '}
                    · Maks {activeSchedule.maxBookingHours} jam
                  </span>
                ) : null}
              </div>
            </div>

            {/* Kontrol Pindah Hari & Kalender */}
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!canGoPrevDay}
                aria-label="Hari sebelumnya"
                onClick={() => selectNewDate(addIsoDays(selectedDate, -1), true)}
                className="h-9 rounded-xl border-white/20 bg-white/10 px-2.5 text-white hover:bg-white/20 hover:text-white disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>

              <Dialog open={calendarOpen} onOpenChange={setCalendarOpen}>
                <DialogTrigger
                  render={
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-9 flex-1 rounded-xl bg-white px-3.5 text-xs font-extrabold text-blue-950 shadow-sm hover:bg-blue-50 sm:flex-none"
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

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!canGoNextDay}
                aria-label="Hari berikutnya"
                onClick={() => selectNewDate(addIsoDays(selectedDate, 1), true)}
                className="h-9 rounded-xl border-white/20 bg-white/10 px-2.5 text-white hover:bg-white/20 hover:text-white disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>

              {selectedDate !== todayIso ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => selectNewDate(todayIso, true)}
                  className="h-9 rounded-xl border-emerald-300/40 bg-emerald-400/20 px-3 text-xs font-bold text-emerald-100 hover:bg-emerald-400/30 hover:text-white"
                >
                  Hari Ini
                </Button>
              ) : null}
            </div>
          </div>

          {/* Progress Ketersediaan */}
          {activeSchedule.isOpen && dayStats.totalOpenCount > 0 ? (
            <div className="mt-3.5 flex items-center gap-2.5">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-300 to-emerald-400 transition-all duration-500"
                  style={{ width: `${dayStats.pct}%` }}
                />
              </div>
              <span className="font-mono text-[11px] font-semibold text-blue-100">
                {dayStats.pct}% kosong
              </span>
            </div>
          ) : null}
        </div>

        {/* Strip Kartu Hari yang Jelas & Mudah Dipilih */}
        <div className="bg-slate-50/70 px-3.5 py-3.5 sm:px-6 sm:py-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Ketuk Tanggal untuk Ganti Hari
            </p>
            <div className="hidden items-center gap-1 sm:flex">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Geser tanggal ke kiri"
                onClick={() => scrollDateStrip(-280)}
                className="h-7 w-7 rounded-lg bg-white"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Geser tanggal ke kanan"
                onClick={() => scrollDateStrip(280)}
                className="h-7 w-7 rounded-lg bg-white"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div
            ref={dateStripRef}
            className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1 sm:gap-2.5"
            aria-label="Pemilih tanggal"
          >
            {dateStrip.map((d) => {
              const active = d.iso === selectedDate;
              const isToday = d.iso === todayIso;
              const isTomorrow = d.iso === tomorrowIso;
              return (
                <button
                  key={d.iso}
                  type="button"
                  data-date-iso={d.iso}
                  aria-pressed={active}
                  onClick={() => selectNewDate(d.iso)}
                  className={cn(
                    'group relative flex min-w-[74px] shrink-0 snap-start flex-col items-center rounded-2xl border-2 px-2.5 py-2.5 text-center transition-all duration-150 sm:min-w-[84px] sm:px-3 sm:py-3',
                    active
                      ? 'border-blue-600 bg-blue-600 text-white shadow-lg shadow-blue-600/25 ring-2 ring-blue-200'
                      : d.isWeekend
                        ? 'border-amber-200/80 bg-amber-50/70 text-slate-800 hover:border-blue-400 hover:bg-white'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-blue-400 hover:bg-blue-50/40',
                  )}
                >
                  <span
                    className={cn(
                      'text-[11px] font-extrabold uppercase tracking-wider',
                      active
                        ? 'text-blue-100'
                        : d.isWeekend
                          ? 'text-amber-700'
                          : 'text-slate-500',
                    )}
                  >
                    {d.day}
                  </span>
                  <span className="mt-0.5 font-display text-2xl font-black leading-none tabular-nums">
                    {d.num}
                  </span>
                  <span
                    className={cn(
                      'mt-1 text-[11px] font-semibold',
                      active ? 'text-blue-100' : 'text-slate-500',
                    )}
                  >
                    {d.month}
                  </span>
                  {isToday || isTomorrow ? (
                    <span
                      className={cn(
                        'mt-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase leading-none tracking-wide',
                        active
                          ? 'bg-emerald-400 text-slate-950'
                          : isToday
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-blue-100 text-blue-700',
                      )}
                    >
                      {isToday ? 'Hari Ini' : 'Besok'}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Legend Ringkas */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 bg-white px-4 py-2.5 text-[11px] text-slate-600 sm:px-6 sm:text-xs">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded border border-blue-400 bg-white" /> Tersedia
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded bg-blue-600" /> Dipilih
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded border border-amber-300 bg-amber-100" /> Ditahan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded bg-slate-800" /> Dipesan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded border border-rose-300 bg-rose-100" /> Diblokir
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded bg-slate-200" /> Tidak Tersedia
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
      {!activeSchedule.isOpen || slotGroups.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2.5 sm:p-12">
          <p className="text-base font-bold text-slate-800">
            Lapangan tutup pada {readableSelectedDate}.
          </p>
          <p className="text-sm text-slate-500">
            Silakan pilih tanggal lain melalui daftar tanggal di atas atau kalender.
          </p>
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
      {(selectedSlots.length > 0 || !idleHintDismissed) && (
        <div
          data-testid="schedule-floating-hud"
          className="pointer-events-none fixed inset-x-0 bottom-2.5 z-40 px-2.5 sm:bottom-3 sm:px-4"
        >
          {selectedSlots.length === 0 ? (
            <div className="pointer-events-auto mx-auto flex w-fit max-w-[calc(100vw-1.25rem)] items-center gap-2 rounded-full border border-sky-400/35 bg-[#040b1f]/90 px-3.5 py-2 text-xs text-blue-100 shadow-xl shadow-blue-950/35 backdrop-blur-md">
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-400" />
              <span className="truncate">
                Pilih{' '}
                <strong className="text-white">
                  {activeSchedule.minBookingHours}–{activeSchedule.maxBookingHours}
                </strong>{' '}
                slot jam berurutan
              </span>
              <button
                type="button"
                aria-label="Tutup petunjuk jadwal"
                onClick={() => setIdleHintDismissed(true)}
                className="ml-0.5 rounded-full p-0.5 text-blue-200/70 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : hudMinimized ? (
            <div className="pointer-events-auto mx-auto flex w-fit max-w-[calc(100vw-1.25rem)] items-center gap-2 rounded-full border border-sky-400/35 bg-[#040b1f]/95 py-1.5 pl-3 pr-1.5 text-white shadow-2xl shadow-blue-950/40 backdrop-blur-xl sm:ml-auto sm:mr-0">
              <button
                type="button"
                aria-label="Tampilkan detail pilihan"
                onClick={() => setHudMinimized(false)}
                className="flex items-center gap-1.5 text-left text-xs font-semibold text-blue-100 hover:text-white"
              >
                <ChevronUp className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                <span>
                  {effectiveHoursCount} jam &middot;{' '}
                  <strong className="text-emerald-300">DP {formatIdr(minDpAmount)}</strong>
                </span>
              </button>
              {canProceed ? (
                <Link
                  href={continueHref}
                  className={cn(
                    buttonVariants({ size: 'sm' }),
                    'h-8 rounded-full bg-gradient-to-r from-blue-500 to-emerald-500 px-3.5 text-xs font-black text-white shadow-md hover:from-blue-400 hover:to-emerald-400',
                  )}
                >
                  Lanjutkan
                  <ArrowRight aria-hidden="true" className="ml-1 h-3.5 w-3.5" />
                </Link>
              ) : null}
            </div>
          ) : (
            <div className="pointer-events-auto mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 rounded-2xl border border-sky-400/35 bg-[#040b1f]/95 px-3 py-2 text-white shadow-2xl shadow-blue-950/40 backdrop-blur-xl sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-x-3 sm:gap-y-0.5 sm:px-5 sm:py-3">
              <div className="col-start-1 row-start-1 flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="truncate font-display text-xs font-black text-white sm:text-sm">
                  {readableSelectedDate}
                </span>
                <Badge className="h-5 border-sky-400/30 bg-sky-500/20 px-1.5 text-[10px] font-bold text-sky-200 hover:bg-sky-500/30 sm:h-auto sm:px-2 sm:py-0.5 sm:text-xs">
                  {`${formatClockRange(selectedSlots[0]!.hour, effectiveHoursCount)} WIB`} (
                  {effectiveHoursCount} jam)
                </Badge>
              </div>

              <div className="col-start-2 row-start-1 justify-self-end sm:col-start-3 sm:row-span-2 sm:row-start-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Perkecil ringkasan"
                  onClick={() => setHudMinimized(true)}
                  className="h-7 w-7 shrink-0 rounded-lg text-blue-200/80 hover:bg-white/10 hover:text-white sm:h-8 sm:w-8"
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </div>

              <p
                data-testid="schedule-hud-pricing"
                className="col-start-1 row-start-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[11px] leading-snug text-blue-100/85 sm:text-xs"
              >
                <span className="whitespace-nowrap">
                  Total:{' '}
                  <strong className="font-display text-xs text-white sm:text-sm">
                    {formatIdr(totalAmount)}
                  </strong>
                </span>
                <span className="whitespace-nowrap">
                  DP Min:{' '}
                  <strong className="font-display text-xs text-emerald-300 sm:text-sm">
                    {formatIdr(minDpAmount)}
                  </strong>
                </span>
              </p>

              <div className="col-start-2 row-start-2 flex shrink-0 items-center justify-end gap-1.5 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Reset"
                  onClick={() => {
                    setSelectedHours([]);
                    setLateNightHours(1);
                    setSelectionWarning(null);
                  }}
                  className="h-9 rounded-xl border-white/20 bg-white/10 px-2.5 text-xs font-bold text-white hover:bg-white/20 hover:text-white sm:h-10 sm:px-3"
                >
                  <RotateCcw className="h-3.5 w-3.5 sm:mr-1.5" />
                  <span className="hidden sm:inline">Reset</span>
                </Button>

                {canProceed ? (
                  <Link
                    href={continueHref}
                    className={cn(
                      buttonVariants({ size: 'sm' }),
                      'group h-9 rounded-xl bg-gradient-to-r from-blue-500 to-emerald-500 px-3.5 text-xs font-black text-white shadow-lg shadow-blue-500/30 hover:from-blue-400 hover:to-emerald-400 sm:h-10 sm:px-5 sm:text-sm',
                    )}
                  >
                    Lanjutkan
                    <ArrowRight
                      aria-hidden="true"
                      className="ml-1.5 h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1 sm:h-4 sm:w-4"
                    />
                  </Link>
                ) : null}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
