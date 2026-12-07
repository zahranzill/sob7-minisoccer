'use client';

import Link from 'next/link';
import { ArrowRight, Calendar, FileText, MapPin, MessageCircle, ShieldCheck } from 'lucide-react';
import { formatIdr } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { ScrollReveal } from './motion-primitives';

export function ClosingCtaSection({
  venueName,
  address,
  mapHref,
  waHref,
  dpMode,
  dpMinPercent,
  dpMinAmount,
  dpNightMinAmount,
  settlementDeadlineHours,
  holdMinutes,
}: {
  venueName: string;
  address: string;
  mapHref: string;
  waHref: string;
  dpMode: 'PERCENT' | 'FIXED';
  dpMinPercent: number;
  dpMinAmount: number;
  dpNightMinAmount?: number;
  settlementDeadlineHours: number;
  holdMinutes: number;
}) {
  const effectiveNightDp = dpNightMinAmount ?? dpMinAmount;
  const dpLabel =
    dpMode === 'FIXED'
      ? effectiveNightDp > dpMinAmount
        ? `DP ${formatIdr(dpMinAmount)}/jam (07–17) / ${formatIdr(effectiveNightDp)}/jam (17+)`
        : `DP min ${formatIdr(dpMinAmount)}/jam`
      : `DP min ${dpMinPercent}%`;

  return (
    <section className="container mx-auto px-4">
      <ScrollReveal>
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#020817] via-[#0a1d56] to-[#1d4ed8] p-5 text-white shadow-2xl shadow-blue-950/25 sm:p-10 lg:p-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-sky-400/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-emerald-400/15 blur-3xl"
          />
          <svg
            aria-hidden="true"
            viewBox="0 0 600 300"
            fill="none"
            className="pointer-events-none absolute inset-y-0 right-0 h-full opacity-[0.06]"
          >
            <circle cx="480" cy="150" r="120" stroke="white" strokeWidth="2" />
            <line x1="480" y1="0" x2="480" y2="300" stroke="white" strokeWidth="2" />
          </svg>

          <div className="relative z-10 grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="space-y-4 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1 text-xs font-semibold text-sky-200 backdrop-blur-md">
                <MapPin className="h-3.5 w-3.5 text-emerald-300" />
                Lokasi &amp; Informasi Penting
              </div>

              <h2 className="text-2xl font-black tracking-tight sm:text-3xl lg:text-4xl">
                Siap Bertanding di {venueName}?
              </h2>

              <p className="max-w-2xl text-sm leading-relaxed text-blue-100/90 sm:text-base">
                {address}. Kunci jam bermain favorit timmu sekarang sebelum terisi jadwal komunitas
                lain.
              </p>

              <div className="flex flex-wrap gap-2 pt-1 text-xs font-medium text-blue-100">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                  {dpLabel} • Hold {holdMinutes} menit
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5">
                  Pelunasan maks {settlementDeadlineHours} jam sebelum main
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-200">
                  1 Booking Free Wasit &amp; Minuman per Karton
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-md lg:col-span-5">
              <Link href="/jadwal" className="w-full">
                <Button
                  size="lg"
                  className="group h-12 w-full rounded-xl bg-white text-sm font-bold text-blue-700 shadow-lg hover:bg-blue-50"
                >
                  <Calendar className="mr-2 h-4 w-4" />
                  Pilih Jadwal Bermain
                  <ArrowRight className="ml-2 h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                </Button>
              </Link>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <a href={mapHref} target="_blank" rel="noopener noreferrer" className="w-full">
                  <Button
                    size="lg"
                    variant="outline"
                    className="h-11 w-full rounded-xl border-white/25 bg-white/5 text-xs font-semibold text-white hover:bg-white/15 hover:text-white"
                  >
                    <MapPin className="mr-1.5 h-4 w-4 text-sky-300" />
                    Buka di Google Maps
                  </Button>
                </a>
                <a href={waHref} target="_blank" rel="noopener noreferrer" className="w-full">
                  <Button
                    size="lg"
                    variant="outline"
                    className="h-11 w-full rounded-xl border-white/25 bg-white/5 text-xs font-semibold text-white hover:border-emerald-300/60 hover:bg-emerald-500/20 hover:text-white"
                  >
                    <MessageCircle className="mr-1.5 h-4 w-4 text-emerald-300" />
                    WhatsApp Admin
                  </Button>
                </a>
              </div>

              <Link
                href="/kebijakan"
                className="mt-1 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-blue-100/90 hover:text-white hover:underline"
              >
                <FileText className="h-3.5 w-3.5" />
                Baca Syarat Penggunaan &amp; Kebijakan Tanpa Refund
              </Link>
            </div>
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}
