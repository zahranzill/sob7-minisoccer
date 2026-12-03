'use client';

import { useActionState, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Banknote,
  CalendarDays,
  CheckCircle2,
  Clock,
  Landmark,
  Moon,
  Search,
  UserCheck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatIdr } from '@/lib/format';
import { createWalkinBookingAction, type AdminActionState } from '@/modules/admin/actions';
import { calculateMinimumDp } from '@/modules/booking/pricing';
import type { DayScheduleResponse } from '@/modules/booking/schedule';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

interface LookupCustomer {
  id: string;
  name: string;
  phone: string;
}

export function WalkinBookingForm({
  initialDate,
  initialHour,
  initialSchedule,
}: {
  initialDate: string;
  initialHour: number | null;
  initialSchedule: DayScheduleResponse;
}) {
  const [date, setDate] = useState(initialDate);
  const [selectedHours, setSelectedHours] = useState<number[]>(
    initialHour !== null ? [initialHour] : [],
  );
  const [extendLateNight24, setExtendLateNight24] = useState(false);
  const [durationWarning, setDurationWarning] = useState<string | null>(null);
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    searched: boolean;
    customer: LookupCustomer | null;
    error: string | null;
  }>({ searched: false, customer: null, error: null });
  const [lookingUp, setLookingUp] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'transfer' | ''>('');
  const [paymentChoice, setPaymentChoice] = useState<'FULL' | 'DP'>('FULL');
  const [customDp, setCustomDp] = useState('');

  const [state, formAction, isPending] = useActionState<AdminActionState | undefined, FormData>(
    createWalkinBookingAction,
    undefined,
  );

  const { data: schedule, isFetching } = useQuery<DayScheduleResponse>({
    queryKey: ['admin-walkin-schedule', date],
    queryFn: async () => {
      const res = await fetch(`/api/schedule?date=${encodeURIComponent(date)}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error('Gagal memuat jadwal');
      }
      return (await res.json()) as DayScheduleResponse;
    },
    initialData: date === initialDate ? initialSchedule : undefined,
  });

  const sortedHours = useMemo(() => [...selectedHours].sort((a, b) => a - b), [selectedHours]);
  const maxBookingHours = schedule?.maxBookingHours ?? 2;
  const isLateNight22Selected =
    sortedHours.length === 1 && sortedHours[0] === 22 && maxBookingHours >= 2;
  const lateNightExtension = schedule?.lateNightExtension;
  const isExtendTo24Active =
    isLateNight22Selected && extendLateNight24 && Boolean(lateNightExtension?.available);

  const totalAmount = useMemo(() => {
    if (!schedule) return 0;
    const base = sortedHours.reduce((acc, h) => {
      const slot = schedule.slots.find((s) => s.hour === h);
      return acc + (slot?.pricePerHour ?? 0);
    }, 0);
    return base + (isExtendTo24Active ? (lateNightExtension?.pricePerHour ?? 0) : 0);
  }, [schedule, sortedHours, isExtendTo24Active, lateNightExtension]);

  const minDpAmount = useMemo(() => {
    if (!schedule || totalAmount <= 0) return 0;
    return calculateMinimumDp(totalAmount, {
      mode: schedule.dpMode,
      minPercent: schedule.dpMinPercent,
      minAmount: schedule.dpMinAmount,
    });
  }, [schedule, totalAmount]);

  async function handleLookupPhone() {
    if (!customerPhone.trim()) return;
    setLookingUp(true);
    try {
      const res = await fetch(
        `/api/admin/customers/lookup?phone=${encodeURIComponent(customerPhone.trim())}`,
      );
      const json = (await res.json()) as { customer?: LookupCustomer | null; error?: string };
      if (!res.ok) {
        setLookupResult({
          searched: true,
          customer: null,
          error: json.error ?? 'Gagal memeriksa nomor HP.',
        });
        return;
      }
      if (json.customer) {
        setCustomerName(json.customer.name);
        setCustomerPhone(json.customer.phone);
        setLookupResult({ searched: true, customer: json.customer, error: null });
      } else {
        setLookupResult({ searched: true, customer: null, error: null });
      }
    } catch {
      setLookupResult({
        searched: true,
        customer: null,
        error: 'Kesalahan jaringan saat mencari pelanggan.',
      });
    } finally {
      setLookingUp(false);
    }
  }

  function handleToggleHour(hour: number) {
    setExtendLateNight24(false);
    setDurationWarning(null);
    setSelectedHours((prev) => {
      if (prev.includes(hour)) {
        return prev.filter((h) => h !== hour);
      }
      if (prev.length === 0) {
        return [hour];
      }
      const next = [...prev, hour].sort((a, b) => a - b);
      for (let i = 1; i < next.length; i += 1) {
        if (next[i]! !== next[i - 1]! + 1) {
          return [hour];
        }
      }
      if (next.length > maxBookingHours) {
        setDurationWarning(`Maksimal durasi booking adalah ${maxBookingHours} jam per transaksi.`);
        return prev;
      }
      return next;
    });
  }

  const startHour = sortedHours[0] ?? '';
  const hoursCount = isExtendTo24Active ? 2 : sortedHours.length;
  const effectivePayNow =
    paymentChoice === 'FULL' ? totalAmount : Number(customDp || minDpAmount || 0);

  return (
    <form action={formAction} className="grid gap-6 lg:grid-cols-12">
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="startHour" value={startHour} />
      <input type="hidden" name="hours" value={hoursCount} />
      <input type="hidden" name="paymentChoice" value={paymentChoice} />
      <input type="hidden" name="paymentMethod" value={paymentMethod} />

      <div className="space-y-6 lg:col-span-8">
        {state?.error && !state.ok ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <p className="font-semibold">{state.error}</p>
            {state.suggestions && state.suggestions.length > 0 ? (
              <ul className="mt-2 list-disc pl-5 text-xs">
                {state.suggestions.map((s) => (
                  <li key={`${s.date}-${s.startHour}`}>
                    Saran tersedia: {s.date} · {s.label} ({formatIdr(s.totalAmount)})
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {/* Langkah 1 */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-xs font-extrabold text-white">
              1
            </span>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Data Pelanggan</h2>
              <p className="text-xs text-slate-500">
                Cari nomor HP jika pelanggan sudah pernah mendaftar, atau isi langsung untuk tamu
                baru.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="walkinPhone">Nomor HP Pelanggan *</FieldLabel>
              <div className="flex gap-2">
                <Input
                  id="walkinPhone"
                  name="customerPhone"
                  required
                  placeholder="0812... atau +62812..."
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleLookupPhone}
                  disabled={lookingUp || !customerPhone.trim()}
                >
                  <Search className="mr-1.5 size-4" />
                  {lookingUp ? 'Mencari...' : 'Cari'}
                </Button>
              </div>
              {state?.fieldErrors?.customerPhone?.[0] ? (
                <FieldError>{state.fieldErrors.customerPhone[0]}</FieldError>
              ) : null}
            </Field>

            <Field>
              <FieldLabel htmlFor="walkinName">Nama Pelanggan / Tim *</FieldLabel>
              <Input
                id="walkinName"
                name="customerName"
                required
                minLength={2}
                placeholder="Nama lengkap atau nama tim"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
              {state?.fieldErrors?.customerName?.[0] ? (
                <FieldError>{state.fieldErrors.customerName[0]}</FieldError>
              ) : null}
            </Field>
          </div>

          {lookupResult.error ? (
            <p className="text-xs text-red-600">{lookupResult.error}</p>
          ) : lookupResult.searched ? (
            lookupResult.customer ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                <UserCheck className="size-4 shrink-0" />
                <span>
                  Akun terdaftar ditemukan: <strong>{lookupResult.customer.name}</strong> (
                  {lookupResult.customer.phone}). Pesanan otomatis ditautkan ke akunnya.
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                <UserPlus className="size-4 shrink-0" />
                <span>
                  Belum terdaftar di aplikasi — pesanan dicatat sebagai tamu langsung memakai nama
                  dan nomor HP di atas.
                </span>
              </div>
            )
          ) : null}
        </motion.div>

        {/* Langkah 2 */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-xs font-extrabold text-white">
                2
              </span>
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Pilih Tanggal &amp; Jam</h2>
                <p className="text-xs text-slate-500">
                  Klik jam bermain yang masih kosong secara berurutan.
                </p>
              </div>
            </div>
            <Input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setSelectedHours([]);
                setExtendLateNight24(false);
                setDurationWarning(null);
              }}
              className="w-auto"
            />
          </div>

          {durationWarning ? (
            <div
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800"
            >
              {durationWarning}
            </div>
          ) : null}

          {isFetching && !schedule ? (
            <p className="text-sm text-slate-500">Memuat jadwal...</p>
          ) : !schedule?.isOpen ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
              Lapangan tutup pada tanggal ini.
            </p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {schedule.slots.map((slot) => {
                const isSelected = selectedHours.includes(slot.hour);
                const isAvailable = slot.status === 'AVAILABLE';
                return (
                  <button
                    key={slot.hour}
                    type="button"
                    disabled={!isAvailable}
                    onClick={() => handleToggleHour(slot.hour)}
                    className={cn(
                      'rounded-xl border p-3 text-left text-xs transition-all',
                      isSelected
                        ? 'border-blue-600 bg-blue-600 text-white shadow-md shadow-blue-600/20'
                        : isAvailable
                          ? 'border-blue-200 bg-white text-slate-800 hover:border-blue-400 hover:bg-blue-50'
                          : 'border-slate-100 bg-slate-100 text-slate-400 cursor-not-allowed',
                    )}
                  >
                    <p className="font-mono font-bold">{slot.label}</p>
                    <p className="mt-1 font-medium">
                      {isAvailable
                        ? slot.pricePerHour
                          ? formatIdr(slot.pricePerHour)
                          : 'Tersedia'
                        : (slot.reason ?? 'Tidak tersedia')}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {isLateNight22Selected ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs">
              <div className="flex items-start gap-2">
                <Moon className="mt-0.5 size-4 shrink-0 text-blue-600" />
                <div>
                  <p className="font-bold text-slate-900">Booking Terakhir Mulai 22:00</p>
                  <p className="text-slate-600">
                    Operasional tutup 23:00, namun booking mulai 22:00 dapat lanjut 2 jam s.d. 24:00
                    WIB.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={!isExtendTo24Active ? 'default' : 'outline'}
                  onClick={() => setExtendLateNight24(false)}
                  className="rounded-lg text-xs"
                >
                  1 Jam (22:00–23:00)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={isExtendTo24Active ? 'default' : 'outline'}
                  disabled={!lateNightExtension?.available}
                  onClick={() => setExtendLateNight24(true)}
                  className="rounded-lg text-xs"
                >
                  {lateNightExtension?.available && lateNightExtension.pricePerHour !== null
                    ? `2 Jam (22:00–24:00) · +${formatIdr(lateNightExtension.pricePerHour)}`
                    : `2 Jam s.d. 24:00 (${lateNightExtension?.reason ?? 'Penuh'})`}
                </Button>
              </div>
            </div>
          ) : null}
        </motion.div>

        {/* Langkah 3 */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm space-y-5"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-xs font-extrabold text-white">
              3
            </span>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Metode &amp; Skema Pembayaran
              </h2>
              <p className="text-xs text-slate-500">
                Pilih metode pembayaran yang dipakai pelanggan (Tunai di Kasir atau Transfer Bank
                Manual), lalu tentukan bayar Lunas atau DP.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              1. Pilih Metode Pembayaran *
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('cash')}
                className={cn(
                  'flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition-all',
                  paymentMethod === 'cash'
                    ? 'border-emerald-600 bg-emerald-50/70 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-blue-300',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                    paymentMethod === 'cash'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600',
                  )}
                >
                  <Banknote className="size-5" />
                </span>
                <div>
                  <p className="text-sm font-extrabold text-slate-900">Tunai di Kasir</p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Pelanggan menyerahkan uang tunai langsung ke kasir loket.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('transfer')}
                className={cn(
                  'flex items-start gap-3 rounded-2xl border-2 p-4 text-left transition-all',
                  paymentMethod === 'transfer'
                    ? 'border-blue-600 bg-blue-50/70 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-blue-300',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                    paymentMethod === 'transfer'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-600',
                  )}
                >
                  <Landmark className="size-5" />
                </span>
                <div>
                  <p className="text-sm font-extrabold text-slate-900">
                    Transfer Bank Manual (Rekening Owner)
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Pelanggan transfer ke rekening Owner di kasir dan mutasi/bukti telah dicek.
                  </p>
                </div>
              </button>
            </div>
            {paymentMethod === '' ? (
              <p className="text-xs font-medium text-amber-700">
                Silakan pilih salah satu metode pembayaran di atas terlebih dahulu (Tunai di Kasir
                atau Transfer Bank Manual).
              </p>
            ) : null}
          </div>

          <div className="space-y-2.5 border-t border-slate-100 pt-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              2. Pilih Skema Tagihan
            </p>
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant={paymentChoice === 'FULL' ? 'default' : 'outline'}
                onClick={() => setPaymentChoice('FULL')}
                className="rounded-xl"
              >
                Bayar Lunas ({formatIdr(totalAmount)})
              </Button>
              <Button
                type="button"
                variant={paymentChoice === 'DP' ? 'default' : 'outline'}
                onClick={() => {
                  setPaymentChoice('DP');
                  if (!customDp && minDpAmount > 0) {
                    setCustomDp(String(minDpAmount));
                  }
                }}
                className="rounded-xl"
              >
                Bayar DP (min {formatIdr(minDpAmount)})
              </Button>
            </div>
          </div>

          {paymentChoice === 'DP' ? (
            <Field>
              <FieldLabel htmlFor="walkinCashAmount">
                Nominal DP Diterima {paymentMethod === 'transfer' ? 'via Transfer Bank' : '(Tunai)'}{' '}
                (Rp)
              </FieldLabel>
              <Input
                id="walkinCashAmount"
                name="cashAmount"
                type="number"
                min={minDpAmount || 1}
                max={totalAmount || undefined}
                required
                value={customDp || String(minDpAmount || '')}
                onChange={(e) => setCustomDp(e.target.value)}
              />
            </Field>
          ) : null}

          <Field>
            <FieldLabel htmlFor="walkinNotes">Catatan Kasir (opsional)</FieldLabel>
            <Input
              id="walkinNotes"
              name="notes"
              placeholder={
                paymentMethod === 'transfer'
                  ? 'Contoh: Transfer masuk a.n. Tim A ke rekening BCA Owner'
                  : 'Contoh: Pembayaran diterima langsung di loket'
              }
            />
          </Field>
        </motion.div>
      </div>

      {/* Ringkasan Sticky Kanan */}
      <aside className="lg:col-span-4">
        <div className="sticky top-24 space-y-5 rounded-2xl border border-blue-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Wallet className="h-5 w-5 text-blue-600" />
            <h3 className="text-base font-extrabold text-slate-900">Ringkasan Pesanan</h3>
          </div>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <CalendarDays className="h-4 w-4" />
                Tanggal
              </span>
              <span className="font-mono font-bold text-slate-900">{date}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <Clock className="h-4 w-4" />
                Jam Main
              </span>
              <span className="font-semibold text-slate-900">
                {hoursCount > 0
                  ? `${String(startHour).padStart(2, '0')}:00–${String(
                      Number(startHour) + hoursCount,
                    ).padStart(2, '0')}:00 (${hoursCount}j)`
                  : 'Belum dipilih'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Metode Bayar</span>
              <span
                className={cn(
                  'rounded-full px-2.5 py-0.5 text-xs font-bold',
                  paymentMethod === 'transfer'
                    ? 'bg-blue-100 text-blue-800'
                    : paymentMethod === 'cash'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800',
                )}
              >
                {paymentMethod === 'transfer'
                  ? 'Transfer Bank'
                  : paymentMethod === 'cash'
                    ? 'Tunai di Kasir'
                    : 'Belum dipilih'}
              </span>
            </div>

            <div className="border-t border-slate-100 pt-3 flex items-center justify-between">
              <span className="text-slate-600">Total Biaya Sewa</span>
              <span className="text-base font-extrabold text-slate-900">
                {formatIdr(totalAmount)}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-600">Dibayar Sekarang</span>
              <span className="text-lg font-black text-blue-700">{formatIdr(effectivePayNow)}</span>
            </div>

            {paymentChoice === 'DP' && totalAmount > effectivePayNow && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-amber-700">Sisa Pelunasan Nanti</span>
                <span className="font-bold text-amber-800">
                  {formatIdr(Math.max(0, totalAmount - effectivePayNow))}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 pt-2">
            <Button
              type="submit"
              size="lg"
              disabled={isPending || hoursCount === 0 || !paymentMethod}
              className="w-full rounded-xl bg-blue-600 font-bold text-white hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100"
            >
              <CheckCircle2 className="mr-2 size-4" />
              {isPending ? 'Menyimpan...' : 'Simpan & Konfirmasi Booking di Tempat'}
            </Button>
            {(hoursCount === 0 || !paymentMethod) && (
              <p className="text-center text-[11px] font-medium text-slate-500">
                {hoursCount === 0
                  ? 'Pilih minimal 1 jam bermain di Langkah 2.'
                  : 'Pilih metode pembayaran (Tunai atau Transfer Bank) di Langkah 3.'}
              </p>
            )}
            <Link
              href="/admin/jadwal"
              className={buttonVariants({ variant: 'outline', className: 'w-full rounded-xl' })}
            >
              Batal
            </Link>
          </div>
        </div>
      </aside>
    </form>
  );
}
