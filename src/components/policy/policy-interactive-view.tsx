'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Footprints,
  HelpCircle,
  Lock,
  MessageCircle,
  ShieldCheck,
  Timer,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatIdr } from '@/lib/format';
import { calculateMinimumDp } from '@/modules/booking/pricing';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollReveal, SpotlightCard } from '@/components/home/motion-primitives';

const SIMULATOR_PRESETS = [325_000, 425_000, 525_000, 550_000];

const FIELD_RULES = [
  {
    title: 'Sepatu Khusus Sintetis / Futsal',
    description: 'Wajib sol karet. Dilarang memakai pul besi atau pul keras.',
    icon: Footprints,
  },
  {
    title: 'Hadir 30 Menit Lebih Awal',
    description: 'Daftar ulang di kasir dan selesaikan pelunasan sebelum mulai.',
    icon: Users,
  },
  {
    title: 'Jaga Kebersihan Rumput',
    description: 'Dilarang makan, merokok, atau membawa alkohol ke area rumput.',
    icon: Ban,
  },
  {
    title: 'Bonus 1 Booking',
    description: '1 Booking Free Wasit dan Free Minuman per Karton.',
    icon: Trophy,
  },
];

export interface PolicyInteractiveViewProps {
  venueName: string;
  policyVersion: string;
  timezone: string;
  dpMode: 'PERCENT' | 'FIXED';
  dpMinPercent: number;
  dpMinAmount: number;
  dpNightMinAmount?: number;
  holdMinutes: number;
  settlementHours: number;
  minBookingHours: number;
  maxBookingHours: number;
  maxAdvanceDays: number;
  waHref: string;
}

export function PolicyInteractiveView({
  venueName,
  policyVersion,
  timezone,
  dpMode,
  dpMinPercent,
  dpMinAmount,
  dpNightMinAmount,
  holdMinutes,
  settlementHours,
  minBookingHours,
  maxBookingHours,
  maxAdvanceDays,
  waHref,
}: PolicyInteractiveViewProps) {
  const effectiveNightDp = dpNightMinAmount ?? dpMinAmount;
  const hasTieredFixedDp = dpMode === 'FIXED' && effectiveNightDp > dpMinAmount;
  const [simTotal, setSimTotal] = useState<number>(325_000);
  const [simSession, setSimSession] = useState<'DAY' | 'NIGHT'>('DAY');
  const [simHours, setSimHours] = useState<1 | 2 | 3>(1);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const formatShortDp = (amount: number) =>
    amount >= 1_000 && amount % 1_000 === 0
      ? `Rp${(amount / 1_000).toLocaleString('id-ID')}rb`
      : formatIdr(amount);

  const dpShortValue =
    dpMode === 'FIXED'
      ? hasTieredFixedDp
        ? `${formatShortDp(dpMinAmount)} / ${formatShortDp(effectiveNightDp)}`
        : formatIdr(dpMinAmount)
      : `${dpMinPercent}%`;

  const simulatedMinDp = useMemo(
    () =>
      calculateMinimumDp(
        Math.max(0, simTotal),
        {
          mode: dpMode,
          minPercent: dpMinPercent,
          minAmount: dpMinAmount,
          nightMinAmount: effectiveNightDp,
        },
        { isNightSession: simSession === 'NIGHT', hours: simHours },
      ),
    [simTotal, dpMode, dpMinPercent, dpMinAmount, effectiveNightDp, simSession, simHours],
  );
  const simulatedRemaining = Math.max(0, Math.max(0, simTotal) - simulatedMinDp);

  const faqs = useMemo(
    () => [
      {
        question: `Bagaimana jika melewati batas waktu ${holdMinutes} menit?`,
        answer: `Booking batal otomatis dan jam yang dipilih kembali terbuka untuk pemain lain.`,
      },
      {
        question: 'Apakah pemesanan bisa dibatalkan sendiri atau uang kembali?',
        answer:
          'Tidak. Pembayaran yang sudah masuk tidak dapat dibatalkan sepihak atau dikembalikan. Hubungi Admin via WhatsApp bila ada kendala darurat.',
      },
      {
        question: 'Kapan sisa DP harus dilunasi?',
        answer: `Maksimal ${settlementHours} jam sebelum jam main, atau langsung di meja kasir sebelum masuk lapangan.`,
      },
      {
        question: 'Apakah mulai pukul 22:00 WIB masih bisa pesan lebih dari 1 jam?',
        answer: `Ya. Jam buka 07:00 – 22:00 WIB (Close Order). Mulai 22:00 WIB tetap bisa dipesan 1 jam (s.d. 23:00), 2 jam (s.d. 24:00), atau 3 jam (s.d. 01:00 WIB).`,
      },
    ],
    [holdMinutes, settlementHours],
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* 4 Poin Kunci Cepat */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-blue-100 bg-white p-3.5 shadow-xs sm:p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold text-slate-500">DP Per Jam</span>
            <Wallet className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-1.5 text-lg font-black text-slate-900 sm:text-xl">{dpShortValue}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {hasTieredFixedDp
              ? `07–17 ${formatShortDp(dpMinAmount)} · 17+ ${formatShortDp(effectiveNightDp)}`
              : 'Atau bayar lunas'}
          </p>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-3.5 shadow-xs sm:p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold text-slate-500">Batas Transfer</span>
            <Timer className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-1.5 text-lg font-black text-slate-900 sm:text-xl">
            {holdMinutes} Menit
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Slot dikunci sementara</p>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-3.5 shadow-xs sm:p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold text-slate-500">Pelunasan</span>
            <Clock className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-1.5 text-lg font-black text-slate-900 sm:text-xl">
            Maks {settlementHours} Jam
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Sebelum main / di kasir</p>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-3.5 shadow-xs sm:p-4">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold text-slate-500">Durasi &amp; Hadir</span>
            <Users className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-1.5 text-lg font-black text-slate-900 sm:text-xl">
            {minBookingHours}–{maxBookingHours} Jam
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Hadir 30 menit awal</p>
        </div>
      </div>

      {/* Pasal 1: Pemesanan, DP & Pembatalan */}
      <ScrollReveal>
        <section id="pasal-dp" className="scroll-mt-24">
          <SpotlightCard className="space-y-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                  <Wallet className="h-4 w-4" />
                </div>
                <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
                  Ketentuan Pemesanan, Uang Muka (DP) &amp; Pembatalan
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge variant="secondary" className="text-[11px]">
                  Versi {policyVersion}
                </Badge>
                <Badge variant="outline" className="text-[11px]">
                  {timezone}
                </Badge>
              </div>
            </div>

            <ul className="space-y-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>
                  <strong>Jam Buka:</strong> Setiap hari{' '}
                  <strong>07:00 – 22:00 WIB (Close Order)</strong>. Mulai 22:00 WIB tetap bisa
                  booking 1 jam, 2 jam (s.d. 24:00), atau <strong>3 jam (s.d. 01:00 WIB)</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>
                  <strong>Durasi &amp; Jadwal:</strong> Pesan {minBookingHours}–{maxBookingHours}{' '}
                  jam berurutan hingga {maxAdvanceDays} hari ke depan.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>
                  <strong>DP &amp; Pelunasan:</strong>{' '}
                  {hasTieredFixedDp
                    ? `DP ${formatIdr(dpMinAmount)}/jam (07:00–17:00) & ${formatIdr(effectiveNightDp)}/jam (mulai 17:00), otomatis dikalikan jumlah jam.`
                    : `DP minimal ${dpMode === 'FIXED' ? `${formatIdr(dpMinAmount)}/jam` : `${dpMinPercent}%`}.`}{' '}
                  Transfer maks <strong>{holdMinutes} menit</strong>, pelunasan maks{' '}
                  <strong>{settlementHours} jam</strong> sebelum main atau di kasir.
                </span>
              </li>
            </ul>

            <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <p className="text-xs leading-relaxed text-amber-950 sm:text-sm">
                  <strong>Tanpa pengembalian dana:</strong> Pembayaran yang sudah masuk tidak dapat
                  dibatalkan sendiri. Hubungi Admin jika ada kendala darurat.
                </p>
              </div>
              <a href={waHref} target="_blank" rel="noopener noreferrer" className="shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 border-amber-300 bg-white text-xs text-amber-900 hover:bg-amber-100"
                >
                  <MessageCircle className="mr-1.5 h-3.5 w-3.5" />
                  Hubungi Admin
                </Button>
              </a>
            </div>

            {/* Simulasi Singkat DP */}
            <div className="space-y-3 rounded-xl border border-blue-100 bg-slate-50/80 p-3.5 sm:p-4">
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-blue-600" />
                <h3 className="text-xs font-extrabold text-slate-900 sm:text-sm">
                  Simulasi Hitung DP &amp; Sisa Bayar
                </h3>
              </div>

              <div className="grid gap-3 md:grid-cols-12 md:items-center">
                <div className="space-y-2 md:col-span-7">
                  <label
                    htmlFor="dpSimInput"
                    className="block text-[11px] font-semibold text-slate-700"
                  >
                    Perkiraan Total Biaya Sewa (Rp)
                  </label>
                  <Input
                    id="dpSimInput"
                    type="number"
                    min={0}
                    step={25_000}
                    value={simTotal}
                    onChange={(e) => setSimTotal(Number(e.target.value) || 0)}
                    className="h-9 bg-white font-mono text-sm font-bold"
                  />
                  {hasTieredFixedDp ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSimSession('DAY')}
                        className={cn(
                          'rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors',
                          simSession === 'DAY'
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300',
                        )}
                      >
                        07:00–17:00 · {formatIdr(dpMinAmount)}/jam
                      </button>
                      <button
                        type="button"
                        onClick={() => setSimSession('NIGHT')}
                        className={cn(
                          'rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors',
                          simSession === 'NIGHT'
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300',
                        )}
                      >
                        Mulai 17:00 · {formatIdr(effectiveNightDp)}/jam
                      </button>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {hasTieredFixedDp
                      ? ([1, 2, 3] as const).map((dur) => (
                        <button
                          key={dur}
                          type="button"
                          onClick={() => setSimHours(dur)}
                          className={cn(
                            'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors',
                            simHours === dur
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300',
                          )}
                        >
                          {dur} Jam
                        </button>
                      ))
                      : null}
                    {SIMULATOR_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setSimTotal(preset)}
                        className={cn(
                          'rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors',
                          simTotal === preset
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300',
                        )}
                      >
                        {formatIdr(preset)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 md:col-span-5">
                  <div className="rounded-xl border border-blue-200 bg-white p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-blue-700">
                      DP Dibayar
                    </p>
                    <p className="mt-1 text-base font-black tabular-nums text-blue-700 sm:text-lg">
                      {formatIdr(simulatedMinDp)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      Sisa Bayar
                    </p>
                    <p className="mt-1 text-base font-black tabular-nums text-slate-900 sm:text-lg">
                      {formatIdr(simulatedRemaining)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </SpotlightCard>
        </section>
      </ScrollReveal>

      {/* Pasal 2: Tata Tertib Lapangan */}
      <ScrollReveal delayMs={40}>
        <section id="pasal-tata-tertib" className="scroll-mt-24">
          <SpotlightCard className="space-y-4 p-4 sm:p-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
                Syarat &amp; Tata Tertib Penggunaan Lapangan
              </h2>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {FIELD_RULES.map((rule) => {
                const Icon = rule.icon;
                return (
                  <div
                    key={rule.title}
                    className="flex items-start gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-white text-blue-700">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-slate-900 sm:text-sm">{rule.title}</h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        {rule.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </SpotlightCard>
        </section>
      </ScrollReveal>

      {/* Pasal 3: Privasi Data */}
      <ScrollReveal delayMs={60}>
        <section id="pasal-privasi" className="scroll-mt-24">
          <SpotlightCard className="space-y-2.5 p-4 sm:p-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                <Lock className="h-4 w-4" />
              </div>
              <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
                Kebijakan Privasi &amp; Keamanan Data Pelanggan
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              {venueName} hanya menggunakan nama, nomor WhatsApp, dan alamat untuk keperluan booking
              serta konfirmasi jadwal. Kata sandi tersimpan terenkripsi dan riwayat pesanan hanya
              dapat diakses oleh akun Anda dan petugas resmi venue.
            </p>
          </SpotlightCard>
        </section>
      </ScrollReveal>

      {/* Tanya Jawab Singkat */}
      <ScrollReveal delayMs={80}>
        <SpotlightCard className="space-y-3.5 p-4 sm:p-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
              <HelpCircle className="h-4 w-4" />
            </div>
            <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
              Tanya Jawab Singkat
            </h2>
          </div>

          <div className="space-y-2">
            {faqs.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={item.question}
                  className={cn(
                    'overflow-hidden rounded-xl border transition-colors',
                    isOpen ? 'border-blue-300 bg-blue-50/40' : 'border-slate-200 bg-white',
                  )}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs font-bold text-slate-900 hover:text-blue-700 sm:text-sm"
                  >
                    <span>{item.question}</span>
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200',
                        isOpen && 'rotate-180 text-blue-600',
                      )}
                    />
                  </button>
                  {isOpen && (
                    <div className="border-t border-blue-100 px-4 py-2.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </SpotlightCard>
      </ScrollReveal>

      {/* CTA Ringkas */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl bg-gradient-to-br from-[#061233] via-[#0e2a7a] to-[#1d4ed8] p-5 text-white shadow-lg sm:flex-row sm:items-center sm:p-6">
        <div>
          <h3 className="text-base font-extrabold sm:text-lg">Siap Pilih Jadwal Bermain?</h3>
          <p className="text-xs text-blue-100/90">
            Cek jam kosong sekarang atau hubungi admin bila masih ada pertanyaan.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/jadwal"
            className={cn(
              buttonVariants({ size: 'sm' }),
              'h-10 rounded-xl bg-white px-4 text-xs font-bold text-blue-700 hover:bg-blue-50 sm:text-sm',
            )}
          >
            <Calendar className="mr-1.5 h-4 w-4" />
            Lihat Jadwal
            <ArrowRight className="ml-1.5 h-4 w-4" />
          </Link>
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              buttonVariants({ variant: 'outline', size: 'sm' }),
              'h-10 rounded-xl border-white/30 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/20 hover:text-white sm:text-sm',
            )}
          >
            <MessageCircle className="mr-1.5 h-4 w-4 text-emerald-300" />
            WhatsApp Admin
          </a>
        </div>
      </div>
    </div>
  );
}
