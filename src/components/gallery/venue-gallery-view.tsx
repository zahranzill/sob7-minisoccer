'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Armchair,
  ArrowRight,
  Calendar,
  Camera,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Maximize2,
  MessageCircle,
  Sparkles,
  Trees,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { GalleryCategory, VenueGalleryItem } from '@/lib/gallery-data';
import { GALLERY_CATEGORY_LABELS } from '@/lib/gallery-data';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type FilterTab = 'all' | GalleryCategory;

interface FacilityCardStatus {
  name: string;
  description: string;
  hasPhoto: boolean;
  targetFilter?: FilterTab;
}

function buildFacilityDirectory(
  venueFacilities: string[],
  items: VenueGalleryItem[],
): FacilityCardStatus[] {
  const hasBenchPhoto = items.some((i) => i.category === 'bench');
  const hasParkingPhoto = items.some((i) => i.category === 'parkir');
  const hasFieldPhoto = items.some((i) => i.category === 'lapangan');

  const cards: FacilityCardStatus[] = [
    {
      name: 'Lapangan Rumput Sintetis Mini Soccer',
      description:
        'Lapangan mini soccer fleksibel (minimal 8v8) dengan rumput sintetis, jaring keliling, gawang arena, dan papan skor.',
      hasPhoto: hasFieldPhoto,
      targetFilter: 'lapangan',
    },
    {
      name: 'Tempat Pemain Cadangan (Bench)',
      description:
        'Dua unit bench beratap di pinggir lapangan untuk pemain cadangan dan ofisial tim.',
      hasPhoto: hasBenchPhoto,
      targetFilter: 'bench',
    },
    {
      name: 'Tempat Parkir Paving Block Luas',
      description:
        'Pelataran parkir kendaraan roda dua & empat tepat di depan area masuk lapangan.',
      hasPhoto: hasParkingPhoto,
      targetFilter: 'parkir',
    },
  ];

  const normalizedExisting = new Set(cards.map((c) => c.name.toLowerCase()));
  const incomingDefaults =
    venueFacilities.length > 0
      ? venueFacilities
      : ['Mushola', 'Kantin', 'Toilet / Kamar Mandi Bersih', 'Lampu Malam Arena'];

  for (const fac of incomingDefaults) {
    const clean = fac.trim();
    const lower = clean.toLowerCase();
    if (!clean) continue;
    if (
      lower.includes('rumput') ||
      lower.includes('lapangan') ||
      lower.includes('parkir') ||
      lower.includes('cadangan') ||
      lower.includes('bench')
    ) {
      continue;
    }
    if (normalizedExisting.has(lower)) continue;
    normalizedExisting.add(lower);

    let description = 'Fasilitas pendukung resmi arena — foto dokumentasi akan segera ditambahkan.';
    if (lower.includes('mushola')) {
      description =
        'Area ibadah nyaman di lingkungan venue. Foto detail fasilitas segera menyusul.';
    } else if (lower.includes('kantin') || lower.includes('cafe')) {
      description = 'Kantin minuman & area santai pemain. Foto dokumentasi area segera menyusul.';
    } else if (lower.includes('toilet') || lower.includes('mandi') || lower.includes('wc')) {
      description =
        'Toilet dan ruang bilas/ganti bersih untuk pemain. Foto detail segera menyusul.';
    } else if (lower.includes('lampu')) {
      description =
        'Penerangan lampu sorot malam merata ke seluruh lapangan. Foto malam segera menyusul.';
    }

    cards.push({
      name: clean,
      description,
      hasPhoto: false,
    });
  }

  return cards;
}

function getCategoryBadgeClass(category: GalleryCategory): string {
  switch (category) {
    case 'lapangan':
      return 'border-emerald-400/40 bg-emerald-600/90 text-white';
    case 'bench':
      return 'border-blue-400/40 bg-blue-600/90 text-white';
    case 'parkir':
      return 'border-amber-400/40 bg-amber-600/90 text-white';
    default:
      return 'border-slate-400/40 bg-slate-700/90 text-white';
  }
}

export function VenueGalleryView({
  venueName,
  items,
  venueFacilities,
  waHref,
}: {
  venueName: string;
  items: VenueGalleryItem[];
  venueFacilities: string[];
  waHref: string;
}) {
  const [activeCategory, setActiveCategory] = useState<FilterTab>('all');
  const [lightboxId, setLightboxId] = useState<string | null>(null);

  const categoryCounts = useMemo(() => {
    const counts: Record<FilterTab, number> = {
      all: items.length,
      lapangan: 0,
      bench: 0,
      parkir: 0,
      lainnya: 0,
    };
    for (const item of items) {
      counts[item.category] += 1;
    }
    return counts;
  }, [items]);

  const availableTabs = useMemo(() => {
    const order: FilterTab[] = ['all', 'lapangan', 'bench', 'parkir', 'lainnya'];
    return order.filter((tab) => tab === 'all' || categoryCounts[tab] > 0);
  }, [categoryCounts]);

  const filteredItems = useMemo(() => {
    if (activeCategory === 'all') return items;
    return items.filter((item) => item.category === activeCategory);
  }, [items, activeCategory]);

  const facilityCards = useMemo(
    () => buildFacilityDirectory(venueFacilities, items),
    [venueFacilities, items],
  );

  const activeLightboxIndex = useMemo(
    () => (lightboxId ? filteredItems.findIndex((i) => i.id === lightboxId) : -1),
    [filteredItems, lightboxId],
  );
  const activePhoto =
    activeLightboxIndex >= 0
      ? filteredItems[activeLightboxIndex]!
      : (items.find((i) => i.id === lightboxId) ?? null);

  const handleNextPhoto = useCallback(() => {
    if (filteredItems.length <= 1 || activeLightboxIndex < 0) return;
    const nextIdx = (activeLightboxIndex + 1) % filteredItems.length;
    setLightboxId(filteredItems[nextIdx]!.id);
  }, [filteredItems, activeLightboxIndex]);

  const handlePrevPhoto = useCallback(() => {
    if (filteredItems.length <= 1 || activeLightboxIndex < 0) return;
    const prevIdx = (activeLightboxIndex - 1 + filteredItems.length) % filteredItems.length;
    setLightboxId(filteredItems[prevIdx]!.id);
  }, [filteredItems, activeLightboxIndex]);

  useEffect(() => {
    if (!lightboxId) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'ArrowRight') handleNextPhoto();
      if (e.key === 'ArrowLeft') handlePrevPhoto();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxId, handleNextPhoto, handlePrevPhoto]);

  return (
    <div className="space-y-10">
      {/* Ringkasan Sorotan Area */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setActiveCategory('lapangan')}
          className="rounded-2xl border border-emerald-200 bg-white p-4 text-left shadow-xs transition-all hover:border-emerald-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Trees className="size-4" />
            </span>
            <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
              {categoryCounts.lapangan} Foto
            </Badge>
          </div>
          <p className="mt-3 text-sm font-extrabold text-slate-900">Lapangan Mini Soccer</p>
          <p className="mt-1 text-xs text-slate-500">
            Rumput sintetis dua warna, gawang, jaring pengaman &amp; papan skor.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveCategory('bench')}
          className="rounded-2xl border border-blue-200 bg-white p-4 text-left shadow-xs transition-all hover:border-blue-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <Armchair className="size-4" />
            </span>
            <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">
              {categoryCounts.bench} Foto
            </Badge>
          </div>
          <p className="mt-3 text-sm font-extrabold text-slate-900">Tempat Pemain Cadangan</p>
          <p className="mt-1 text-xs text-slate-500">
            Dua bench pemain cadangan beratap di tepi garis lapangan.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveCategory('parkir')}
          className="rounded-2xl border border-amber-200 bg-white p-4 text-left shadow-xs transition-all hover:border-amber-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Car className="size-4" />
            </span>
            <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
              {categoryCounts.parkir} Foto
            </Badge>
          </div>
          <p className="mt-3 text-sm font-extrabold text-slate-900">Tempat Parkir Luas</p>
          <p className="mt-1 text-xs text-slate-500">
            Area parkir paving block lega dekat saung istirahat &amp; akses venue.
          </p>
        </button>

        <a
          href="#daftar-fasilitas"
          className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-left shadow-xs transition-all hover:border-blue-200 hover:bg-white hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-200/80 text-slate-700">
              <Clock className="size-4" />
            </span>
            <Badge variant="outline" className="border-slate-300 text-slate-700">
              Segera Hadir
            </Badge>
          </div>
          <p className="mt-3 text-sm font-extrabold text-slate-900">Fasilitas Lainnya Menyusul</p>
          <p className="mt-1 text-xs text-slate-500">
            Foto fasilitas pendukung tambahan akan segera diperbarui pengelola.
          </p>
        </a>
      </div>

      {/* Filter Tab + Grid Galeri */}
      <section className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
              Dokumentasi Lapangan &amp; Fasilitas
            </h2>
            <p className="text-xs text-slate-600 sm:text-sm">
              Klik salah satu foto untuk melihat tampilan penuh resolusi tinggi.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter kategori galeri"
            className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5"
          >
            {availableTabs.map((tab) => {
              const selected = activeCategory === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveCategory(tab)}
                  className={cn(
                    'rounded-xl px-3 py-1.5 text-xs font-bold transition-all',
                    selected
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white hover:text-blue-700',
                  )}
                >
                  {GALLERY_CATEGORY_LABELS[tab]} ({categoryCounts[tab]})
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLightboxId(item.id)}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <div className="relative aspect-video w-full overflow-hidden bg-slate-100">
                {item.isLocalAsset ? (
                  <Image
                    src={item.src}
                    alt={item.title}
                    fill
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.src}
                    alt={item.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent" />
                <span
                  className={cn(
                    'absolute left-3 top-3 inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold shadow-xs backdrop-blur-sm',
                    getCategoryBadgeClass(item.category),
                  )}
                >
                  {item.categoryLabel}
                </span>
                <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-black/55 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur-sm transition-colors group-hover:bg-blue-600">
                  <Maximize2 className="size-3" />
                  Perbesar
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-blue-700 sm:text-base">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    {item.description}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Daftar Fasilitas Tersedia & Foto Menyusul */}
      <section
        id="daftar-fasilitas"
        className="space-y-5 rounded-3xl border border-blue-100 bg-white p-6 shadow-sm sm:p-7"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-700">
              <Camera className="size-3.5" />
              Status Dokumentasi Fasilitas
            </div>
            <h2 className="font-display text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
              Fasilitas {venueName}
            </h2>
            <p className="text-xs text-slate-600 sm:text-sm">
              Saat ini tersedia dokumentasi lapangan, tempat pemain cadangan, dan area parkir. Foto
              fasilitas pendukung lainnya akan segera menyusul.
            </p>
          </div>
          <Badge className="w-fit border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-50">
            <Sparkles className="mr-1.5 size-3.5 text-amber-600" />
            Pembaruan Foto Berkala
          </Badge>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {facilityCards.map((fac) => (
            <div
              key={fac.name}
              className={cn(
                'flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-colors',
                fac.hasPhoto
                  ? 'border-emerald-200 bg-emerald-50/40'
                  : 'border-dashed border-slate-200 bg-slate-50/70',
              )}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">{fac.name}</h3>
                  {fac.hasPhoto ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      <CheckCircle2 className="size-3" />
                      Foto Tersedia
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      <Clock className="size-3" />
                      Menyusul
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-slate-600">{fac.description}</p>
              </div>

              {fac.hasPhoto && fac.targetFilter ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory(fac.targetFilter!);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex w-fit items-center gap-1 text-xs font-bold text-blue-700 hover:text-blue-800 hover:underline"
                >
                  Lihat Foto
                  <ArrowRight className="size-3" />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* Banner Ajakan Booking */}
      <div className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-blue-200 bg-gradient-to-r from-[#040b1f] via-[#0b2369] to-[#1d4ed8] p-6 text-white shadow-lg sm:flex-row sm:items-center sm:p-8">
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-sky-300">
            Siap Bermain di {venueName}?
          </p>
          <h2 className="font-display text-xl font-black sm:text-2xl">
            Cek Jadwal Kosong &amp; Amankan Slot Tim Anda
          </h2>
          <p className="text-xs text-blue-100/90 sm:text-sm">
            Setiap booking sudah termasuk 1 wasit &amp; free minuman 1 karton saat bermain.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/jadwal"
            className={buttonVariants({
              size: 'lg',
              className:
                'rounded-xl bg-emerald-500 font-bold text-slate-950 shadow-sm hover:bg-emerald-400',
            })}
          >
            <Calendar className="mr-2 size-4" />
            Lihat Jadwal Lapangan
          </Link>
          <a
            href={waHref}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({
              variant: 'outline',
              size: 'lg',
              className:
                'rounded-xl border-white/25 bg-white/10 font-semibold text-white hover:bg-white/20 hover:text-white',
            })}
          >
            <MessageCircle className="mr-2 size-4" />
            WhatsApp Admin
          </a>
        </div>
      </div>

      {/* Modal Lightbox Foto */}
      <Dialog open={activePhoto !== null} onOpenChange={(open) => !open && setLightboxId(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          {activePhoto ? (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2 pr-8">
                  <Badge className={getCategoryBadgeClass(activePhoto.category)}>
                    {activePhoto.categoryLabel}
                  </Badge>
                  {activeLightboxIndex >= 0 ? (
                    <span className="font-mono text-xs font-semibold text-slate-500">
                      Foto {activeLightboxIndex + 1} dari {filteredItems.length}
                    </span>
                  ) : null}
                </div>
                <DialogTitle className="text-lg font-extrabold text-slate-900">
                  {activePhoto.title}
                </DialogTitle>
                <DialogDescription>{activePhoto.description}</DialogDescription>
              </DialogHeader>

              <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                {activePhoto.isLocalAsset ? (
                  <Image
                    src={activePhoto.src}
                    alt={activePhoto.title}
                    fill
                    sizes="(max-width: 768px) 100vw, 760px"
                    className="object-contain"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={activePhoto.src}
                    alt={activePhoto.title}
                    className="h-full w-full object-contain"
                  />
                )}
              </div>

              {filteredItems.length > 1 && activeLightboxIndex >= 0 ? (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <Button type="button" variant="outline" size="sm" onClick={handlePrevPhoto}>
                    <ChevronLeft className="mr-1 size-4" />
                    Foto Sebelumnya
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={handleNextPhoto}>
                    Foto Berikutnya
                    <ChevronRight className="ml-1 size-4" />
                  </Button>
                </div>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
