'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  MessageCircle,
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

function getCategoryBadgeClass(category: GalleryCategory): string {
  switch (category) {
    case 'lapangan':
      return 'border-emerald-400/40 bg-emerald-600/90 text-white';
    case 'malam':
      return 'border-indigo-400/40 bg-indigo-700/90 text-white';
    case 'bench':
      return 'border-blue-400/40 bg-blue-600/90 text-white';
    case 'parkir':
      return 'border-amber-400/40 bg-amber-600/90 text-white';
    case 'mushola':
      return 'border-teal-400/40 bg-teal-600/90 text-white';
    case 'toilet-ganti':
      return 'border-cyan-400/40 bg-cyan-600/90 text-white';
    case 'kantin':
      return 'border-orange-400/40 bg-orange-600/90 text-white';
    default:
      return 'border-slate-400/40 bg-slate-700/90 text-white';
  }
}

export function VenueGalleryView({
  venueName,
  items,
  waHref,
}: {
  venueName: string;
  items: VenueGalleryItem[];
  waHref: string;
}) {
  const [activeCategory, setActiveCategory] = useState<FilterTab>('all');
  const [lightboxId, setLightboxId] = useState<string | null>(null);

  const categoryCounts = useMemo(() => {
    const counts: Record<FilterTab, number> = {
      all: items.length,
      lapangan: 0,
      malam: 0,
      bench: 0,
      parkir: 0,
      mushola: 0,
      'toilet-ganti': 0,
      kantin: 0,
      lainnya: 0,
    };
    for (const item of items) {
      counts[item.category] += 1;
    }
    return counts;
  }, [items]);

  const availableTabs = useMemo(() => {
    const order: FilterTab[] = [
      'all',
      'lapangan',
      'malam',
      'bench',
      'parkir',
      'mushola',
      'toilet-ganti',
      'kantin',
      'lainnya',
    ];
    return order.filter((tab) => tab === 'all' || categoryCounts[tab] > 0);
  }, [categoryCounts]);

  const filteredItems = useMemo(() => {
    if (activeCategory === 'all') return items;
    return items.filter((item) => item.category === activeCategory);
  }, [items, activeCategory]);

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
    <div className="space-y-6 sm:space-y-8">
      {/* Filter Tab + Grid Galeri Ringkas */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-black tracking-tight text-slate-900 sm:text-xl">
              Foto Lapangan &amp; Fasilitas ({filteredItems.length})
            </h2>
            <p className="text-xs text-slate-500">
              Ketuk foto untuk memperbesar agar terlihat lebih jelas.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter kategori galeri"
            className="flex gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-slate-100/80 p-1 sm:flex-wrap"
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
                    'shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-all sm:px-3 sm:text-xs',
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

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4">
          {filteredItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLightboxId(item.id)}
              className="group flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md focus-visible:outline-2 focus-visible:outline-blue-600 sm:rounded-2xl"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                {item.isLocalAsset ? (
                  <Image
                    src={item.src}
                    alt={item.title}
                    fill
                    sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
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
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/50 to-transparent" />
                <span
                  className={cn(
                    'absolute left-2 top-2 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold shadow-xs backdrop-blur-sm',
                    getCategoryBadgeClass(item.category),
                  )}
                >
                  {item.categoryLabel}
                </span>
                <span
                  aria-hidden="true"
                  className="absolute bottom-2 right-2 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-black/55 text-white backdrop-blur-sm transition-colors group-hover:bg-blue-600"
                >
                  <Maximize2 className="size-3" />
                </span>
              </div>

              <div className="p-2.5 sm:p-3">
                <h3 className="line-clamp-2 text-xs font-bold leading-snug text-slate-900 group-hover:text-blue-700 sm:text-sm">
                  {item.title}
                </h3>
              </div>
            </button>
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

      {/* Modal Lightbox Foto Diperbesar */}
      <Dialog open={activePhoto !== null} onOpenChange={(open) => !open && setLightboxId(null)}>
        <DialogContent className="max-h-[94vh] overflow-y-auto p-4 sm:max-w-4xl sm:p-6">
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
                <DialogTitle className="text-base font-extrabold text-slate-900 sm:text-lg">
                  {activePhoto.title}
                </DialogTitle>
                <DialogDescription className="text-xs sm:text-sm">
                  {activePhoto.description}
                </DialogDescription>
              </DialogHeader>

              <div className="relative h-[55vh] min-h-[250px] max-h-[560px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                {activePhoto.isLocalAsset ? (
                  <Image
                    src={activePhoto.src}
                    alt={activePhoto.title}
                    fill
                    sizes="(max-width: 768px) 100vw, 880px"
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
