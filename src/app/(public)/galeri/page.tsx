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
    'Galeri foto lapangan rumput sintetis siang & malam hari, tempat pemain cadangan, area parkir luas, mushola, toilet, kamar ganti, dan kantin SOB.7 Mini Soccer.',
};

async function GaleriContent() {
  await connection();
  const settings = await getVenueSettings().catch(() => null);

  const venueName = settings?.name ?? 'SOB.7 Mini Soccer';
  const items = buildVenueGalleryItems(settings?.photos ?? []);
  const waHref = buildWhatsAppUrl(
    settings?.whatsappNumber ?? '6285284661686',
    `Halo Admin ${venueName}, saya ingin bertanya mengenai fasilitas dan ketersediaan jadwal lapangan.`,
  );

  return <VenueGalleryView venueName={venueName} items={items} waHref={waHref} />;
}

function GaleriSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className="aspect-[4/3] animate-pulse rounded-2xl border border-slate-200 bg-white"
        />
      ))}
    </div>
  );
}

export default function GaleriPage() {
  return (
    <div className="space-y-6 pb-14 sm:space-y-8 sm:pb-16">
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

        <div className="container relative z-10 mx-auto max-w-6xl px-4 py-6 sm:py-9">
          <div className="animate-sob7-fade-up flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-0.5 text-[11px] font-semibold text-sky-200 backdrop-blur-md sm:text-xs">
                <Images className="h-3.5 w-3.5 text-emerald-300" />
                Dokumentasi Resmi Arena
              </div>
              <h1 className="text-2xl font-black tracking-tight sm:text-3xl">
                Galeri Lapangan &amp; Fasilitas
              </h1>
              <p className="max-w-xl text-xs leading-relaxed text-blue-100/90 sm:text-sm">
                Ketuk foto mana saja untuk memperbesar dan melihat detail lapangan serta fasilitas
                venue.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              <Badge className="border-emerald-400/35 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 backdrop-blur-md hover:bg-emerald-500/25 sm:text-xs">
                <Camera className="mr-1 h-3.5 w-3.5 text-emerald-300" />
                Siang &amp; Malam
              </Badge>
              <Badge className="border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-blue-100 backdrop-blur-md hover:bg-white/15 sm:text-xs">
                <Armchair className="mr-1 h-3.5 w-3.5 text-sky-300" />
                Mushola, Toilet &amp; Ganti
              </Badge>
              <Badge className="border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-blue-100 backdrop-blur-md hover:bg-white/15 sm:text-xs">
                <Car className="mr-1 h-3.5 w-3.5 text-amber-300" />
                Parkir &amp; Kantin
              </Badge>
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto max-w-6xl px-3 sm:px-4">
        <Suspense fallback={<GaleriSkeleton />}>
          <GaleriContent />
        </Suspense>
      </div>
    </div>
  );
}
