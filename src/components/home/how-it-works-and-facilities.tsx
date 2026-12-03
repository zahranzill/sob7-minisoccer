'use client';

import type { LucideIcon } from 'lucide-react';
import {
  Bath,
  CalendarSearch,
  Car,
  CheckCircle2,
  Coffee,
  Compass,
  Lightbulb,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trees,
  Trophy,
  Wallet,
} from 'lucide-react';
import { ScrollReveal, SpotlightCard } from './motion-primitives';

const BOOKING_STEPS = [
  {
    step: '01',
    title: 'Pilih Jadwal & Jam',
    description:
      'Cek jadwal kosong per 1 jam secara real-time untuk hari ini hingga beberapa minggu ke depan.',
    icon: CalendarSearch,
  },
  {
    step: '02',
    title: 'Tentukan DP / Lunas',
    description:
      'Pilih bayar uang muka sesuai ketentuan venue atau langsung lunasi penuh dalam satu klik.',
    icon: Wallet,
  },
  {
    step: '03',
    title: 'Bayar Aman & Cepat',
    description:
      'Slot langsung dikunci sementara selama pembayaran berlangsung agar tidak diambil tim lain.',
    icon: QrCode,
  },
  {
    step: '04',
    title: 'Check-In & Main',
    description:
      'Dapatkan kode booking resmi, tunjukkan ke admin 30 menit sebelum kick-off, dan nikmati laga!',
    icon: Trophy,
  },
];

function resolveFacilityMeta(name: string): { icon: LucideIcon; hint: string } {
  const lower = name.toLowerCase();
  if (lower.includes('rumput') || lower.includes('lapangan') || lower.includes('sintetis')) {
    return { icon: Trees, hint: 'Permukaan empuk, nyaman untuk manuver & aman untuk lutut.' };
  }
  if (lower.includes('lampu') || lower.includes('cahaya') || lower.includes('malam')) {
    return { icon: Lightbulb, hint: 'Penerangan merata dan terang untuk pertandingan malam.' };
  }
  if (lower.includes('parkir')) {
    return { icon: Car, hint: 'Area parkir kendaraan roda dua maupun roda empat yang lega.' };
  }
  if (lower.includes('mushola') || lower.includes('ibadah')) {
    return { icon: Compass, hint: 'Area ibadah bersih dan nyaman tersedia di lingkungan venue.' };
  }
  if (lower.includes('kantin') || lower.includes('minum') || lower.includes('cafe')) {
    return { icon: Coffee, hint: 'Minuman segar dan camilan ringan untuk jeda antar babak.' };
  }
  if (
    lower.includes('toilet') ||
    lower.includes('kamar mandi') ||
    lower.includes('mandi') ||
    lower.includes('bilas') ||
    lower.includes('wc')
  ) {
    return {
      icon: Bath,
      hint: 'Toilet dan kamar mandi bersih untuk bilas serta ganti pakaian setelah bermain.',
    };
  }
  return { icon: CheckCircle2, hint: 'Fasilitas pendukung resmi untuk kenyamanan seluruh pemain.' };
}

export function AthleticTicker({ items }: { items: string[] }) {
  const uniqueItems = Array.from(new Set(items)).filter(Boolean);
  if (uniqueItems.length === 0) return null;

  return (
    <div className="sob7-marquee-wrap relative overflow-hidden border-y border-sky-400/25 bg-gradient-to-r from-[#07153f] via-[#1d4ed8] to-[#07153f] py-3.5 text-white shadow-sm">
      <div className="animate-sob7-marquee flex w-max items-center gap-8 whitespace-nowrap will-change-transform">
        {[0, 1].map((dup) => (
          <div
            key={dup}
            aria-hidden={dup === 1 ? true : undefined}
            className="flex shrink-0 items-center gap-8 pr-8"
          >
            {uniqueItems.map((label) => (
              <div
                key={`${dup}-${label}`}
                className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.16em]"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                <span>{label}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function HowItWorksSection({ holdMinutes }: { holdMinutes: number }) {
  return (
    <section className="container mx-auto px-4">
      <ScrollReveal>
        <div className="mb-8 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
          <div className="space-y-1.5">
            <span className="inline-flex items-center rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              Alur Pemesanan Praktis
            </span>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Booking Lapangan Hanya 4 Langkah
            </h2>
          </div>
          <p className="text-xs font-medium text-slate-500 sm:text-sm">
            Slot ditahan otomatis {holdMinutes} menit selama proses pembayaran.
          </p>
        </div>
      </ScrollReveal>

      <div className="relative grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {BOOKING_STEPS.map((item, idx) => {
          const Icon = item.icon;
          return (
            <ScrollReveal key={item.step} delayMs={idx * 80}>
              <SpotlightCard className="group flex h-full flex-col justify-between overflow-hidden border-blue-100/90 p-6 transition-all duration-300 hover:-translate-y-1 hover:border-blue-300 hover:shadow-lg hover:shadow-blue-900/5">
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-md shadow-blue-600/25 transition-transform duration-300 group-hover:scale-105">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-display text-3xl font-black italic text-blue-100 transition-colors group-hover:text-blue-200">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="mt-5 font-display text-lg font-extrabold text-slate-900">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.description}</p>
                </div>
                <div className="mt-5 h-1 w-12 rounded-full bg-gradient-to-r from-blue-600 to-emerald-400 transition-all duration-300 group-hover:w-20" />
              </SpotlightCard>
            </ScrollReveal>
          );
        })}
      </div>
    </section>
  );
}

export function FacilitiesSection({ facilities }: { facilities: string[] }) {
  return (
    <section className="container mx-auto px-4">
      <ScrollReveal>
        <div className="mb-6 space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-700">
            <ShieldCheck className="h-4 w-4" />
            Kenyamanan Tim
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Fasilitas Venue SOB.7
          </h2>
          <p className="max-w-2xl text-sm text-slate-600">
            Dirancang agar sesi latihan rutin, sparing komunitas, maupun turnamen internal berjalan
            nyaman.
          </p>
        </div>
      </ScrollReveal>

      <ScrollReveal delayMs={40}>
        <div className="mb-5 flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white p-4 shadow-xs dark:border-emerald-500/30 dark:from-emerald-950/45 dark:via-teal-950/35 dark:to-slate-900 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-emerald-950 sm:text-base">
                1 Booking Free Wasit &amp; Free Minuman per Karton
              </p>
              <p className="text-xs text-emerald-800 sm:text-sm">
                Setiap pemesanan lapangan sudah termasuk gratis wasit pertandingan dan gratis 1
                karton minuman untuk tim Anda.
              </p>
            </div>
          </div>
        </div>
      </ScrollReveal>

      {facilities.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Informasi fasilitas venue sedang diperbarui oleh pengelola.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {facilities.map((facility, idx) => {
            const { icon: Icon, hint } = resolveFacilityMeta(facility);
            return (
              <ScrollReveal key={facility} delayMs={idx * 60}>
                <SpotlightCard className="flex h-full items-start gap-4 p-5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-700">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 sm:text-base">{facility}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">{hint}</p>
                  </div>
                </SpotlightCard>
              </ScrollReveal>
            );
          })}
        </div>
      )}
    </section>
  );
}
