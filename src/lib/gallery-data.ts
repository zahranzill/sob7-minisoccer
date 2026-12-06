export type GalleryCategory =
  'lapangan' | 'malam' | 'bench' | 'parkir' | 'mushola' | 'toilet-ganti' | 'kantin' | 'lainnya';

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
    id: 'lapangan-malam-corner-clubhouse',
    src: '/images/galeri/lapangan-malam-corner-clubhouse.jpg',
    title: 'Lapangan Malam Hari — Pencahayaan LED & Panorama Senja',
    description:
      'Suasana lapangan saat senja hingga malam hari dengan jajaran lampu sorot LED terang merata serta siluet pegunungan dan bangunan utama SOB.7.',
    category: 'malam',
    categoryLabel: 'Lapangan Malam',
    isLocalAsset: true,
  },
  {
    id: 'lapangan-malam-led-gawang',
    src: '/images/galeri/lapangan-malam-led-gawang.jpg',
    title: 'Pertandingan Malam Hari — Gawang, Bench & Lampu Sorot',
    description:
      'Pencahayaan malam bertenaga tinggi dari tiang lampu sorot sisi lapangan memastikan visibilitas optimal menuju gawang dan area bench cadangan.',
    category: 'malam',
    categoryLabel: 'Lapangan Malam',
    isLocalAsset: true,
  },
  {
    id: 'lapangan-malam-garis-clubhouse',
    src: '/images/galeri/lapangan-malam-garis-clubhouse.jpg',
    title: 'Garis Tepi Lapangan Malam & Bangunan Utama',
    description:
      'Permukaan rumput sintetis dua warna dan marka putih tetap kontras saat bermain malam dengan akses langsung ke gedung clubhouse.',
    category: 'malam',
    categoryLabel: 'Lapangan Malam',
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
  {
    id: 'venue-logo-parkir-malam',
    src: '/images/galeri/venue-logo-parkir-malam.jpg',
    title: 'Area Parkir, Pintu Masuk & Gedung Utama Malam Hari',
    description:
      'Tampilan malam bangunan utama berlogo SOB.7 Mini Soccer dengan area parkir terpantau terang di samping lapangan.',
    category: 'parkir',
    categoryLabel: 'Tempat Parkir',
    isLocalAsset: true,
  },
  {
    id: 'fasilitas-mushola-mihrab',
    src: '/images/galeri/fasilitas-mushola-mihrab.jpg',
    title: 'Mushola SOB.7 — Ruang Shalat Bersih & Sejuk',
    description:
      'Mushola khusus pengunjung dan pemain dengan karpet sajadah hijau bersih, pencahayaan hangat, serta sirkulasi udara nyaman melalui dinding roster.',
    category: 'mushola',
    categoryLabel: 'Mushola',
    isLocalAsset: true,
  },
  {
    id: 'fasilitas-mushola-sajadah',
    src: '/images/galeri/fasilitas-mushola-sajadah.jpg',
    title: 'Mushola SOB.7 — Hamparan Sajadah & Akses Wudhu',
    description:
      'Area shalat lapang dilengkapi rak penyimpanan perlengkapan dan akses langsung menuju area wudhu sebelum atau sesudah bertanding.',
    category: 'mushola',
    categoryLabel: 'Mushola',
    isLocalAsset: true,
  },
  {
    id: 'fasilitas-toilet',
    src: '/images/galeri/fasilitas-toilet.jpg',
    title: 'Toilet & Kamar Mandi Bersih',
    description:
      'Deretan bilik toilet berkeramik bersih dengan pencahayaan alami dan ventilasi baik di area bangunan utama venue.',
    category: 'toilet-ganti',
    categoryLabel: 'Toilet & Kamar Ganti',
    isLocalAsset: true,
  },
  {
    id: 'fasilitas-kamar-ganti',
    src: '/images/galeri/fasilitas-kamar-ganti.jpg',
    title: 'Kamar Ganti & Area Cermin Pemain',
    description:
      'Area kamar ganti dilengkapi cermin dinding penuh, gantungan tas dan jersey, serta sekat roster dengan sirkulasi udara terbuka.',
    category: 'toilet-ganti',
    categoryLabel: 'Toilet & Kamar Ganti',
    isLocalAsset: true,
  },
  {
    id: 'fasilitas-kantin',
    src: '/images/galeri/fasilitas-kantin.jpg',
    title: 'Kantin Arena SOB.7',
    description:
      'Loket kantin berjendela kaca geser menghadap langsung ke lapangan untuk memesan minuman dingin, kopi hangat, dan camilan tim.',
    category: 'kantin',
    categoryLabel: 'Kantin',
    isLocalAsset: true,
  },
];

export const GALLERY_CATEGORY_LABELS: Record<'all' | GalleryCategory, string> = {
  all: 'Semua Foto',
  lapangan: 'Lapangan',
  malam: 'Lapangan Malam',
  bench: 'Tempat Pemain Cadangan',
  parkir: 'Tempat Parkir',
  mushola: 'Mushola',
  'toilet-ganti': 'Toilet & Kamar Ganti',
  kantin: 'Kantin',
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
