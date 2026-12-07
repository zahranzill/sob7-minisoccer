import { Suspense } from 'react';
import Image from 'next/image';
import { connection } from 'next/server';
import { FileCheck2, Lock, ShieldCheck } from 'lucide-react';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import { getVenueSettings } from '@/modules/venue/service';
import { PolicyInteractiveView } from '@/components/policy/policy-interactive-view';
import { Badge } from '@/components/ui/badge';

async function KebijakanContent() {
  await connection();
  const settings = await getVenueSettings().catch(() => null);

  const venueName = settings?.name ?? 'SOB.7 Mini Soccer';
  const version = settings?.policyVersion ?? 'v1';
  const timezone = settings?.timezone ?? 'Asia/Jakarta';
  const dpMode = settings?.dpMode ?? 'FIXED';
  const dpMinPercent = settings?.dpMinPercent ?? 30;
  const dpMinAmount = settings?.dpMinAmount ?? 100_000;
  const dpNightMinAmount = settings?.dpNightMinAmount ?? 150_000;
  const holdMinutes = settings?.holdMinutes ?? 5;
  const settlementHours = settings?.settlementDeadlineHours ?? 24;
  const minBookingHours = settings?.minBookingHours ?? 1;
  const maxBookingHours = settings?.maxBookingHours ?? 3;
  const maxAdvanceDays = settings?.maxAdvanceDays ?? 30;

  const waHref = buildWhatsAppUrl(
    settings?.whatsappNumber ?? '6285284661686',
    `Halo Admin ${venueName}, saya ingin bertanya mengenai kebijakan pemesanan & pembayaran.`,
  );

  return (
    <PolicyInteractiveView
      venueName={venueName}
      policyVersion={version}
      timezone={timezone}
      dpMode={dpMode}
      dpMinPercent={dpMinPercent}
      dpMinAmount={dpMinAmount}
      dpNightMinAmount={dpNightMinAmount}
      holdMinutes={holdMinutes}
      settlementHours={settlementHours}
      minBookingHours={minBookingHours}
      maxBookingHours={maxBookingHours}
      maxAdvanceDays={maxAdvanceDays}
      waHref={waHref}
    />
  );
}

function KebijakanSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
          />
        ))}
      </div>
      <div className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
    </div>
  );
}

export default function KebijakanPage() {
  return (
    <div className="space-y-10 pb-16">
      {/* Atmospheric Stadium Header */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#040b1f] via-[#0b2369] to-[#1d4ed8] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <Image
            src="/images/lapangan-sob7-arena.jpg"
            alt=""
            fill
            className="object-cover object-center opacity-15 mix-blend-luminosity"
            sizes="100vw"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#040b1f]/90 via-[#0b2369]/85 to-[#1d4ed8]/80" />
          <div className="animate-sob7-beam absolute -right-16 -top-20 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl" />
        </div>

        <div className="container relative z-10 mx-auto max-w-5xl px-4 py-10 lg:py-12">
          <div className="animate-sob7-fade-up flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1 text-xs font-semibold text-sky-200 backdrop-blur-md">
                <FileCheck2 className="h-3.5 w-3.5 text-emerald-300" />
                Aturan Resmi &amp; Ketentuan Bermain
              </div>
              <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
                Kebijakan &amp; Syarat Penggunaan
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-blue-100/90 sm:text-base">
                Informasi lengkap mengenai cara pemesanan, pembayaran uang muka (DP), tata tertib
                penggunaan lapangan, serta keamanan data pelanggan SOB.7 Mini Soccer.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Badge className="border-emerald-400/35 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 backdrop-blur-md hover:bg-emerald-500/25">
                <ShieldCheck className="mr-1.5 h-3.5 w-3.5 text-emerald-300" />
                Free Wasit &amp; Minuman 1 Karton
              </Badge>
              <Badge className="border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-blue-100 backdrop-blur-md hover:bg-white/15">
                <ShieldCheck className="mr-1.5 h-3.5 w-3.5 text-emerald-300" />
                Tanpa Pengembalian Dana
              </Badge>
              <Badge className="border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-blue-100 backdrop-blur-md hover:bg-white/15">
                <Lock className="mr-1.5 h-3.5 w-3.5 text-sky-300" />
                Data Pelanggan Aman
              </Badge>
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto max-w-5xl px-4">
        <Suspense fallback={<KebijakanSkeleton />}>
          <KebijakanContent />
        </Suspense>
      </div>
    </div>
  );
}
