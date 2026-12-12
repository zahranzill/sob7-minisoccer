'use client';

import { useActionState, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Info,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { createBookingAction, type CreateBookingActionState } from '@/modules/booking/actions';
import { formatClockRange } from '@/lib/format';
import type { HourlyPriceSegment } from '@/modules/booking/pricing';
import { Button } from '@/components/ui/button';

function formatReadableDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00+07:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

export function BookingCheckoutForm({
  date,
  startHour,
  hours,
  totalAmount,
  minDpAmount,
  holdMinutes,
  policyVersion,
  breakdown,
}: {
  date: string;
  startHour: number;
  hours: number;
  totalAmount: number;
  minDpAmount: number;
  holdMinutes: number;
  policyVersion: string;
  breakdown: HourlyPriceSegment[];
}) {
  const [paymentChoice, setPaymentChoice] = useState<'DP' | 'FULL'>('DP');
  const [state, formAction, isPending] = useActionState<
    CreateBookingActionState | undefined,
    FormData
  >(createBookingAction, undefined);

  const payNowAmount = paymentChoice === 'FULL' ? totalAmount : minDpAmount;
  const remainingLaterAmount = Math.max(0, totalAmount - payNowAmount);
  const dpRemainingAmount = Math.max(0, totalAmount - minDpAmount);

  return (
    <div className="grid gap-4 lg:grid-cols-3 lg:gap-6">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="space-y-4 lg:col-span-2"
      >
        {/* Rincian Jadwal & Harga Ringkas */}
        <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-blue-600 to-emerald-400" />
          <div className="space-y-3.5 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex size-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <CalendarDays className="size-4" />
                </span>
                <h2 className="font-display text-base font-extrabold text-slate-900 sm:text-lg">
                  Rincian Jadwal &amp; Biaya
                </h2>
              </div>
              <Link
                href={`/jadwal?tanggal=${encodeURIComponent(date)}`}
                className="text-xs font-bold text-blue-600 hover:underline"
              >
                Ganti Jadwal
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              <div className="rounded-xl border border-slate-100 bg-slate-50/90 px-3 py-2.5 sm:px-3.5">
                <p className="text-[11px] font-medium text-slate-500">Tanggal Main</p>
                <p className="mt-0.5 text-xs font-bold leading-snug text-slate-900 sm:text-sm">
                  {formatReadableDate(date)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/90 px-3 py-2.5 sm:px-3.5">
                <p className="text-[11px] font-medium text-slate-500">Jam Main ({hours} jam)</p>
                <p className="mt-0.5 font-mono text-xs font-extrabold text-blue-700 sm:text-sm">
                  {formatClockRange(startHour, hours)} WIB
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/40 px-3 sm:px-3.5">
              {breakdown.map((seg) => (
                <div
                  key={seg.hourStart}
                  className="flex items-center justify-between gap-2 py-2 text-xs sm:text-sm"
                >
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-semibold text-slate-800">
                      {seg.hourStart.slice(0, 5)} – {seg.hourEnd.slice(0, 5)}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold sm:text-[11px] ${
                        seg.isPeak ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-800'
                      }`}
                    >
                      {seg.isPeak
                        ? 'Tarif Malam'
                        : seg.label
                          ? seg.label.toLowerCase().startsWith('tarif')
                            ? seg.label
                            : `Tarif ${seg.label}`
                          : 'Tarif Reguler'}
                    </span>
                  </span>
                  <span className="font-bold tabular-nums text-slate-900">
                    Rp{seg.pricePerHour.toLocaleString('id-ID')}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50 via-sky-50 to-emerald-50/50 px-3.5 py-3 text-sm font-bold text-slate-900 sm:px-4 sm:text-base">
              <span>Total Biaya Sewa</span>
              <span className="font-display text-xl font-black tabular-nums text-blue-700 sm:text-2xl">
                Rp{totalAmount.toLocaleString('id-ID')}
              </span>
            </div>
          </div>
        </div>

        {/* Form Skema Pembayaran & Konfirmasi */}
        <form
          action={formAction}
          className="space-y-4 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm sm:p-5"
        >
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="startHour" value={startHour} />
          <input type="hidden" name="hours" value={hours} />

          {state?.error && (
            <div
              role="alert"
              className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700"
            >
              <p className="font-semibold">{state.error}</p>
              {state.suggestions && state.suggestions.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-red-800">
                    Saran Jam Terdekat yang Tersedia:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {state.suggestions.map((sug) => (
                      <Link
                        key={`${sug.date}-${sug.startHour}`}
                        href={`/booking/baru?date=${sug.date}&startHour=${sug.startHour}&hours=${sug.hours}`}
                        className="rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                      >
                        {sug.label} (Rp{sug.totalAmount.toLocaleString('id-ID')})
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex size-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <Wallet className="size-4" />
                </span>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
                    Pilih Skema Pembayaran
                  </h2>
                  <p className="text-[11px] text-slate-500 sm:text-xs">
                    Transfer Bank Manual &amp; unggah bukti bayar
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <label
                className={`relative flex cursor-pointer flex-col justify-between gap-2 rounded-2xl border-2 p-3 transition-all sm:p-4 ${
                  paymentChoice === 'DP'
                    ? 'border-blue-600 bg-blue-50/75 shadow-sm shadow-blue-900/5 ring-2 ring-blue-200/70'
                    : 'border-slate-200 bg-white hover:border-blue-300'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="paymentChoice"
                      value="DP"
                      checked={paymentChoice === 'DP'}
                      onChange={() => setPaymentChoice('DP')}
                      className="size-4 shrink-0 accent-blue-600"
                    />
                    <span className="text-xs font-extrabold text-slate-900 sm:text-sm">
                      Bayar DP
                    </span>
                  </div>
                </div>
                <div className="space-y-0.5 pl-0.5">
                  <p className="font-display text-base font-black tabular-nums text-blue-700 sm:text-xl">
                    Rp{minDpAmount.toLocaleString('id-ID')}
                  </p>
                  <p className="text-[11px] leading-snug text-slate-600 sm:text-xs">
                    Sisa Rp{dpRemainingAmount.toLocaleString('id-ID')} di venue
                  </p>
                </div>
              </label>

              <label
                className={`relative flex cursor-pointer flex-col justify-between gap-2 rounded-2xl border-2 p-3 transition-all sm:p-4 ${
                  paymentChoice === 'FULL'
                    ? 'border-emerald-600 bg-emerald-50/70 shadow-sm shadow-emerald-900/5 ring-2 ring-emerald-200/70'
                    : 'border-slate-200 bg-white hover:border-emerald-300'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="paymentChoice"
                      value="FULL"
                      checked={paymentChoice === 'FULL'}
                      onChange={() => setPaymentChoice('FULL')}
                      className="size-4 shrink-0 accent-emerald-600"
                    />
                    <span className="text-xs font-extrabold text-slate-900 sm:text-sm">
                      Bayar Lunas Langsung
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800 sm:px-2 sm:text-[10px]">
                    <Sparkles className="size-2.5" /> Praktis
                  </span>
                </div>
                <div className="space-y-0.5 pl-0.5">
                  <p className="font-display text-base font-black tabular-nums text-emerald-700 sm:text-xl">
                    Rp{totalAmount.toLocaleString('id-ID')}
                  </p>
                  <p className="text-[11px] leading-snug text-slate-600 sm:text-xs">
                    Langsung lunas, tanpa sisa
                  </p>
                </div>
              </label>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/75 p-3 sm:p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800">
              <ShieldCheck className="size-3.5" />
              Persetujuan Ketentuan Venue
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-700 sm:text-sm">
              <input
                type="checkbox"
                name="acceptNoRefundPolicy"
                required
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-blue-600"
              />
              <span className="leading-relaxed">
                Saya menyetujui{' '}
                <Link href="/kebijakan" className="font-semibold text-blue-700 hover:underline">
                  Kebijakan DP &amp; Aturan Main (Versi {policyVersion})
                </Link>
                , uang yang dibayar tidak dapat dikembalikan sepihak, dan transfer diselesaikan
                maksimal <strong>{holdMinutes} menit</strong>.
              </span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-0.5 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
            <Link href={`/jadwal?tanggal=${encodeURIComponent(date)}`} className="w-full sm:w-auto">
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full rounded-xl sm:h-10 sm:w-auto"
              >
                Ubah Jadwal
              </Button>
            </Link>
            <Button
              type="submit"
              size="lg"
              className="h-11 w-full rounded-xl bg-blue-600 px-4 font-bold shadow-md shadow-blue-600/20 hover:bg-blue-700 sm:w-auto sm:px-6"
              disabled={isPending}
            >
              {isPending ? 'Memproses...' : 'Buat Booking'}
              {!isPending ? <ArrowRight className="ml-1.5 size-4 sm:ml-2" /> : null}
            </Button>
          </div>
        </form>
      </motion.div>

      <motion.aside
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.05 }}
        className="h-fit space-y-3 lg:sticky lg:top-24"
      >
        <div className="space-y-3 overflow-hidden rounded-2xl bg-gradient-to-br from-[#020817] via-[#0a1d56] to-[#1d4ed8] p-4 text-white shadow-lg shadow-blue-950/20 sm:p-5">
          <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
            <h3 className="font-display text-sm font-extrabold tracking-tight text-white sm:text-base">
              Estimasi Pembayaran
            </h3>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-200">
              Transfer Bank
            </span>
          </div>

          <div className="space-y-2.5 text-xs sm:text-sm">
            <div className="flex items-center justify-between text-blue-100/85">
              <span>Total Biaya Lapangan</span>
              <span className="font-semibold tabular-nums text-white">
                Rp{totalAmount.toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-emerald-400/25 bg-emerald-500/15 px-3 py-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-200 sm:text-xs">
                {paymentChoice === 'FULL' ? 'Bayar Lunas Sekarang' : 'DP Dibayar Sekarang'}
              </span>
              <span className="font-display text-base font-black tabular-nums text-emerald-300 sm:text-lg">
                Rp{payNowAmount.toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-white/15 pt-2 text-blue-100/85">
              <span>Sisa Saat Datang</span>
              <span className="font-bold tabular-nums text-white">
                {remainingLaterAmount === 0
                  ? 'Rp0 (Sudah Lunas)'
                  : `Rp${remainingLaterAmount.toLocaleString('id-ID')}`}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2 rounded-2xl border border-blue-100 bg-white p-3.5 text-xs text-slate-600 shadow-sm sm:p-4">
          <p className="flex items-center gap-1.5 font-bold text-slate-900">
            <Info className="size-3.5 text-blue-600" />
            Info Singkat
          </p>
          <p className="flex items-start gap-2 leading-relaxed">
            <Clock className="mt-0.5 size-3.5 shrink-0 text-sky-600" />
            <span>
              Mohon hadir <strong>30 menit sebelum jam main dimulai</strong> untuk daftar ulang.
            </span>
          </p>
          <p className="flex items-start gap-2 leading-relaxed">
            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-500" />
            <span>
              Slot ditahan <strong>{holdMinutes} menit</strong> menunggu bukti transfer.
            </span>
          </p>
        </div>
      </motion.aside>
    </div>
  );
}
