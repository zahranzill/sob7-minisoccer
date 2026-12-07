'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  Clock,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatJakartaDate } from '@/lib/format';
import { AnimatedNumber } from './motion-primitives';

function formatCompactRupiah(amount: number): string {
  if (amount >= 1_000 && amount % 1_000 === 0) {
    return `Rp${(amount / 1_000).toLocaleString('id-ID')}rb`;
  }
  return `Rp${amount.toLocaleString('id-ID')}`;
}

function formatScoreboardDate(dateStr: string | null): string | null {
  if (!dateStr) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return formatJakartaDate(`${dateStr}T12:00:00+07:00`);
  }
  return dateStr;
}

export interface HeroShowcaseProps {
  venueName: string;
  description: string;
  address: string;
  timezone: string;
  startingPrice: number | null;
  sampleMinDp: number | null;
  dpSummaryLabel: string;
  dpDayAmount?: number | null;
  dpNightAmount?: number | null;
  minBookingHours: number;
  maxBookingHours: number;
  holdMinutes: number;
  todayHoursLabel: string;
  todayHoursCaption?: string;
  todayIsOpen: boolean | null;
  todayAvailableCount: number | null;
  tomorrowAvailableCount: number | null;
  todayDate: string | null;
  tomorrowDate: string | null;
  waHref: string;
  mapHref: string | null;
  hasLiveDb: boolean;
}

export function HeroShowcase({
  venueName,
  description,
  address,
  startingPrice,
  sampleMinDp,
  dpSummaryLabel,
  dpDayAmount = null,
  dpNightAmount = null,
  minBookingHours,
  maxBookingHours,
  holdMinutes,
  todayHoursLabel,
  todayHoursCaption = 'Close Order 22:00 WIB',
  todayIsOpen,
  todayAvailableCount,
  tomorrowAvailableCount,
  todayDate,
  tomorrowDate,
  waHref,
  mapHref,
  hasLiveDb,
}: HeroShowcaseProps) {
  const hasTieredDp = dpDayAmount !== null && dpNightAmount !== null && dpNightAmount > dpDayAmount;
  const todayDateLabel = formatScoreboardDate(todayDate);
  const tomorrowDateLabel = formatScoreboardDate(tomorrowDate);

  return (
    <section
      data-testid="hero-showcase-section"
      className="relative overflow-hidden bg-black text-white"
    >
      {/* Real pitch backdrop with medium black vignette & subtle edge accents */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <Image
          src="/images/galeri/lapangan-panorama-gawang.jpg"
          alt=""
          fill
          className="scale-[1.02] object-cover object-center brightness-[0.95] contrast-[1.04] saturate-[1.05]"
          sizes="100vw"
          priority
        />
        <div
          data-testid="hero-vignette-overlay"
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 88% 82% at 55% 48%, rgba(0, 0, 0, 0) 38%, rgba(0, 0, 0, 0.22) 72%, rgba(0, 0, 0, 0.52) 100%)',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/48 via-black/10 to-black/25" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/28 via-transparent to-black/48" />
      </div>

      <div className="container relative z-10 mx-auto px-4 pb-10 pt-8 sm:pb-12 sm:pt-10 lg:pb-16 lg:pt-14">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-10">
          {/* Left Content */}
          <div className="space-y-5 sm:space-y-6 lg:col-span-7">
            <div className="animate-sob7-fade-up space-y-2.5 sm:space-y-3">
              <h1 className="font-display text-3xl font-black tracking-tight drop-shadow-[0_3px_14px_rgba(0,0,0,0.85)] sm:text-5xl lg:text-[3.6rem] lg:leading-[1.03]">
                <span className="block italic text-white">{venueName}</span>
                <span className="mt-1.5 block bg-gradient-to-r from-emerald-300 via-white to-sky-200 bg-clip-text text-xl font-extrabold not-italic text-transparent sm:text-3xl lg:text-[2.15rem]">
                  Arena Mini Soccer Modern &amp; Booking Cepat
                </span>
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-white/95 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] sm:text-lg">
                {description}
              </p>
            </div>

            {/* Spec pills */}
            <div
              className="animate-sob7-fade-up grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
              style={{ animationDelay: '100ms' }}
            >
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/40 px-3 py-2 text-xs font-semibold text-zinc-100 shadow-sm backdrop-blur-md sm:py-1.5">
                <Users className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                <span className="truncate">Fleksibel / Min. 8v8</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/40 px-3 py-2 text-xs font-semibold text-zinc-100 shadow-sm backdrop-blur-md sm:py-1.5">
                <Clock className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                <span className="truncate">
                  Durasi {minBookingHours}–{maxBookingHours} Jam
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/40 px-3 py-2 text-xs font-semibold text-zinc-100 shadow-sm backdrop-blur-md sm:py-1.5">
                <Timer className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                <span className="truncate">Hold Slot {holdMinutes} Menit</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-black/40 px-3 py-2 text-xs font-semibold text-zinc-100 shadow-sm backdrop-blur-md sm:py-1.5">
                <Zap className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span className="truncate">Konfirmasi Otomatis</span>
              </span>
              <span className="col-span-2 inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-black/45 px-3 py-2 text-xs font-semibold text-emerald-200 shadow-sm backdrop-blur-md sm:col-span-1 sm:py-1.5">
                <Trophy className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                <span className="truncate">Free Wasit &amp; Minuman 1 Karton</span>
              </span>
            </div>

            {/* Price Banner */}
            {startingPrice !== null && (
              <div
                className="animate-sob7-fade-up flex w-full items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-white/20 bg-black/45 px-4 py-3 shadow-xl shadow-black/45 backdrop-blur-md sm:inline-flex sm:w-auto sm:justify-start sm:gap-x-5 sm:px-5 sm:py-3.5"
                style={{ animationDelay: '160ms' }}
              >
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-300 sm:text-[11px]">
                    Tarif Sewa Mulai Dari
                  </p>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-display text-2xl font-black text-white sm:text-3xl">
                      <AnimatedNumber value={startingPrice} prefix="Rp" />
                    </span>
                    <span className="text-xs font-medium text-zinc-300 sm:text-sm">/ jam</span>
                  </div>
                </div>
                {sampleMinDp !== null && (
                  <div className="border-l border-white/20 pl-4 text-right sm:pl-5 sm:text-left">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-200 sm:text-[11px]">
                      DP Per Jam
                    </p>
                    <p className="text-xs font-bold text-emerald-300 sm:text-sm">
                      Mulai Rp{sampleMinDp.toLocaleString('id-ID')}/jam
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Action CTAs */}
            <div
              className="animate-sob7-fade-up flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3"
              style={{ animationDelay: '220ms' }}
            >
              <Link href="/jadwal" className="w-full sm:w-auto">
                <Button
                  size="lg"
                  className="group h-12 w-full rounded-xl bg-white px-6 text-sm font-black text-slate-950 shadow-xl shadow-black/40 transition-all hover:-translate-y-0.5 hover:bg-zinc-100 hover:shadow-2xl sm:w-auto"
                >
                  <Calendar className="mr-2 h-4 w-4 text-emerald-600" />
                  Booking Sekarang
                  <ArrowRight className="ml-2 h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                </Button>
              </Link>
              <div
                className={
                  hasLiveDb ? 'grid grid-cols-2 gap-2.5 sm:flex sm:gap-3' : 'flex sm:gap-3'
                }
              >
                {hasLiveDb && (
                  <a href="#ketersediaan" className="w-full sm:w-auto">
                    <Button
                      size="lg"
                      variant="outline"
                      className="h-11 w-full rounded-xl border-white/25 bg-black/40 px-4 text-xs font-bold text-white backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-white/55 hover:bg-black/55 hover:text-white sm:h-12 sm:px-5 sm:text-sm"
                    >
                      Cek Slot Kosong
                    </Button>
                  </a>
                )}
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto"
                >
                  <Button
                    size="lg"
                    variant="outline"
                    className="h-11 w-full rounded-xl border-white/25 bg-black/40 px-4 text-xs font-semibold text-zinc-100 backdrop-blur-md hover:border-emerald-300/60 hover:bg-black/55 hover:text-white sm:h-12 sm:px-5 sm:text-sm"
                  >
                    <MessageCircle className="mr-1.5 h-4 w-4 text-emerald-300" />
                    Chat Admin
                  </Button>
                </a>
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Stadium Showcase */}
          <div className="animate-sob7-fade-up lg:col-span-5" style={{ animationDelay: '180ms' }}>
            <div className="group relative rounded-3xl border border-white/20 bg-black/35 p-2.5 shadow-2xl shadow-black/50 backdrop-blur-md sm:rounded-[28px] sm:p-3">
              {/* Top-left floating badge */}
              <div className="animate-sob7-float absolute left-4 top-4 z-20 flex items-center gap-2 rounded-xl border border-white/25 bg-black/75 px-3 py-1.5 text-[11px] font-bold text-white shadow-xl backdrop-blur-md sm:-left-4 sm:-top-3.5 sm:rounded-2xl sm:px-3.5 sm:py-2 sm:text-xs">
                {todayAvailableCount !== null && todayIsOpen !== null ? (
                  <>
                    <span
                      className={
                        todayIsOpen && todayAvailableCount > 0
                          ? 'h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]'
                          : 'h-2.5 w-2.5 rounded-full bg-amber-400'
                      }
                    />
                    <span>
                      {todayIsOpen
                        ? `${todayAvailableCount} Slot Kosong Hari Ini`
                        : 'Hari Ini Tutup'}
                    </span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5 text-sky-300" />
                    <span>Lapangan Utama SOB.7</span>
                  </>
                )}
              </div>

              {/* Top-right pill (desktop/tablet so it never collides on small phones) */}
              <div className="absolute right-5 top-5 z-20 hidden items-center gap-1.5 rounded-full border border-white/25 bg-black/55 px-3 py-1 text-[11px] font-bold text-white shadow backdrop-blur-md sm:inline-flex">
                <Trophy className="h-3 w-3 text-amber-300" />
                Rumput Sintetis Pro
              </div>

              <div className="relative aspect-[16/10] overflow-hidden rounded-2xl">
                <Image
                  src="/images/lapangan-sob7-arena2.jpeg"
                  alt={`Suasana lapangan ${venueName}`}
                  fill
                  className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  sizes="(max-width: 1024px) 100vw, 45vw"
                  priority
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />

                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 sm:p-5">
                  <div className="min-w-0">
                    <p className="font-display text-base font-extrabold tracking-tight text-white">
                      {venueName}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-zinc-200/90">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                      <span className="truncate">{address}</span>
                    </p>
                  </div>
                  {mapHref ? (
                    <a
                      href={mapHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 rounded-xl border border-white/25 bg-black/45 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-md transition-colors hover:bg-white hover:text-slate-950"
                    >
                      Buka Peta
                    </a>
                  ) : (
                    <Link
                      href="/jadwal"
                      className="shrink-0 rounded-xl border border-white/25 bg-black/45 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-md transition-colors hover:bg-white hover:text-slate-950"
                    >
                      Lihat Jadwal
                    </Link>
                  )}
                </div>
              </div>

              {/* Matchday Arena Quick Strip */}
              <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-black/45 p-2.5 text-center text-[11px]">
                <div className="rounded-xl bg-white/[0.06] px-2 py-1.5">
                  <p className="text-zinc-300">Metode Bayar</p>
                  <p className="mt-0.5 font-bold text-emerald-300">Transfer Bank</p>
                </div>
                <div className="rounded-xl bg-white/[0.06] px-2 py-1.5">
                  <p className="text-zinc-300">Lampu Malam</p>
                  <p className="mt-0.5 font-bold text-sky-300">LED Stadion</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 4 Scoreboard Metrics Strip */}
        <div
          data-testid="hero-scoreboard-strip"
          className="animate-sob7-fade-up mt-7 grid grid-cols-2 items-stretch gap-2.5 sm:mt-10 sm:gap-3 lg:grid-cols-4 lg:gap-4"
          style={{ animationDelay: '320ms' }}
        >
          <div className="flex h-full flex-col justify-between gap-2.5 rounded-2xl border border-white/15 border-t-2 border-t-sky-400 bg-black/50 p-3.5 shadow-lg shadow-black/35 backdrop-blur-md transition-colors hover:bg-black/65 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-200/90 sm:text-xs">
                Kosong Hari Ini
              </p>
              <Calendar className="h-3.5 w-3.5 shrink-0 text-sky-300/80" aria-hidden="true" />
            </div>
            <p className="font-display text-2xl font-black leading-none tracking-tight text-white sm:text-3xl">
              {todayAvailableCount !== null ? (
                <>
                  <AnimatedNumber value={todayAvailableCount} />{' '}
                  <span className="font-sans text-xs font-medium text-zinc-300">slot</span>
                </>
              ) : (
                <span className="font-sans text-sm font-semibold sm:text-base">Real-Time</span>
              )}
            </p>
            <p className="text-[11px] font-medium text-zinc-300/90">
              {todayDateLabel ?? 'Update slot langsung'}
            </p>
          </div>

          <div className="flex h-full flex-col justify-between gap-2.5 rounded-2xl border border-white/15 border-t-2 border-t-emerald-400 bg-black/50 p-3.5 shadow-lg shadow-black/35 backdrop-blur-md transition-colors hover:bg-black/65 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200/90 sm:text-xs">
                Kosong Besok
              </p>
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-300/80" aria-hidden="true" />
            </div>
            <p className="font-display text-2xl font-black leading-none tracking-tight text-white sm:text-3xl">
              {tomorrowAvailableCount !== null ? (
                <>
                  <AnimatedNumber value={tomorrowAvailableCount} />{' '}
                  <span className="font-sans text-xs font-medium text-zinc-300">slot</span>
                </>
              ) : (
                <span className="font-sans text-sm font-semibold sm:text-base">Hingga 30 Hari</span>
              )}
            </p>
            <p className="text-[11px] font-medium text-zinc-300/90">
              {tomorrowDateLabel ?? 'Booking cepat anti bentrok'}
            </p>
          </div>

          <div className="flex h-full flex-col justify-between gap-2.5 rounded-2xl border border-white/15 border-t-2 border-t-white/75 bg-black/50 p-3.5 shadow-lg shadow-black/35 backdrop-blur-md transition-colors hover:bg-black/65 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-200 sm:text-xs">
                Jam Main Hari Ini
              </p>
              <Clock className="h-3.5 w-3.5 shrink-0 text-zinc-300/80" aria-hidden="true" />
            </div>
            <p className="font-display text-base font-black leading-none tracking-tight tabular-nums text-white sm:text-2xl">
              {todayHoursLabel}
            </p>
            <p className="text-[11px] font-medium text-emerald-300">{todayHoursCaption}</p>
          </div>

          <div className="flex h-full flex-col justify-between gap-2.5 rounded-2xl border border-white/15 border-t-2 border-t-amber-400 bg-black/50 p-3.5 shadow-lg shadow-black/35 backdrop-blur-md transition-colors hover:bg-black/65 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-200 sm:text-xs">
                Ketentuan DP
              </p>
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-300/90" aria-hidden="true" />
            </div>
            {hasTieredDp ? (
              <div
                data-testid="hero-dp-tiered"
                className="grid grid-cols-2 divide-x divide-white/15"
              >
                <div className="pr-2">
                  <p className="text-[10px] font-semibold text-zinc-300/90 sm:text-[11px]">
                    Jam 07–17
                  </p>
                  <p className="mt-0.5 font-display text-base font-black leading-none tracking-tight tabular-nums text-white sm:text-xl">
                    {formatCompactRupiah(dpDayAmount)}
                    <span className="ml-0.5 font-sans text-[10px] font-semibold text-zinc-300 sm:text-[11px]">
                      /jam
                    </span>
                  </p>
                </div>
                <div className="pl-2.5">
                  <p className="text-[10px] font-semibold text-amber-200/90 sm:text-[11px]">
                    Jam 17–22+
                  </p>
                  <p className="mt-0.5 font-display text-base font-black leading-none tracking-tight tabular-nums text-amber-300 sm:text-xl">
                    {formatCompactRupiah(dpNightAmount)}
                    <span className="ml-0.5 font-sans text-[10px] font-semibold text-amber-200/90 sm:text-[11px]">
                      /jam
                    </span>
                  </p>
                </div>
              </div>
            ) : (
              <p className="font-display text-xl font-black leading-none tracking-tight text-white sm:text-2xl">
                {dpSummaryLabel}
              </p>
            )}
            <p className="text-[11px] font-medium text-zinc-300/90">
              {hasTieredDp
                ? 'Otomatis × jumlah jam (maks 3 jam)'
                : 'Bayar DP atau langsung Lunas'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
