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
import type { HourlyPriceSegment } from '@/modules/booking/pricing';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldLabel } from '@/components/ui/field';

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
  const [dpAmount, setDpAmount] = useState<number>(minDpAmount);
  const [state, formAction, isPending] = useActionState<
    CreateBookingActionState | undefined,
    FormData
  >(createBookingAction, undefined);

  const clampedDp = Math.min(Math.max(dpAmount || minDpAmount, minDpAmount), totalAmount);
  const payNowAmount = paymentChoice === 'FULL' ? totalAmount : clampedDp;
  const remainingLaterAmount = Math.max(0, totalAmount - payNowAmount);

  const dp75 = Math.min(
    totalAmount,
    Math.max(minDpAmount, Math.round((totalAmount * 0.75) / 1000) * 1000),
  );
  const dpHalf = Math.min(
    totalAmount,
    Math.max(minDpAmount, Math.round((totalAmount * 0.5) / 1000) * 1000),
  );
  const presetOptions = Array.from(new Set([minDpAmount, dpHalf, dp75]))
    .filter((v) => v >= minDpAmount && v < totalAmount)
    .sort((a, b) => a - b);

  return (
    <div className="grid gap-6 lg:grid-cols-3 lg:gap-8">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32 }}
        className="space-y-5 sm:space-y-6 lg:col-span-2"
      >
        <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm">
          <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 to-emerald-400" />
          <div className="space-y-4 p-4 sm:space-y-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex size-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <CalendarDays className="size-4" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-extrabold text-slate-900">
                    Rincian Jadwal &amp; Tarif
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pastikan tanggal dan jam bermain sudah tepat
                  </p>
                </div>
              </div>
              <Link
                href={`/jadwal?tanggal=${encodeURIComponent(date)}`}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Ganti Jadwal
              </Link>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3">
                <p className="text-xs text-slate-500">Tanggal Main</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {formatReadableDate(date)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3">
                <p className="text-xs text-slate-500">Rentang Jam Main</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-blue-700">
                  {String(startHour).padStart(2, '0')}:00 –{' '}
                  {String(startHour + hours).padStart(2, '0')}
                  :00 WIB ({hours} jam)
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/40 px-4">
              {breakdown.map((seg) => (
                <div
                  key={seg.hourStart}
                  className="flex items-center justify-between py-2.5 text-sm text-slate-600"
                >
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-semibold text-slate-800">
                      {seg.hourStart.slice(0, 5)} – {seg.hourEnd.slice(0, 5)}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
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
                  <span className="font-semibold text-slate-900">
                    Rp{seg.pricePerHour.toLocaleString('id-ID')}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50 via-sky-50 to-emerald-50/50 px-4 py-3.5 text-base font-bold text-slate-900 dark:border-blue-500/30 dark:from-blue-950/60 dark:via-slate-900 dark:to-emerald-950/45 dark:text-slate-100">
                <span>Total Biaya Sewa Lapangan</span>
                <span className="font-display text-2xl font-black text-blue-700">
                  Rp{totalAmount.toLocaleString('id-ID')}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Tarif berlaku sama setiap hari (hari kerja, akhir pekan, dan tanggal merah —
                dibedakan berdasarkan sesi Pagi, Sore &amp; Malam).
              </p>
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900">
                <Sparkles className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                <div>
                  <p className="font-bold">
                    Bonus Booking Termasuk: 1 Booking Free Wasit &amp; Free Minuman per Karton
                  </p>
                  <p className="mt-0.5 text-emerald-800/90">
                    Setiap pemesanan sudah termasuk gratis wasit pertandingan dan gratis 1 karton
                    minuman di venue.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <form
          action={formAction}
          className="space-y-5 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm sm:space-y-6 sm:p-6"
        >
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="startHour" value={startHour} />
          <input type="hidden" name="hours" value={hours} />

          {state?.error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 space-y-3"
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

          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Wallet className="size-4" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Pilih Skema Pembayaran (Transfer Bank Manual)
                </h2>
                <p className="text-xs text-slate-500">
                  Kunci jadwal dengan DP atau bayar lunas melalui transfer ke rekening Owner &amp;
                  unggah bukti transfer
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label
                className={`relative flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition-all ${
                  paymentChoice === 'DP'
                    ? 'border-blue-600 bg-blue-50/60 shadow-sm shadow-blue-900/5'
                    : 'border-slate-200 bg-white hover:border-blue-200'
                }`}
              >
                <input
                  type="radio"
                  name="paymentChoice"
                  value="DP"
                  checked={paymentChoice === 'DP'}
                  onChange={() => setPaymentChoice('DP')}
                  className="mt-1 size-4 accent-blue-600"
                />
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5">
                    <p className="font-bold text-slate-900">Bayar DP (Uang Muka)</p>
                  </div>
                  <p className="text-xs text-slate-600">
                    Mulai dari{' '}
                    <strong className="text-blue-700">
                      Rp{minDpAmount.toLocaleString('id-ID')}
                    </strong>
                    , sisanya dilunasi saat di venue.
                  </p>
                </div>
              </label>

              <label
                className={`relative flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 transition-all ${
                  paymentChoice === 'FULL'
                    ? 'border-blue-600 bg-blue-50/60 shadow-sm shadow-blue-900/5'
                    : 'border-slate-200 bg-white hover:border-blue-200'
                }`}
              >
                <input
                  type="radio"
                  name="paymentChoice"
                  value="FULL"
                  checked={paymentChoice === 'FULL'}
                  onChange={() => setPaymentChoice('FULL')}
                  className="mt-1 size-4 accent-blue-600"
                />
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5">
                    <p className="font-bold text-slate-900">Bayar Lunas Langsung</p>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      <Sparkles className="size-2.5" /> Praktis
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    Sekali bayar{' '}
                    <strong className="text-emerald-700">
                      Rp{totalAmount.toLocaleString('id-ID')}
                    </strong>
                    , tinggal datang &amp; langsung main!
                  </p>
                </div>
              </label>
            </div>

            {paymentChoice === 'DP' && (
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <Field>
                  <FieldLabel htmlFor="dpAmount">Nominal DP yang Dibayarkan (Rp)</FieldLabel>
                  <Input
                    id="dpAmount"
                    name="dpAmount"
                    type="number"
                    min={minDpAmount}
                    max={totalAmount}
                    step={1000}
                    value={dpAmount}
                    onChange={(e) => setDpAmount(Number(e.target.value))}
                    className="bg-white font-semibold"
                    required
                  />
                </Field>

                {presetOptions.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-slate-500">Pilih cepat:</span>
                    {presetOptions.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDpAmount(preset)}
                        className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                          dpAmount === preset
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300'
                        }`}
                      >
                        {preset === minDpAmount ? 'Minimal DP: ' : ''}
                        Rp{preset.toLocaleString('id-ID')}
                      </button>
                    ))}
                  </div>
                ) : null}

                <p className="text-xs text-slate-500">
                  Rentang DP yang diizinkan: Rp{minDpAmount.toLocaleString('id-ID')} s/d Rp
                  {totalAmount.toLocaleString('id-ID')}.
                </p>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/75 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800">
              <ShieldCheck className="size-4" />
              Persetujuan Ketentuan Venue
            </div>
            <label className="flex items-start gap-3 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                name="acceptNoRefundPolicy"
                required
                className="mt-1 h-4 w-4 rounded border-slate-300 accent-blue-600"
              />
              <span className="leading-relaxed">
                Saya menyetujui{' '}
                <Link href="/kebijakan" className="font-semibold text-blue-700 hover:underline">
                  Kebijakan DP &amp; Aturan Main (Versi {policyVersion})
                </Link>
                , memahami bahwa uang yang sudah dibayarkan tidak dapat dikembalikan atau dibatalkan
                sepihak, dan pembayaran perlu diselesaikan maksimal{' '}
                <strong>{holdMinutes} menit</strong> setelah booking dibuat.
              </span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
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
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, delay: 0.08 }}
        className="space-y-4 lg:sticky lg:top-24 h-fit"
      >
        <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#020817] via-[#0a1d56] to-[#1d4ed8] p-5 text-white shadow-xl shadow-blue-950/20 space-y-4">
          <div className="flex items-center justify-between border-b border-white/15 pb-3">
            <h3 className="font-display text-base font-extrabold tracking-tight text-white">
              Estimasi Pembayaran
            </h3>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-200">
              Transfer Bank
            </span>
          </div>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between text-blue-100/85">
              <span>Total Biaya Lapangan</span>
              <span className="font-semibold text-white">
                Rp{totalAmount.toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-emerald-400/25 bg-emerald-500/15 px-3.5 py-2.5">
              <span className="text-xs font-bold uppercase tracking-wide text-emerald-200">
                {paymentChoice === 'FULL' ? 'Bayar Lunas Sekarang' : 'DP Dibayar Sekarang'}
              </span>
              <span className="font-display text-lg font-black text-emerald-300">
                Rp{payNowAmount.toLocaleString('id-ID')}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-white/15 pt-2.5 text-blue-100/85">
              <span>Sisa Saat Datang</span>
              <span className="font-bold text-white">
                {remainingLaterAmount === 0
                  ? 'Rp0 (Sudah Lunas)'
                  : `Rp${remainingLaterAmount.toLocaleString('id-ID')}`}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm space-y-3 text-sm text-slate-600">
          <h3 className="flex items-center gap-2 font-bold text-slate-900">
            <Info className="size-4 text-blue-600" />
            Catatan Penting Pemain
          </h3>
          <div className="flex items-start gap-2.5 rounded-xl bg-sky-50/80 p-3 text-xs text-sky-950">
            <Clock className="mt-0.5 size-4 shrink-0 text-sky-600" />
            <p className="leading-relaxed">
              Mohon hadir <strong>30 menit sebelum jam main dimulai</strong> untuk daftar ulang di
              meja kasir dan persiapan tim.
            </p>
          </div>
          <ul className="space-y-2 text-xs leading-relaxed text-slate-600">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-500" />
              <span>
                Setelah klik Buat Booking, jadwal Anda diamankan selama{' '}
                <strong>{holdMinutes} menit</strong> sambil menunggu pembayaran.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-500" />
              <span>
                Bila batas waktu terlewati tanpa pembayaran, jadwal otomatis dibuka kembali untuk
                pemain lain.
              </span>
            </li>
          </ul>
        </div>
      </motion.aside>
    </div>
  );
}
