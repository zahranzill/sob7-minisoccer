export type GalleryCategory = 'lapangan' | 'bench' | 'parkir' | 'lainnya';

export interface VenueGalleryItem {
  id: string;
  src: string;
  title: string;
  description: string;
  category: GalleryCategory;
  categoryLabel: string;
  isLocalAsset: boolean;
}

export const CURATED_GALLERY_ITEMS: VenueGalleryItem[] = [
  {
    id: 'lapangan-panorama-gawang',
    src: '/images/galeri/lapangan-panorama-gawang.jpg',
    title: 'Panorama Lapangan Utama SOB.7',
    description:
      'Hamparan rumput sintetis dua warna untuk pertandingan mini soccer fleksibel (minimal 8v8) dengan pemandangan gunung terbuka dan akses langsung ke bangunan utama venue.',
    category: 'lapangan',
    categoryLabel: 'Lapangan',
    isLocalAsset: true,
  },
  {
    id: 'lapangan-papan-skor',
    src: '/images/galeri/lapangan-papan-skor.jpg',
    title: 'Garis Tengah, Papan Skor & Lampu Sorot',
    description:
      'Area kick-off tengah lapangan dilengkapi papan skor di tiang tengah, jaring pengaman tinggi, dan tiang lampu sorot untuk pertandingan malam.',
    category: 'lapangan',
    categoryLabel: 'Lapangan',
    isLocalAsset: true,
  },
  {
    id: 'lapangan-sudut-bendera',
    src: '/images/galeri/lapangan-sudut-bendera.jpg',
    title: 'Sudut Lapangan & Bendera Corner',
    description:
      'Garis sudut tajam dan rumput sintetis yang empuk serta rata untuk kontrol bola cepat dan aman saat berduel.',
    category: 'lapangan',
    categoryLabel: 'Lapangan',
    isLocalAsset: true,
  },
  {
    id: 'lapangan-garis-jaring',
    src: '/images/galeri/lapangan-garis-jaring.jpg',
    title: 'Garis Tepi & Jaring Pengaman Keliling',
    description:
      'Pagar kawat dan jaring pengaman penuh di sekeliling lapangan menjaga ritme pertandingan tetap mengalir tanpa bola keluar jauh.',
    category: 'lapangan',
    categoryLabel: 'Lapangan',
    isLocalAsset: true,
  },
  {
    id: 'lapangan-gawang-utama',
    src: '/images/galeri/lapangan-gawang-utama.jpg',
    title: 'Gawang Arena & Jaring Standar Mini Soccer',
    description:
      'Rangka gawang putih kokoh dengan jaring rapi yang terpasang kuat untuk sesi latihan maupun laga sparing komunitas.',
    category: 'lapangan',
    categoryLabel: 'Lapangan',
    isLocalAsset: true,
  },
  {
    id: 'lapangan-sisi-bench',
    src: '/images/galeri/lapangan-sisi-bench.jpg',
    title: 'Sisi Lapangan Menghadap Zona Bench',
    description:
      'Tampak sudut lapangan dengan tata letak dua bench pemain cadangan terpisah di sisi kiri sehingga area pertandingan tetap lega.',
    category: 'lapangan',
    categoryLabel: 'Lapangan',
    isLocalAsset: true,
  },
  {
    id: 'fasilitas-bench-cadangan',
    src: '/images/galeri/fasilitas-bench-cadangan.jpg',
    title: 'Tempat Pemain Cadangan Beratap',
    description:
      'Tersedia dua unit bench pemain cadangan beratap pelindung dengan dudukan memanjang tepat di pinggir garis lapangan untuk kedua tim.',
    category: 'bench',
    categoryLabel: 'Tempat Pemain Cadangan',
    isLocalAsset: true,
  },
  {
    id: 'fasilitas-parkir-paving',
    src: '/images/galeri/fasilitas-parkir-paving.jpg',
    title: 'Area Parkir Paving Block Luas',
    description:
      'Pelataran parkir kendaraan berpermukaan paving block yang rapi dan lega untuk motor maupun mobil rombongan tim.',
    category: 'parkir',
    categoryLabel: 'Tempat Parkir',
    isLocalAsset: true,
  },
  {
    id: 'fasilitas-parkir-akses-venue',
    src: '/images/galeri/fasilitas-parkir-akses-venue.jpg',
    title: 'Area Parkir, Saung Istirahat & Pintu Masuk Venue',
    description:
      'Akses langsung dari pelataran parkir menuju saung istirahat beratap rumbia serta bangunan utama berlogo SOB.7 Mini Soccer.',
    category: 'parkir',
    categoryLabel: 'Tempat Parkir',
    isLocalAsset: true,
  },
];

export const GALLERY_CATEGORY_LABELS: Record<'all' | GalleryCategory, string> = {
  all: 'Semua Foto',
  lapangan: 'Lapangan',
  bench: 'Tempat Pemain Cadangan',
  parkir: 'Tempat Parkir',
  lainnya: 'Fasilitas Lainnya',
};

export function buildVenueGalleryItems(extraPhotoUrls: string[] = []): VenueGalleryItem[] {
  const knownSrcs = new Set(CURATED_GALLERY_ITEMS.map((item) => item.src));
  const extras: VenueGalleryItem[] = [];

  for (let i = 0; i < extraPhotoUrls.length; i += 1) {
    const raw = extraPhotoUrls[i]?.trim();
    if (!raw || knownSrcs.has(raw)) continue;
    knownSrcs.add(raw);
    extras.push({
      id: `extra-venue-photo-${i + 1}`,
      src: raw,
      title: `Dokumentasi Venue & Fasilitas #${i + 1}`,
      description: 'Foto tambahan kondisi arena dan fasilitas pendukung SOB.7 Mini Soccer.',
      category: 'lainnya',
      categoryLabel: 'Fasilitas Lainnya',
      isLocalAsset: raw.startsWith('/'),
    });
  }

  return [...CURATED_GALLERY_ITEMS, ...extras];
}
