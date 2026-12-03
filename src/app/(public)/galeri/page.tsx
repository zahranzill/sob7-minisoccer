import type { Metadata } from 'next';
import { Suspense } from 'react';
import Image from 'next/image';
import { connection } from 'next/server';
import { Armchair, Camera, Car, Images } from 'lucide-react';
import { buildVenueGalleryItems } from '@/lib/gallery-data';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import { getVenueSettings } from '@/modules/venue/service';
import { VenueGalleryView } from '@/components/gallery/venue-gallery-view';
import { Badge } from '@/components/ui/badge';

export const metadata: Metadata = {
  title: 'Galeri Lapangan & Fasilitas | SOB.7 Mini Soccer',
  description:
    'Galeri foto lapangan rumput sintetis, tempat pemain cadangan (bench), area parkir luas, dan fasilitas pendukung di SOB.7 Mini Soccer.',
};

async function GaleriContent() {
  await connection();
  const settings = await getVenueSettings().catch(() => null);

  const venueName = settings?.name ?? 'SOB.7 Mini Soccer';
  const items = buildVenueGalleryItems(settings?.photos ?? []);
  const facilities = settings?.facilities ?? [];
  const waHref = buildWhatsAppUrl(
    settings?.whatsappNumber ?? '6285284661686',
    `Halo Admin ${venueName}, saya ingin bertanya mengenai fasilitas dan ketersediaan jadwal lapangan.`,
  );

  return (
    <VenueGalleryView
      venueName={venueName}
      items={items}
      venueFacilities={facilities}
      waHref={waHref}
    />
  );
}

function GaleriSkeleton() {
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
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="aspect-video animate-pulse rounded-2xl border border-slate-200 bg-white"
          />
        ))}
      </div>
    </div>
  );
}

export default function GaleriPage() {
  return (
    <div className="space-y-10 pb-16">
      {/* Atmospheric Stadium Header */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#040b1f] via-[#0b2369] to-[#1d4ed8] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <Image
            src="/images/galeri/lapangan-panorama-gawang.jpg"
            alt=""
            fill
            className="object-cover object-center opacity-20 mix-blend-luminosity"
            sizes="100vw"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#040b1f]/90 via-[#0b2369]/85 to-[#1d4ed8]/80" />
          <div className="animate-sob7-beam absolute -right-16 -top-20 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl" />
        </div>

        <div className="container relative z-10 mx-auto max-w-6xl px-4 py-10 lg:py-12">
          <div className="animate-sob7-fade-up flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1 text-xs font-semibold text-sky-200 backdrop-blur-md">
                <Images className="h-3.5 w-3.5 text-emerald-300" />
                Dokumentasi Resmi Arena
              </div>
              <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
                Galeri Lapangan &amp; Fasilitas Venue
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-blue-100/90 sm:text-base">
                Lihat kondisi terbaru lapangan rumput sintetis SOB.7 Mini Soccer, area tempat pemain
                cadangan, serta pelataran parkir sebelum Anda melakukan booking jadwal.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Badge className="border-emerald-400/35 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 backdrop-blur-md hover:bg-emerald-500/25">
                <Camera className="mr-1.5 h-3.5 w-3.5 text-emerald-300" />
                Foto Asli Lapangan
              </Badge>
              <Badge className="border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-blue-100 backdrop-blur-md hover:bg-white/15">
                <Armchair className="mr-1.5 h-3.5 w-3.5 text-sky-300" />
                Bench Pemain Cadangan
              </Badge>
              <Badge className="border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-blue-100 backdrop-blur-md hover:bg-white/15">
                <Car className="mr-1.5 h-3.5 w-3.5 text-amber-300" />
                Area Parkir Luas
              </Badge>
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto max-w-6xl px-4">
        <Suspense fallback={<GaleriSkeleton />}>
          <GaleriContent />
        </Suspense>
      </div>
    </div>
  );
}
