'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Ban, Calendar, ChevronLeft, ChevronRight, Lock, Plus, Unlock } from 'lucide-react';
import { toast } from 'sonner';
import { formatIdr, formatJakartaTimeRange } from '@/lib/format';
import { getBookingStatusMeta } from '@/lib/labels';
import {
  createBlackoutAction,
  deleteBlackoutAction,
  type AdminActionState,
} from '@/modules/admin/actions';
import type { AdminScheduleRangeResult, AdminScheduleSlot } from '@/modules/admin/booking-service';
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

function addIsoDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

const SHORT_DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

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

  function navigateTo(nextMode: 'day' | 'week', nextDate: string) {
    router.push(`/admin/jadwal?mode=${nextMode}&date=${encodeURIComponent(nextDate)}`);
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
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-blue-100 bg-white p-4 shadow-sm">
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
            onClick={() => navigateTo(schedule.mode, addIsoDays(schedule.anchorDate, -stepDays))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigateTo(schedule.mode, todayDate)}
          >
            Hari Ini
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigateTo(schedule.mode, addIsoDays(schedule.anchorDate, stepDays))}
          >
            <ChevronRight className="size-4" />
          </Button>
          <span className="ml-2 flex items-center gap-1.5 text-sm font-semibold text-slate-800">
            <Calendar className="size-4 text-blue-600" />
            {schedule.mode === 'day'
              ? formatHeaderDate(schedule.anchorDate)
              : `${schedule.anchorDate} s/d ${addIsoDays(schedule.anchorDate, 6)}`}
          </span>
        </div>

        <Link href="/admin/booking/baru" className={buttonVariants({ size: 'sm' })}>
          <Plus className="mr-1.5 size-4" />
          Booking di Tempat
        </Link>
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
                <p className="text-sm font-bold text-slate-900">{formatHeaderDate(day.date)}</p>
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
