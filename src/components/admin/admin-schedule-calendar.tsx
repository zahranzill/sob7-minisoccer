'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Ban, Calendar, ChevronLeft, ChevronRight, Lock, Plus, Unlock } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from 'cn';
import {
  addIsoDays,
  formatIdr,
  formatJakartaTimeRange,
  isoToLocalDate,
  localDateToIso,
} from '@/lib/format';
import { getBookingStatusMeta } from '@/lib/labels';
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

  function navigateTo(nextMode: 'day' | 'week', nextDate: string) {
    router.push(`/admin/jadwal?mode=${nextMode}&date=${encodeURIComponent(nextDate)}`);
  }

  function scrollDateStrip(offsetPx: number) {
    dateStripRef.current?.scrollBy({ left: offsetPx, behavior: 'smooth' });
  }

  function renderSlotButton(dateIso: string, slot: AdminScheduleSlot, compact: boolean) {
    const isBooked = Boolean(slot.booking);
    const isBlackout = Boolean(slot.blackout);

    let styleClass =
      'border-emerald-200 bg-emerald-50/70 text-emerald-950 hover:border-blue-400 hover:bg-blue-50';
    let labelText = slot.pricePerHour ? formatIdr(slot.pricePerHour) : 'Tersedia';

    if (isBlackout) {
      styleClass = 'border-slate-300 bg-slate-200 text-slate-800 hover:bg-slate-300';
      labelText = `Diblokir: ${slot.blackout!.reason}`;
    } else if (isBooked && slot.booking) {
      styleClass =
        slot.booking.status === 'PENDING_PAYMENT'
          ? 'border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100'
          : 'border-blue-300 bg-blue-50 text-blue-950 hover:bg-blue-100';
      labelText = `${slot.booking.code} · ${slot.booking.customerName}`;
    } else if (slot.status === 'UNAVAILABLE') {
      styleClass = 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed';
      labelText = slot.reason ?? 'Tidak tersedia';
    }

    return (
      <button
        key={`${dateIso}-${slot.hour}`}
        type="button"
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
        className={`w-full rounded-lg border p-2.5 text-left transition-colors ${styleClass}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-bold">{slot.label}</span>
          {!compact && slot.booking ? (
            <Badge variant="outline" className="text-[10px]">
              {getBookingStatusMeta(slot.booking.status).label}
            </Badge>
          ) : null}
          {!compact && isBlackout ? <Lock className="size-3.5 text-slate-600" /> : null}
        </div>
        <p className="mt-1 truncate text-xs font-medium">{labelText}</p>
      </button>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4 rounded-xl border border-blue-100 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={schedule.mode === 'day' ? 'default' : 'outline'}
              size="sm"
              onClick={() => navigateTo('day', schedule.anchorDate)}
            >
              Harian
            </Button>
            <Button
              type="button"
              variant={schedule.mode === 'week' ? 'default' : 'outline'}
              size="sm"
              onClick={() => navigateTo('week', schedule.anchorDate)}
            >
              Mingguan
            </Button>
            <div className="mx-1 h-5 w-px bg-slate-200" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Sebelumnya"
              onClick={() => navigateTo(schedule.mode, addIsoDays(schedule.anchorDate, -stepDays))}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              variant={schedule.anchorDate === todayDate ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => navigateTo(schedule.mode, todayDate)}
            >
              Hari Ini
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Berikutnya"
              onClick={() => navigateTo(schedule.mode, addIsoDays(schedule.anchorDate, stepDays))}
            >
              <ChevronRight className="size-4" />
            </Button>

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

          <Link href="/admin/booking/baru" className={buttonVariants({ size: 'sm' })}>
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

      <div className="flex flex-wrap gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded border border-emerald-300 bg-emerald-50" /> Tersedia (klik
          untuk booking di tempat / blokir)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded border border-amber-300 bg-amber-50" /> Menunggu Bayar
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded border border-blue-300 bg-blue-50" /> Terkonfirmasi /
          Check-in
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded border border-slate-400 bg-slate-200" /> Diblokir (Tutup
          Sementara)
        </span>
      </div>

      {schedule.mode === 'day' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          {!schedule.days[0]?.isOpen ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Lapangan tutup pada hari ini sesuai pengaturan jam operasional.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {schedule.days[0].slots.map((slot) =>
                renderSlotButton(schedule.days[0]!.date, slot, false),
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {schedule.days.map((day) => (
            <div
              key={day.date}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="mb-3 border-b border-slate-100 pb-2">
                <button
                  type="button"
                  onClick={() => navigateTo('day', day.date)}
                  className="text-left text-sm font-bold text-slate-900 hover:text-blue-700 hover:underline"
                >
                  {formatHeaderDate(day.date)}
                </button>
              </div>
              {!day.isOpen ? (
                <p className="py-6 text-center text-xs text-slate-400">Tutup</p>
              ) : (
                <div className="space-y-2">
                  {day.slots.map((slot) => renderSlotButton(day.date, slot, true))}
                </div>
              )}
            </div>
          ))}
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
