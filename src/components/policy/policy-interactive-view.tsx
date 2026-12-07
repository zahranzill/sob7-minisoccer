'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Calculator,
  Calendar,
  ChevronDown,
  Clock,
  Footprints,
  HelpCircle,
  Lock,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { cn } from 'cn';
import { formatIdr } from '@/lib/format';
import { calculateMinimumDp } from '@/modules/booking/pricing';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollReveal, SpotlightCard } from '@/components/home/motion-primitives';

const SIMULATOR_PRESETS = [
  325_000, 350_000, 425_000, 450_000, 525_000, 550_000, 975_000, 1_650_000,
];

const FIELD_RULES = [
  {
    title: 'Sepatu Khusus Lapangan Sintetis',
    description:
      'Pemain wajib memakai sepatu khusus mini soccer atau sepatu futsal bersol karet. Dilarang memakai sepatu bola dengan pul besi atau pul keras yang dapat merusak rumput lapangan.',
    icon: Footprints,
  },
  {
    title: 'Hadir 30 Menit Sebelum Jadwal',
    description:
      'Pemain diharapkan tiba minimal 30 menit sebelum jam yang dipesan dimulai untuk melapor ke meja kasir, menyelesaikan pelunasan (jika baru membayar uang muka), dan bersiap-siap.',
    icon: Users,
  },
  {
    title: 'Area Bebas Makanan, Alkohol & Rokok',
    description:
      'Dilarang membawa makanan, minuman beralkohol, atau merokok di area rumput lapangan demi menjaga kebersihan dan kenyamanan bersama.',
    icon: Ban,
  },
  {
    title: 'Jam Bermain & Close Order 22:00 WIB',
    description:
      'Arena buka pukul 07:00–22:00 WIB (Close Order). Pemesanan yang dimulai pukul 22:00 WIB tetap dapat dipilih untuk 1 jam (s.d. 23:00), 2 jam (s.d. 24:00), maupun 3 jam (s.d. 01:00 WIB).',
    icon: Clock,
  },
  {
    title: '1 Booking Free Wasit & Minuman per Karton',
    description:
      'Setiap 1 kali pemesanan lapangan sudah termasuk fasilitas gratis wasit pertandingan dan gratis 1 karton minuman.',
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

  const dpSummaryText =
    dpMode === 'FIXED'
      ? hasTieredFixedDp
        ? `uang muka (DP) per jam tanpa minimal persentase: ${formatIdr(dpMinAmount)}/jam untuk jam 07:00–17:00 dan ${formatIdr(effectiveNightDp)}/jam mulai pukul 17:00 (otomatis dijumlahkan untuk pemesanan 2 jam atau lebih, sama untuk Weekday & Weekend)`
        : `uang muka (DP) minimal ${formatIdr(dpMinAmount)} per jam`
      : `uang muka (DP) minimal ${dpMinPercent}% dari total biaya sewa`;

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
        question: `Apa yang terjadi jika pembayaran belum selesai dalam ${holdMinutes} menit?`,
        answer: `Selama ${holdMinutes} menit setelah pemesanan dibuat, jam yang Anda pilih akan dikunci sementara agar tidak diambil pemain lain. Jika pembayaran belum diselesaikan sampai batas waktu habis, pemesanan otomatis dibatalkan oleh sistem dan jam tersebut dibuka kembali.`,
      },
      {
        question: 'Apakah pemesanan bisa dibatalkan sendiri atau uangnya dikembalikan?',
        answer:
          'Tidak. Seluruh pembayaran yang sudah masuk (baik uang muka maupun lunas) tidak dapat dibatalkan sendiri lewat website dan tidak dapat dikembalikan dananya. Jika terjadi keadaan mendesak atau darurat, silakan hubungi admin resmi melalui WhatsApp.',
      },
      {
        question: 'Kapan sisa pembayaran harus dilunasi jika baru membayar uang muka (DP)?',
        answer: `Sisa pembayaran wajib dilunasi paling lambat ${settlementHours} jam sebelum jam bermain dimulai, atau dibayarkan langsung di meja kasir lapangan sebelum masuk ke area permainan.`,
      },
      {
        question: 'Berapa jam durasi maksimal dan sampai jam berapa bisa memesan?',
        answer: `Jam operasional adalah 07:00–22:00 WIB (Close Order). Durasi pemesanan antara ${minBookingHours}–${maxBookingHours} jam per transaksi — termasuk apabila memesan mulai pukul 22:00 WIB, Anda tetap dapat memilih 1 jam (s.d. 23:00), 2 jam (s.d. 24:00), atau 3 jam (s.d. 01:00 WIB).`,
      },
      {
        question: 'Apakah tarif akhir pekan (weekend) dan tanggal merah berbeda dengan hari kerja?',
        answer:
          'Ya. Untuk hari kerja (Weekday) tarif per jam adalah Rp325.000 (07:00–14:00), Rp425.000 (14:00–17:00), dan Rp525.000 (sesi malam mulai 17:00). Untuk akhir pekan (Weekend) & Hari Libur tarif per jam adalah Rp350.000 (07:00–14:00), Rp450.000 (14:00–17:00), dan Rp550.000 (sesi malam mulai 17:00). Sementara tarif DP dihitung per jam dan berlaku sama di semua hari.',
      },
      {
        question: 'Apakah pemesanan sudah termasuk wasit dan minuman?',
        answer: 'Ya. Setiap 1 kali booking sudah termasuk free wasit dan free minuman per karton.',
      },
      {
        question: 'Berapa menit sebelum jam bermain pemain harus datang ke lapangan?',
        answer:
          'Pemain disarankan tiba 30 menit sebelum jam yang dipesan dimulai agar proses pelaporan kedatangan, pelunasan (bila ada), dan pemanasan berjalan lancar tanpa mengurangi waktu bermain.',
      },
    ],
    [holdMinutes, settlementHours, minBookingHours, maxBookingHours],
  );

  return (
    <div className="space-y-8">
      {/* 4 Ringkasan Parameter Kebijakan Aktif */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-blue-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Minimal Uang Muka (DP)</span>
            <Wallet className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900">{dpShortValue}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {hasTieredFixedDp
              ? `Per jam: 07–17 ${formatIdr(dpMinAmount)} • 17+ ${formatIdr(effectiveNightDp)}`
              : 'Atau bisa langsung bayar lunas'}
          </p>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Batas Waktu Pembayaran</span>
            <Timer className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900">{holdMinutes} Menit</p>
          <p className="mt-0.5 text-xs text-slate-500">Jam dikunci sementara saat membayar</p>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Batas Pelunasan</span>
            <Clock className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900">{settlementHours} Jam</p>
          <p className="mt-0.5 text-xs text-slate-500">Sebelum jam main atau di meja kasir</p>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Waktu Hadir &amp; Durasi</span>
            <Users className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900">30 Menit Awal</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Durasi {minBookingHours}–{maxBookingHours} jam • pesan s.d. {maxAdvanceDays} hari
          </p>
        </div>
      </div>

      {/* Metadata & Daftar Isi Navigasi Cepat */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Badge variant="secondary">Versi Kebijakan: {policyVersion}</Badge>
          <Badge variant="outline">Zona Waktu: {timezone}</Badge>
          <span>Berlaku untuk pemesanan online maupun langsung di {venueName}</span>
        </div>

        <nav
          aria-label="Daftar pasal kebijakan"
          className="flex flex-wrap items-center gap-3 text-xs font-semibold text-blue-700"
        >
          <a href="#pasal-dp" className="hover:underline">
            1. Pembayaran &amp; Pembatalan
          </a>
          <a href="#pasal-tata-tertib" className="hover:underline">
            2. Tata Tertib
          </a>
          <a href="#pasal-privasi" className="hover:underline">
            3. Privasi Data
          </a>
        </nav>
      </div>

      {/* Pasal 1: Ketentuan Booking, Pembayaran DP & Pembatalan */}
      <ScrollReveal>
        <section id="pasal-dp" className="scroll-mt-24">
          <SpotlightCard className="space-y-5 p-4 sm:space-y-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-600/20">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                    Pasal 1
                  </span>
                  <h2 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                    Ketentuan Pemesanan, Uang Muka (DP) &amp; Pembatalan
                  </h2>
                </div>
              </div>
              <Badge className="bg-blue-50 text-blue-700 hover:bg-blue-100">Wajib Dipahami</Badge>
            </div>

            <div className="space-y-3 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
              <p>
                Jam operasional venue buka setiap hari pukul{' '}
                <strong>07:00 – 22:00 WIB (Close Order)</strong>. Apabila memesan mulai pukul{' '}
                <strong>22:00 WIB</strong>, Anda tetap dapat memilih durasi{' '}
                <strong>1 jam (s.d. 23:00 WIB)</strong>, <strong>2 jam (s.d. 24:00 WIB)</strong>,
                maupun <strong>3 jam (s.d. 01:00 WIB)</strong>.
              </p>
              <p>
                Pemesanan lapangan dipilih per 1 jam penuh secara berurutan, dengan durasi minimal{' '}
                <strong>{minBookingHours} jam</strong> dan maksimal{' '}
                <strong>{maxBookingHours} jam</strong> dalam satu kali pemesanan. Anda dapat memesan
                jadwal hingga {maxAdvanceDays} hari ke depan.
              </p>
              <p>
                <strong>Daftar Tarif &amp; Kategori Hari:</strong> Harga sewa lapangan dibedakan
                antara hari kerja <strong>Weekday</strong> (Rp325.000 Pagi 07:00–14:00 · Rp425.000
                Sore 14:00–17:00 · Rp525.000 Malam mulai 17:00) dengan akhir pekan{' '}
                <strong>Weekend &amp; Hari Libur</strong> (Rp350.000 Pagi · Rp450.000 Sore ·
                Rp550.000 Malam).
              </p>
              <p>
                Setiap pemesanan mewajibkan pembayaran {dpSummaryText}, atau Anda dapat langsung
                melunasi penuh biaya sewa. Jam bermain yang sudah dipilih akan dikunci sementara
                oleh sistem selama <strong>{holdMinutes} menit</strong> agar tidak diambil pemain
                lain sambil menunggu pembayaran selesai. Jika melewati {holdMinutes} menit tanpa
                pembayaran, pemesanan batal secara otomatis dan jam kembali tersedia.
              </p>
              <p>
                Bagi pemesan yang memilih uang muka (DP), sisa tagihan wajib dilunasi paling lambat{' '}
                <strong>{settlementHours} jam sebelum jam bermain dimulai</strong>, atau dibayarkan
                langsung di meja kasir lapangan saat melapor sebelum masuk ke area lapangan.
              </p>
            </div>

            <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 sm:p-5">
              <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-emerald-950">
                  Fasilitas Gratis: 1 Booking Free Wasit dan Free Minuman per Karton
                </p>
                <p className="text-xs leading-relaxed text-emerald-900 sm:text-sm">
                  Setiap 1 pemesanan lapangan yang terkonfirmasi berhak memperoleh layanan gratis
                  wasit pertandingan serta gratis 1 karton minuman selama sesi berlangsung.
                </p>
              </div>
            </div>

            {/* Peringatan Tanpa Pengembalian Dana */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 sm:flex-row sm:items-center sm:p-5">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <p className="text-sm font-medium leading-relaxed text-amber-950">
                  Seluruh pembayaran yang sudah masuk bersifat mengikat —{' '}
                  <strong>uang tidak dapat dikembalikan</strong> dan pemesanan tidak dapat
                  dibatalkan sendiri melalui website. Bila mengalami kendala darurat, silakan
                  hubungi admin melalui WhatsApp resmi lapangan.
                </p>
              </div>
              <a href={waHref} target="_blank" rel="noopener noreferrer" className="shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
                >
                  <MessageCircle className="mr-1.5 h-3.5 w-3.5" />
                  Hubungi Admin
                </Button>
              </a>
            </div>

            {/* Simulasi Perhitungan DP */}
            <div className="space-y-4 rounded-2xl border border-blue-100 bg-slate-50/80 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Simulasi Hitung Uang Muka (DP) &amp; Pelunasan
                  </h3>
                </div>
                <span className="text-xs text-slate-500">
                  Dihitung sesuai ketentuan harga saat ini
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-12 md:items-center">
                <div className="space-y-2.5 md:col-span-6">
                  <label
                    htmlFor="dpSimInput"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Masukkan Perkiraan Total Biaya Sewa (Rp)
                  </label>
                  <Input
                    id="dpSimInput"
                    type="number"
                    min={0}
                    step={25_000}
                    value={simTotal}
                    onChange={(e) => setSimTotal(Number(e.target.value) || 0)}
                    className="bg-white font-mono font-bold"
                  />
                  {hasTieredFixedDp ? (
                    <div className="space-y-2">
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

                      <div className="grid grid-cols-3 gap-1.5">
                        {([1, 2, 3] as const).map((dur) => (
                          <button
                            key={dur}
                            type="button"
                            onClick={() => setSimHours(dur)}
                            className={cn(
                              'rounded-lg border px-2 py-1 text-center text-[11px] font-semibold transition-colors',
                              simHours === dur
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300',
                            )}
                          >
                            {dur} Jam
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap gap-1.5">
                    {SIMULATOR_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setSimTotal(preset)}
                        className={cn(
                          'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors',
                          simTotal === preset
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700',
                        )}
                      >
                        {formatIdr(preset)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2 md:col-span-6">
                  <div className="rounded-xl border border-blue-200 bg-white p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                      Minimal DP Dibayar
                    </p>
                    <p className="mt-1 text-lg font-black text-blue-700 tabular-nums">
                      {formatIdr(simulatedMinDp)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Sisa Pelunasan
                    </p>
                    <p className="mt-1 text-lg font-black text-slate-900 tabular-nums">
                      {formatIdr(simulatedRemaining)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </SpotlightCard>
        </section>
      </ScrollReveal>

      {/* Pasal 2: Syarat & Tata Tertib Penggunaan Lapangan */}
      <ScrollReveal delayMs={60}>
        <section id="pasal-tata-tertib" className="scroll-mt-24">
          <SpotlightCard className="space-y-5 p-6 sm:p-8">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-600/20">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  Pasal 2
                </span>
                <h2 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                  Syarat &amp; Tata Tertib Penggunaan Lapangan
                </h2>
              </div>
            </div>

            {/* TODO-RAPAT: aturan tata tertib final */}
            <div className="grid gap-4 sm:grid-cols-2">
              {FIELD_RULES.map((rule) => {
                const Icon = rule.icon;
                return (
                  <div
                    key={rule.title}
                    className="flex items-start gap-3.5 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 transition-colors hover:border-blue-200 hover:bg-blue-50/30"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-white text-blue-700 shadow-xs">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-slate-900">{rule.title}</h3>
                      <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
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

      {/* Pasal 3: Kebijakan Privasi & Keamanan Data */}
      <ScrollReveal delayMs={100}>
        <section id="pasal-privasi" className="scroll-mt-24">
          <SpotlightCard className="space-y-5 p-6 sm:p-8">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-600/20">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  Pasal 3
                </span>
                <h2 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                  Kebijakan Privasi &amp; Keamanan Data Pelanggan
                </h2>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-600 sm:text-[15px]">
              {/* TODO-RAPAT: kebijakan privasi final */}
              {venueName} hanya meminta data nama, nomor HP (WhatsApp), dan alamat untuk keperluan
              pembuatan akun, konfirmasi pemesanan, informasi jadwal bermain, serta layanan bantuan
              pelanggan. Kata sandi Anda dienkripsi dengan aman dan data pesanan hanya bisa dibuka
              oleh pemilik akun beserta petugas resmi yang berwenang.
            </p>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-bold text-slate-900">Data Seperlunya Saja</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Nama, nomor WhatsApp, dan alamat hanya dipakai untuk bukti pesanan dan komunikasi
                  jadwal.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-bold text-slate-900">Kata Sandi Terlindungi</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Kata sandi diacak dengan sistem keamanan modern dan tidak pernah disimpan secara
                  terbuka.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-bold text-slate-900">Privasi Riwayat Pesanan</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Rincian dan bukti pemesanan hanya dapat dilihat melalui akun milik Anda sendiri.
                </p>
              </div>
            </div>
          </SpotlightCard>
        </section>
      </ScrollReveal>

      {/* Tanya Jawab Singkat */}
      <ScrollReveal delayMs={120}>
        <SpotlightCard className="space-y-5 p-6 sm:p-8">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-600/20">
              <HelpCircle className="h-5 w-5" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Tanya Jawab
              </span>
              <h2 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                Pertanyaan Umum Seputar Pemesanan
              </h2>
            </div>
          </div>

          <div className="space-y-2.5">
            {faqs.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={item.question}
                  className={cn(
                    'overflow-hidden rounded-2xl border transition-colors',
                    isOpen ? 'border-blue-300 bg-blue-50/40' : 'border-slate-200 bg-white',
                  )}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-slate-900 hover:text-blue-700"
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
                    <div className="border-t border-blue-100 px-5 py-3.5 text-sm leading-relaxed text-slate-600">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </SpotlightCard>
      </ScrollReveal>

      {/* Bottom Action Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-gradient-to-br from-[#061233] via-[#0e2a7a] to-[#1d4ed8] p-6 text-white shadow-xl sm:flex-row sm:items-center sm:p-8">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-200">
            <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
            Sudah Memahami Ketentuan?
          </div>
          <h3 className="text-lg font-extrabold sm:text-xl">
            Lanjut Pilih Jadwal Lapangan Sekarang
          </h3>
          <p className="text-xs text-blue-100/90 sm:text-sm">
            Cek jam bermain yang masih kosong atau hubungi admin bila ada pertanyaan.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/jadwal"
            className={cn(
              buttonVariants({ size: 'lg' }),
              'group h-11 rounded-xl bg-white px-5 text-sm font-bold text-blue-700 hover:bg-blue-50',
            )}
          >
            <Calendar className="mr-2 h-4 w-4" />
            Lihat Jadwal
            <ArrowRight className="ml-1.5 h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Link>
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              buttonVariants({ variant: 'outline', size: 'lg' }),
              'h-11 rounded-xl border-white/30 bg-white/10 px-4 text-sm font-semibold text-white hover:bg-white/20 hover:text-white',
            )}
          >
            <MessageCircle className="mr-2 h-4 w-4 text-emerald-300" />
            WhatsApp Admin
          </a>
        </div>
      </div>
    </div>
  );
}
