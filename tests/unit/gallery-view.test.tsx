import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PUBLIC_NAV_ITEMS } from '@/components/layout/public-nav-items';
import { PublicNavLinks } from '@/components/layout/public-nav-links';
import { PublicFooter } from '@/components/layout/public-footer';
import { VenueGalleryView } from '@/components/gallery/venue-gallery-view';
import { buildVenueGalleryItems, CURATED_GALLERY_ITEMS } from '@/lib/gallery-data';

vi.mock('next/navigation', () => ({
  usePathname: () => '/galeri',
}));

afterEach(() => {
  cleanup();
});

describe('Public navbar & footer Galeri navigation', () => {
  it('menempatkan menu Galeri tepat di sebelah Kebijakan pada PUBLIC_NAV_ITEMS, navbar, dan footer', () => {
    const policyIndex = PUBLIC_NAV_ITEMS.findIndex((item) => item.href === '/kebijakan');
    const galleryIndex = PUBLIC_NAV_ITEMS.findIndex((item) => item.href === '/galeri');

    expect(policyIndex).toBeGreaterThanOrEqual(0);
    expect(galleryIndex).toBe(policyIndex + 1);

    render(
      <div>
        <PublicNavLinks />
        <PublicFooter />
      </div>,
    );

    const galleryLinks = screen.getAllByRole('link', { name: 'Galeri' });
    expect(galleryLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of galleryLinks) {
      expect(link).toHaveAttribute('href', '/galeri');
    }
    expect(screen.getByText(/MINI SOCCER ARENA/i)).toBeInTheDocument();
    expect(screen.queryByText(/7v7/i)).not.toBeInTheDocument();
  });
});

describe('VenueGalleryView & gallery data', () => {
  it('memuat 18 foto arena & fasilitas lengkap dan mencegah duplikat', () => {
    expect(CURATED_GALLERY_ITEMS).toHaveLength(18);
    const items = buildVenueGalleryItems([
      '/images/galeri/lapangan-panorama-gawang.jpg',
      'https://example.com/area-tambahan-sob7.jpg',
    ]);
    expect(items).toHaveLength(19);
    expect(items[18]).toMatchObject({
      category: 'lainnya',
      src: 'https://example.com/area-tambahan-sob7.jpg',
      isLocalAsset: false,
    });
  });

  it('menyaring kategori Lapangan, Lapangan Malam, Mushola, Toilet & Kamar Ganti, Kantin, dan membuka lightbox tanpa bagian status fasilitas statis', () => {
    const items = buildVenueGalleryItems();
    render(
      <VenueGalleryView
        venueName="SOB.7 Mini Soccer"
        items={items}
        waHref="https://wa.me/6285284661686"
      />,
    );

    expect(screen.getByText('Panorama Lapangan Utama SOB.7')).toBeInTheDocument();
    expect(screen.queryByText(/7v7/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Status Dokumentasi Fasilitas')).not.toBeInTheDocument();
    expect(screen.queryByText('Menyusul')).not.toBeInTheDocument();
    expect(screen.queryByText('Lapangan Siang Hari')).not.toBeInTheDocument();
    expect(screen.queryByText('Lapangan Malam (LED)')).not.toBeInTheDocument();
    expect(screen.queryByText('Tempat Parkir Luas')).not.toBeInTheDocument();
    expect(screen.queryByText('Semua Foto Arena & Fasilitas')).not.toBeInTheDocument();
    expect(screen.getByText('Tempat Pemain Cadangan Beratap')).toBeInTheDocument();
    expect(screen.getByText('Area Parkir Paving Block Luas')).toBeInTheDocument();

    // Filter kategori Lapangan Malam
    fireEvent.click(screen.getByRole('tab', { name: /Lapangan Malam \(3\)/i }));
    expect(
      screen.getByText('Lapangan Malam Hari — Pencahayaan LED & Panorama Senja'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Panorama Lapangan Utama SOB.7')).not.toBeInTheDocument();

    // Filter kategori Mushola
    fireEvent.click(screen.getByRole('tab', { name: /^Mushola \(2\)/i }));
    expect(screen.getByText('Mushola SOB.7 — Ruang Shalat Bersih & Sejuk')).toBeInTheDocument();
    expect(screen.getByText('Mushola SOB.7 — Hamparan Sajadah & Akses Wudhu')).toBeInTheDocument();

    // Filter kategori Toilet & Kamar Ganti
    fireEvent.click(screen.getByRole('tab', { name: /Toilet & Kamar Ganti \(2\)/i }));
    expect(screen.getByText('Kamar Ganti & Area Cermin Pemain')).toBeInTheDocument();

    // Filter kategori Kantin
    fireEvent.click(screen.getByRole('tab', { name: /^Kantin \(1\)/i }));
    expect(screen.getByText('Kantin Arena SOB.7')).toBeInTheDocument();

    // Filter kategori Tempat Parkir dan buka lightbox
    fireEvent.click(screen.getByRole('tab', { name: /Tempat Parkir \(3\)/i }));
    expect(screen.getByText('Area Parkir Paving Block Luas')).toBeInTheDocument();
    expect(
      screen.getByText('Area Parkir, Pintu Masuk & Gedung Utama Malam Hari'),
    ).toBeInTheDocument();

    // Buka lightbox dan navigasi foto berikutnya
    fireEvent.click(screen.getByText('Area Parkir Paving Block Luas'));
    expect(screen.getByText('Foto 1 dari 3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Foto Berikutnya/i }));
    expect(screen.getByText('Foto 2 dari 3')).toBeInTheDocument();
  });
});
