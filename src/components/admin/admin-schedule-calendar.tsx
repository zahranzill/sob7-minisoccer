'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Ban,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Moon,
  Plus,
  Sparkles,
  Sun,
  Sunrise,
  Unlock,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from 'cn';
import {
  addIsoDays,
  formatIdr,
  formatJakartaTimeRange,
  isoToLocalDate,
  localDateToIso,
} from '@/lib/format';
import { getBookingStatusMeta, getPaymentStatusMeta } from '@/lib/labels';
import {
  createBlackoutAction,
  deleteBlackoutAction,
  type AdminActionState,
} from '@/modules/admin/actions';
import type { AdminScheduleRangeResult, AdminScheduleSlot } from '@/modules/admin/booking-service';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Calendar as MonthCalendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { BookingStatusBadge, PaymentStatusBadge } from '@/components/ui/status-badge';

const SHORT_DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MINI_DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MINI_MONTH_NAMES = [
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

function buildQuickDateStrip(anchorDate: string, todayDate: string, count = 14) {
  const windowEnd = addIsoDays(todayDate, count - 1);
  const startIso =
    anchorDate >= todayDate && anchorDate <= windowEnd ? todayDate : addIsoDays(anchorDate, -3);

  return Array.from({ length: count }, (_, i) => {
    const iso = addIsoDays(startIso, i);
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y!, m! - 1, d!));
    const dow = dt.getUTCDay();
    return {
      iso,
      day: MINI_DAY_NAMES[dow] ?? '',
      num: String(d!).padStart(2, '0'),
      month: MINI_MONTH_NAMES[dt.getUTCMonth()] ?? '',
      isWeekend: dow === 0 || dow === 6,
    };
  });
}

function formatHeaderDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const day = SHORT_DAY_NAMES[dt.getUTCDay()] ?? '';
  return `${day}, ${isoDate}`;
}

export function AdminScheduleCalendar({
  schedule,
  todayDate,
}: {
  schedule: AdminScheduleRangeResult;
  todayDate: string;
}) {
  const router = useRouter();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const dateStripRef = useRef<HTMLDivElement | null>(null);
  const [emptySlot, setEmptySlot] = useState<{ date: string; slot: AdminScheduleSlot } | null>(
    null,
  );
  const [occupiedSlot, setOccupiedSlot] = useState<{
    date: string;
    slot: AdminScheduleSlot;
  } | null>(null);
  const [blackoutSlot, setBlackoutSlot] = useState<{
    date: string;
    slot: AdminScheduleSlot;
  } | null>(null);

  const [blackoutHours, setBlackoutHours] = useState('1');
  const [blackoutReason, setBlackoutReason] = useState('');
  const handledStatesRef = useRef(new WeakSet<AdminActionState>());

  const [createBlkState, createBlkAction, isCreateBlkPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(createBlackoutAction, undefined);

  const [delBlkState, delBlkAction, isDelBlkPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(deleteBlackoutAction, undefined);

  useEffect(() => {
    if (createBlkState && !handledStatesRef.current.has(createBlkState)) {
      handledStatesRef.current.add(createBlkState);
      if (createBlkState.ok && createBlkState.message) {
        toast.success(createBlkState.message);
        queueMicrotask(() => {
          setEmptySlot(null);
          setBlackoutReason('');
          router.refresh();
        });
      } else if (!createBlkState.ok && createBlkState.error) {
        toast.error(createBlkState.error);
      }
    }
  }, [createBlkState, router]);

  useEffect(() => {
    if (delBlkState && !handledStatesRef.current.has(delBlkState)) {
      handledStatesRef.current.add(delBlkState);
      if (delBlkState.ok && delBlkState.message) {
        toast.success(delBlkState.message);
        queueMicrotask(() => {
          setBlackoutSlot(null);
          router.refresh();
        });
      } else if (!delBlkState.ok && delBlkState.error) {
        toast.error(delBlkState.error);
      }
    }
  }, [delBlkState, router]);

  const stepDays = schedule.mode === 'week' ? 7 : 1;
  const quickDateStrip = buildQuickDateStrip(schedule.anchorDate, todayDate, 14);

  const slotStats = schedule.days.reduce(
    (acc, day) => {
      if (!day.isOpen) return acc;
      for (const slot of day.slots) {
        if (slot.blackout) {
          acc.blackout += 1;
        } else if (slot.booking) {
          if (slot.booking.status === 'PENDING_PAYMENT') {
            acc.pending += 1;
          } else if (slot.booking.status === 'COMPLETED') {
            acc.completed += 1;
          } else {
            acc.booked += 1;
          }
        } else if (slot.status === 'AVAILABLE') {
          acc.available += 1;
        }
      }
      return acc;
    },
    { available: 0, booked: 0, completed: 0, pending: 0, blackout: 0 },
  );

  function navigateTo(nextMode: 'day' | 'week', nextDate: string) {
    router.push(`/admin/jadwal?mode=${nextMode}&date=${encodeURIComponent(nextDate)}`);
  }

  function scrollDateStrip(offsetPx: number) {
    dateStripRef.current?.scrollBy({ left: offsetPx, behavior: 'smooth' });
  }

  function renderSlotButton(dateIso: string, slot: AdminScheduleSlot, compact: boolean) {
    const isBooked = Boolean(slot.booking);
    const isBlackout = Boolean(slot.blackout);
    const bookingStatus = slot.booking?.status;
    const isPendingBooking = isBooked && bookingStatus === 'PENDING_PAYMENT';
    const isCompletedBooking = isBooked && bookingStatus === 'COMPLETED';
    const isCheckedInBooking = isBooked && bookingStatus === 'CHECKED_IN';
    const isConfirmedBooking = isBooked && !isPendingBooking && !isCompletedBooking && !isCheckedInBooking;
    const isAvailable = !isBooked && !isBlackout && slot.status === 'AVAILABLE';

    const visualState = isBlackout
      ? 'blackout'
      : isPendingBooking
        ? 'pending'
        : isCompletedBooking
          ? 'completed'
          : isCheckedInBooking
            ? 'checked_in'
            : isConfirmedBooking
              ? 'confirmed'
              : isAvailable
                ? 'available'
                : 'unavailable';

    let cardStyle =
      'border-emerald-300 border-l-emerald-500 bg-white text-emerald-950 hover:border-emerald-500 hover:bg-emerald-50/70 hover:shadow-md';

    if (isBlackout) {
      cardStyle =
        'border-rose-300 border-l-rose-600 bg-rose-100/75 text-rose-950 hover:border-rose-400 hover:bg-rose-100';
    } else if (isPendingBooking) {
      cardStyle =
        'border-amber-300 border-l-amber-500 bg-amber-100/75 text-amber-950 hover:border-amber-400 hover:bg-amber-100 hover:shadow-md';
    } else if (isCompletedBooking) {
      cardStyle =
        'border-slate-300 border-l-slate-500 bg-slate-100/95 text-slate-700 hover:border-slate-400 hover:bg-slate-200/75';
    } else if (isCheckedInBooking) {
      cardStyle =
        'border-violet-300 border-l-violet-600 bg-violet-100/75 text-violet-950 hover:border-violet-400 hover:bg-violet-100 hover:shadow-md';
    } else if (isBooked) {
      cardStyle =
        'border-blue-300 border-l-blue-600 bg-blue-100/75 text-blue-950 hover:border-blue-400 hover:bg-blue-100 hover:shadow-md';
    } else if (slot.status === 'UNAVAILABLE') {
      cardStyle =
        'border-dashed border-slate-200 border-l-slate-300 bg-slate-50/80 text-slate-400 cursor-not-allowed';
    }

    return (
      <button
        key={`${dateIso}-${slot.hour}`}
        type="button"
        data-slot-visual-state={visualState}
        disabled={!isBooked && !isBlackout && slot.status === 'UNAVAILABLE'}
        onClick={() => {
          if (isBlackout) {
            setBlackoutSlot({ date: dateIso, slot });
          } else if (isBooked) {
            setOccupiedSlot({ date: dateIso, slot });
          } else if (slot.status === 'AVAILABLE') {
            setEmptySlot({ date: dateIso, slot });
            setBlackoutHours('1');
            setBlackoutReason('');
          }
        }}
        className={cn(
          'group w-full rounded-xl border border-l-4 text-left transition-all',
          compact ? 'p-2.5' : 'p-3.5 shadow-2xs',
          cardStyle,
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums',
              isAvailable
                ? 'bg-emerald-100 text-emerald-900'
                : isPendingBooking
                  ? 'bg-amber-500 text-white'
                  : isCompletedBooking
                    ? 'bg-slate-600 text-white'
                    : isCheckedInBooking
                      ? 'bg-violet-600 text-white'
                      : isBooked
                        ? 'bg-blue-600 text-white'
                        : isBlackout
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-100 text-slate-400',
            )}
          >
            <Clock className="size-3 shrink-0" />
            <span>{slot.label}</span>
          </span>

          {!compact ? (
            isBooked && slot.booking ? (
              <Badge
                variant="outline"
                className={cn(
                  'text-[10px] font-bold',
                  isPendingBooking
                    ? 'border-amber-400 bg-white/90 text-amber-900'
                    : isCompletedBooking
                      ? 'border-slate-300 bg-white/90 text-slate-700'
                      : isCheckedInBooking
                        ? 'border-violet-300 bg-white/90 text-violet-900'
                        : 'border-blue-300 bg-white/90 text-blue-900',
                )}
              >
                {getBookingStatusMeta(slot.booking.status).label}
              </Badge>
            ) : isBlackout ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-rose-700 ring-1 ring-rose-200">
                <Lock className="size-3" />
                Diblokir
              </span>
            ) : isAvailable ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200">
                {slot.isPeak ? <Sparkles className="size-2.5 text-amber-600" /> : null}
                {slot.isPeak ? 'Kosong · Malam' : 'Kosong'}
              </span>
            ) : (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                Tutup
              </span>
            )
          ) : isBlackout ? (
            <Lock className="size-3.5 shrink-0 text-rose-700" />
          ) : isCompletedBooking ? (
            <CheckCircle2 className="size-3.5 shrink-0 text-slate-500" />
          ) : null}
        </div>

        {isBlackout ? (
          <div className="mt-2 space-y-0.5">
            <p className="truncate text-xs font-bold text-rose-950">
              Diblokir: {slot.blackout!.reason}
            </p>
            {!compact ? (
              <p className="text-[11px] text-rose-800/80">
                Klik untuk melihat atau membuka blokir
              </p>
            ) : null}
          </div>
        ) : isBooked && slot.booking ? (
          <div className="mt-2 space-y-1">
            <p
              className={cn(
                'flex items-center gap-1.5 truncate text-xs font-extrabold',
                isCompletedBooking ? 'text-slate-700' : 'text-slate-900',
              )}
            >
              {isCompletedBooking ? (
                <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
              ) : (
                <User
                  className={cn(
                    'size-3.5 shrink-0',
                    isPendingBooking
                      ? 'text-amber-700'
                      : isCheckedInBooking
                        ? 'text-violet-700'
                        : 'text-blue-700',
                  )}
                />
              )}
              <span className="truncate">{slot.booking.customerName}</span>
            </p>
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
              <span className="rounded bg-white/90 px-1.5 py-0.5 font-mono font-bold text-slate-800 ring-1 ring-slate-200/80">
                {slot.booking.code}
              </span>
              {!compact ? (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 font-bold',
                    slot.booking.paymentStatus === 'PAID'
                      ? 'bg-emerald-100 text-emerald-800'
                      : slot.booking.paymentStatus === 'PARTIAL'
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-rose-100 text-rose-800',
                  )}
                >
                  {getPaymentStatusMeta(slot.booking.paymentStatus).label}
                  {slot.booking.remainingAmount > 0
                    ? ` · Sisa ${formatIdr(slot.booking.remainingAmount)}`
                    : ''}
                </span>
              ) : null}
            </div>
          </div>
        ) : isAvailable ? (
          <div className="mt-2 flex items-end justify-between gap-2">
            <div>
              <p className="text-sm font-black text-emerald-800">
                {slot.pricePerHour ? formatIdr(slot.pricePerHour) : 'Tersedia'}
                {slot.pricePerHour && !compact ? (
                  <span className="text-[11px] font-medium text-slate-500"> / jam</span>
                ) : null}
              </p>
              {!compact ? (
                <p className="mt-0.5 text-[11px] text-slate-500 group-hover:text-emerald-800">
                  Klik untuk booking kasir / blokir slot
                </p>
              ) : null}
            </div>
            {!compact ? (
              <span className="rounded-lg bg-emerald-600/10 px-2 py-1 text-[10px] font-bold text-emerald-800 transition group-hover:bg-emerald-600 group-hover:text-white">
                Kelola
              </span>
            ) : null}
          </div>
        ) : (
          <p className="mt-2 truncate text-xs font-medium text-slate-400">
            {slot.reason ?? 'Tidak tersedia'}
          </p>
        )}
      </button>
    );
  }

  return (
    <div className="space-y-5">
      {/* Ringkasan Cepat Slot Hari / Minggu Dipilih */}
      <div
        data-testid="schedule-summary-strip"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div className="rounded-2xl border border-emerald-300 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600">Masih Kosong</p>
            <span className="flex size-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Sparkles className="size-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-2xl font-black text-emerald-800">
            {slotStats.available}{' '}
            <span className="text-sm font-semibold text-slate-500">slot</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-600">Putih aksen hijau · siap dipesan</p>
        </div>

        <div className="rounded-2xl border border-blue-300 bg-blue-50/75 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600">Terkonfirmasi / Main</p>
            <span className="flex size-8 items-center justify-center rounded-xl bg-blue-600 text-white">
              <Calendar className="size-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-2xl font-black text-blue-900">
            {slotStats.booked}{' '}
            <span className="text-sm font-semibold text-slate-500">slot</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-600">Biru (Terkonfirmasi) / Ungu (Check-in)</p>
        </div>

        <div className="rounded-2xl border border-slate-300 bg-slate-100/90 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600">Selesai Main</p>
            <span className="flex size-8 items-center justify-center rounded-xl bg-slate-600 text-white">
              <CheckCircle2 className="size-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-2xl font-black text-slate-800">
            {slotStats.completed}{' '}
            <span className="text-sm font-semibold text-slate-500">slot</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-600">Abu-abu · pertandingan selesai</p>
        </div>

        <div className="rounded-2xl border border-amber-300 bg-amber-50/80 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600">Menunggu Bayar</p>
            <span className="flex size-8 items-center justify-center rounded-xl bg-amber-500 text-white">
              <Clock className="size-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-2xl font-black text-amber-800">
            {slotStats.pending}{' '}
            <span className="text-sm font-semibold text-slate-500">slot</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-600">Kuning · menunggu konfirmasi bayar</p>
        </div>

        <div className="rounded-2xl border border-rose-300 bg-rose-50/75 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-600">Slot Diblokir</p>
            <span className="flex size-8 items-center justify-center rounded-xl bg-rose-600 text-white">
              <Lock className="size-4" />
            </span>
          </div>
          <p className="mt-2 font-display text-2xl font-black text-rose-900">
            {slotStats.blackout}{' '}
            <span className="text-sm font-semibold text-slate-500">slot</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-600">Merah · tutup sementara</p>
        </div>
      </div>

      <div className="space-y-4 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1">
              <Button
                type="button"
                variant={schedule.mode === 'day' ? 'default' : 'ghost'}
                size="sm"
                className={cn(
                  'h-8 rounded-lg px-3.5 text-xs font-bold',
                  schedule.mode === 'day'
                    ? 'bg-blue-600 text-white shadow-xs hover:bg-blue-700'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900',
                )}
                onClick={() => navigateTo('day', schedule.anchorDate)}
              >
                Harian
              </Button>
              <Button
                type="button"
                variant={schedule.mode === 'week' ? 'default' : 'ghost'}
                size="sm"
                className={cn(
                  'h-8 rounded-lg px-3.5 text-xs font-bold',
                  schedule.mode === 'week'
                    ? 'bg-blue-600 text-white shadow-xs hover:bg-blue-700'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900',
                )}
                onClick={() => navigateTo('week', schedule.anchorDate)}
              >
                Mingguan
              </Button>
            </div>

            <div className="mx-0.5 h-6 w-px bg-slate-200" />

            <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Sebelumnya"
                className="h-8 px-2 text-slate-700 hover:bg-white"
                onClick={() => navigateTo(schedule.mode, addIsoDays(schedule.anchorDate, -stepDays))}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant={schedule.anchorDate === todayDate ? 'default' : 'ghost'}
                size="sm"
                className={cn(
                  'h-8 px-3 text-xs font-bold',
                  schedule.anchorDate === todayDate
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'text-slate-700 hover:bg-white',
                )}
                onClick={() => navigateTo(schedule.mode, todayDate)}
              >
                Hari Ini
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Berikutnya"
                className="h-8 px-2 text-slate-700 hover:bg-white"
                onClick={() => navigateTo(schedule.mode, addIsoDays(schedule.anchorDate, stepDays))}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>

            <Dialog open={calendarOpen} onOpenChange={setCalendarOpen}>
              <DialogTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ml-1 border-blue-200 bg-blue-50/70 font-semibold text-blue-800 hover:border-blue-300 hover:bg-blue-100"
                  />
                }
              >
                <Calendar className="mr-1.5 size-4 text-blue-600" />
                <span>
                  {schedule.mode === 'day'
                    ? formatHeaderDate(schedule.anchorDate)
                    : `${schedule.anchorDate} s/d ${addIsoDays(schedule.anchorDate, 6)}`}
                </span>
                <span className="ml-1.5 rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                  Pilih Kalender
                </span>
              </DialogTrigger>
              <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                  <DialogTitle>Pilih Tanggal Jadwal Admin</DialogTitle>
                  <DialogDescription>
                    Klik tanggal pada kalender untuk langsung membuka jadwal hari tersebut.
                  </DialogDescription>
                </DialogHeader>
                <div className="flex flex-col items-center gap-3 pt-2">
                  <MonthCalendar
                    mode="single"
                    defaultMonth={isoToLocalDate(schedule.anchorDate)}
                    selected={isoToLocalDate(schedule.anchorDate)}
                    onSelect={(dt) => {
                      if (!dt) return;
                      setCalendarOpen(false);
                      navigateTo(schedule.mode, localDateToIso(dt));
                    }}
                  />
                  <div className="flex w-full items-center justify-between border-t border-slate-100 pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setCalendarOpen(false);
                        navigateTo(schedule.mode, todayDate);
                      }}
                    >
                      Lompat ke Hari Ini
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setCalendarOpen(false)}>
                      Tutup
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>

          <Link
            href="/admin/booking/baru"
            className={buttonVariants({
              size: 'sm',
              className: 'bg-blue-600 font-bold text-white shadow-xs hover:bg-blue-700',
            })}
          >
            <Plus className="mr-1.5 size-4" />
            Booking di Tempat
          </Link>
        </div>

        {/* Strip Pilih Cepat Tanggal (14 Hari) */}
        <div className="border-t border-slate-100 pt-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              Pilih cepat tanggal (klik hari yang diinginkan):
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Geser strip tanggal ke kiri"
                onClick={() => scrollDateStrip(-260)}
                className="size-7 rounded-lg"
              >
                <ChevronLeft className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Geser strip tanggal ke kanan"
                onClick={() => scrollDateStrip(260)}
                className="size-7 rounded-lg"
              >
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>

          <div
            ref={dateStripRef}
            aria-label="Pemilih cepat tanggal admin"
            className="flex gap-2 overflow-x-auto pb-1"
          >
            {quickDateStrip.map((d) => {
              const active = d.iso === schedule.anchorDate;
              const isToday = d.iso === todayDate;
              return (
                <button
                  key={d.iso}
                  type="button"
                  data-admin-date={d.iso}
                  onClick={() => navigateTo(schedule.mode, d.iso)}
                  className={cn(
                    'relative flex min-w-[68px] shrink-0 flex-col items-center rounded-xl border px-2.5 py-2 text-center transition-all',
                    active
                      ? 'border-blue-600 bg-blue-600 text-white shadow-md shadow-blue-600/20'
                      : d.isWeekend
                        ? 'border-blue-100 bg-blue-50/40 text-slate-800 hover:border-blue-300 hover:bg-blue-50'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-slate-50',
                  )}
                >
                  {isToday ? (
                    <span
                      aria-label="Hari ini"
                      className={cn(
                        'absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full',
                        active ? 'bg-emerald-300' : 'bg-emerald-500',
                      )}
                    />
                  ) : null}
                  <span
                    className={cn(
                      'text-[10px] font-semibold uppercase',
                      active ? 'text-blue-100' : d.isWeekend ? 'text-blue-600' : 'text-slate-500',
                    )}
                  >
                    {d.day}
                  </span>
                  <span className="mt-0.5 text-base font-black leading-tight tabular-nums">
                    {d.num}
                  </span>
                  <span
                    className={cn(
                      'text-[10px] font-medium',
                      active ? 'text-blue-100' : 'text-slate-500',
                    )}
                  >
                    {d.month}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-slate-200 bg-slate-50/90 px-4 py-3 text-xs font-medium text-slate-700">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
          Keterangan Warna:
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3.5 rounded-sm border border-emerald-400 border-l-4 border-l-emerald-500 bg-white" />
          Masih Kosong (Tersedia)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3.5 rounded-sm border border-blue-400 border-l-4 border-l-blue-600 bg-blue-100" />
          Terkonfirmasi
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3.5 rounded-sm border border-violet-400 border-l-4 border-l-violet-600 bg-violet-100" />
          Sedang Main (Check-in)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3.5 rounded-sm border border-slate-400 border-l-4 border-l-slate-500 bg-slate-200" />
          Selesai
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3.5 rounded-sm border border-amber-400 border-l-4 border-l-amber-500 bg-amber-100" />
          Menunggu Bayar
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3.5 rounded-sm border border-rose-400 border-l-4 border-l-rose-600 bg-rose-100" />
          Diblokir
        </span>
      </div>

      {schedule.mode === 'day' ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 border-t-4 border-t-blue-600 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/75 px-5 py-3.5">
            <div>
              <h2 className="font-display text-base font-extrabold text-slate-900">
                Jadwal Lapangan · {formatHeaderDate(schedule.anchorDate)}
              </h2>
              <p className="text-xs text-slate-500">
                Klik slot hijau untuk catat booking kasir / blokir jam, atau klik slot biru/kuning
                untuk membuka rincian pesanan.
              </p>
            </div>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-800">
              {slotStats.available} Kosong · {slotStats.booked + slotStats.pending} Aktif ·{' '}
              {slotStats.completed} Selesai
            </span>
          </div>

          <div className="p-5">
            {!schedule.days[0]?.isOpen ? (
              <p className="py-10 text-center text-sm font-medium text-slate-500">
                Lapangan tutup pada hari ini sesuai pengaturan jam operasional.
              </p>
            ) : (
              (() => {
                const day = schedule.days[0]!;
                const sessions = [
                  {
                    id: 'pagi',
                    title: 'Sesi Pagi (06:00 – 11:00 WIB)',
                    icon: Sunrise,
                    iconClass: 'bg-amber-50 text-amber-600',
                    slots: day.slots.filter((s) => s.hour < 12),
                  },
                  {
                    id: 'siang',
                    title: 'Sesi Siang & Sore (12:00 – 17:00 WIB)',
                    icon: Sun,
                    iconClass: 'bg-sky-50 text-sky-600',
                    slots: day.slots.filter((s) => s.hour >= 12 && s.hour < 18),
                  },
                  {
                    id: 'malam',
                    title: 'Sesi Malam / Lampu (18:00 – 00:00 WIB)',
                    icon: Moon,
                    iconClass: 'bg-indigo-50 text-indigo-700',
                    slots: day.slots.filter((s) => s.hour >= 18),
                  },
                ].filter((group) => group.slots.length > 0);

                if (sessions.length === 0) {
                  return (
                    <p className="py-10 text-center text-sm text-slate-500">
                      Belum ada slot jadwal yang tersedia untuk tanggal ini.
                    </p>
                  );
                }

                return (
                  <div className="space-y-6">
                    {sessions.map((session) => {
                      const SessionIcon = session.icon;
                      const availCount = session.slots.filter(
                        (s) => !s.booking && !s.blackout && s.status === 'AVAILABLE',
                      ).length;
                      return (
                        <div key={session.id} className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={cn(
                                  'flex size-7 items-center justify-center rounded-lg',
                                  session.iconClass,
                                )}
                              >
                                <SessionIcon className="size-4" />
                              </span>
                              <h3 className="text-sm font-extrabold text-slate-800">
                                {session.title}
                              </h3>
                            </div>
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                              {availCount} dari {session.slots.length} tersedia
                            </span>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {session.slots.map((slot) => renderSlotButton(day.date, slot, false))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {schedule.days.map((day) => {
            const isTodayCard = day.date === todayDate;
            const dayAvail = day.isOpen
              ? day.slots.filter((s) => !s.booking && !s.blackout && s.status === 'AVAILABLE')
                  .length
              : 0;
            const dayBooked = day.isOpen ? day.slots.filter((s) => Boolean(s.booking)).length : 0;

            return (
              <div
                key={day.date}
                className={cn(
                  'overflow-hidden rounded-2xl border bg-white shadow-sm',
                  isTodayCard ? 'border-blue-300 ring-1 ring-blue-200' : 'border-slate-200',
                )}
              >
                <div
                  className={cn(
                    'flex items-center justify-between gap-2 border-b px-4 py-3',
                    isTodayCard
                      ? 'border-blue-200 bg-blue-50/80'
                      : 'border-slate-100 bg-slate-50/80',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => navigateTo('day', day.date)}
                    className="text-left text-xs font-extrabold text-slate-900 hover:text-blue-700 hover:underline sm:text-sm"
                  >
                    {formatHeaderDate(day.date)}
                  </button>
                  {day.isOpen ? (
                    <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-slate-700 ring-1 ring-slate-200">
                      {dayAvail} kosong · {dayBooked} isi
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      Tutup
                    </span>
                  )}
                </div>
                <div className="p-3">
                  {!day.isOpen ? (
                    <p className="py-6 text-center text-xs text-slate-400">Tutup</p>
                  ) : (
                    <div className="space-y-2">
                      {day.slots.map((slot) => renderSlotButton(day.date, slot, true))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Dialog slot kosong: Walk-in atau Blokir */}
      <Dialog open={emptySlot !== null} onOpenChange={(open) => !open && setEmptySlot(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="pr-6">
              Kelola Slot Kosong ({emptySlot?.date} · {emptySlot?.slot.label})
            </DialogTitle>
            <DialogDescription>
              Pilih untuk mencatat booking di tempat (kasir) atau memblokir slot (maintenance,
              turnamen, acara).
            </DialogDescription>
          </DialogHeader>

          {emptySlot ? (
            <div className="space-y-5">
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4">
                <p className="text-sm font-semibold text-blue-950">
                  Booking di Tempat (Datang Langsung)
                </p>
                <p className="mt-1 text-xs text-blue-800">
                  Catat pesanan langsung di loket kasir mulai jam {emptySlot.slot.label}.
                </p>
                <Link
                  href={`/admin/booking/baru?date=${encodeURIComponent(emptySlot.date)}&hour=${emptySlot.slot.hour}`}
                  className={buttonVariants({ size: 'sm', className: 'mt-3' })}
                >
                  <Plus className="mr-1.5 size-4" />
                  Buat Booking di Tempat pada Jam Ini
                </Link>
              </div>

              <form
                action={createBlkAction}
                className="space-y-4 overflow-hidden rounded-lg border border-slate-200 p-4"
              >
                <input type="hidden" name="date" value={emptySlot.date} />
                <input type="hidden" name="startHour" value={emptySlot.slot.hour} />

                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Ban className="size-4 text-slate-600" />
                  <span>Blokir Slot (Blackout)</span>
                </div>

                {createBlkState?.error && !createBlkState.ok ? (
                  <p className="rounded-md bg-red-50 p-2 text-xs text-red-700">
                    {createBlkState.error}
                  </p>
                ) : null}

                <Field>
                  <FieldLabel htmlFor="blkHours">Durasi Blokir (jam)</FieldLabel>
                  <Input
                    id="blkHours"
                    name="hours"
                    type="number"
                    min={1}
                    max={12}
                    required
                    value={blackoutHours}
                    onChange={(e) => setBlackoutHours(e.target.value)}
                  />
                </Field>

                <Field>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <FieldLabel htmlFor="blkReason">Alasan Blokir *</FieldLabel>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {['Maintenance', 'Turnamen', 'Acara'].map((preset) => (
                        <Button
                          key={preset}
                          type="button"
                          variant={blackoutReason.trim() === preset ? 'default' : 'outline'}
                          size="xs"
                          onClick={() => setBlackoutReason(preset)}
                        >
                          {preset}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <Input
                    id="blkReason"
                    name="reason"
                    required
                    minLength={3}
                    placeholder="Contoh: Perawatan rumput / Turnamen internal"
                    value={blackoutReason}
                    onChange={(e) => setBlackoutReason(e.target.value)}
                  />
                </Field>

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setEmptySlot(null)}>
                    Tutup
                  </Button>
                  <Button type="submit" disabled={isCreateBlkPending}>
                    {isCreateBlkPending ? 'Memblokir...' : 'Simpan Blokir Slot'}
                  </Button>
                </div>
              </form>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog slot terisi booking */}
      <Dialog open={occupiedSlot !== null} onOpenChange={(open) => !open && setOccupiedSlot(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Detail Slot Terisi ({occupiedSlot?.slot.booking?.code})</DialogTitle>
            <DialogDescription>
              {occupiedSlot?.date} ·{' '}
              {occupiedSlot?.slot.booking
                ? formatJakartaTimeRange(
                    occupiedSlot.slot.booking.startAt,
                    occupiedSlot.slot.booking.endAt,
                  )
                : ''}
            </DialogDescription>
          </DialogHeader>
          {occupiedSlot?.slot.booking ? (
            <div className="space-y-4 text-sm">
              <div className="grid gap-2 rounded-lg bg-slate-50 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-slate-500">Pelanggan</p>
                  <p className="font-semibold text-slate-900">
                    {occupiedSlot.slot.booking.customerName}
                  </p>
                  <p className="text-xs text-slate-600">
                    {occupiedSlot.slot.booking.customerPhone}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Status &amp; Pembayaran</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <BookingStatusBadge status={occupiedSlot.slot.booking.status} />
                    <PaymentStatusBadge status={occupiedSlot.slot.booking.paymentStatus} />
                  </div>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Sudah Dibayar / Total</p>
                  <p className="font-semibold">
                    {formatIdr(occupiedSlot.slot.booking.paidAmount)} /{' '}
                    {formatIdr(occupiedSlot.slot.booking.totalAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Sisa Tagihan</p>
                  <p className="font-semibold text-amber-700">
                    {formatIdr(occupiedSlot.slot.booking.remainingAmount)}
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setOccupiedSlot(null)}>
                  Tutup
                </Button>
                <Link
                  href={`/admin/booking/${encodeURIComponent(occupiedSlot.slot.booking.code)}`}
                  className={buttonVariants()}
                >
                  Buka Rincian & Aksi
                </Link>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog slot diblokir (blackout) */}
      <Dialog open={blackoutSlot !== null} onOpenChange={(open) => !open && setBlackoutSlot(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Jam Diblokir Sementara</DialogTitle>
            <DialogDescription>
              Slot ini sedang ditutup dan tidak bisa dipesan melalui website maupun langsung di
              kasir.
            </DialogDescription>
          </DialogHeader>
          {blackoutSlot?.slot.blackout ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
                <p className="text-xs text-slate-500">Rentang Waktu</p>
                <p className="font-semibold text-slate-900">
                  {formatJakartaTimeRange(
                    blackoutSlot.slot.blackout.startAt,
                    blackoutSlot.slot.blackout.endAt,
                  )}
                </p>
                <p className="mt-2 text-xs text-slate-500">Alasan</p>
                <p className="font-medium text-slate-800">{blackoutSlot.slot.blackout.reason}</p>
              </div>
              <form action={delBlkAction} className="flex justify-end gap-2">
                <input type="hidden" name="blackoutId" value={blackoutSlot.slot.blackout.id} />
                <Button type="button" variant="outline" onClick={() => setBlackoutSlot(null)}>
                  Tutup
                </Button>
                <Button type="submit" variant="destructive" disabled={isDelBlkPending}>
                  <Unlock className="mr-1.5 size-4" />
                  {isDelBlkPending ? 'Membuka...' : 'Buka Blokir Slot'}
                </Button>
              </form>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
