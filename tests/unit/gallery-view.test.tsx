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
  it('memuat 9 foto awal (6 lapangan, 1 bench pemain cadangan, 2 tempat parkir) dan mencegah duplikat', () => {
    expect(CURATED_GALLERY_ITEMS).toHaveLength(9);
    const items = buildVenueGalleryItems([
      '/images/galeri/lapangan-panorama-gawang.jpg',
      'https://example.com/kantin-sob7.jpg',
    ]);
    expect(items).toHaveLength(10);
    expect(items[9]).toMatchObject({
      category: 'lainnya',
      src: 'https://example.com/kantin-sob7.jpg',
      isLocalAsset: false,
    });
  });

  it('menyaring kategori Lapangan, Tempat Pemain Cadangan, Tempat Parkir, menampilkan status fasilitas menyusul, dan membuka lightbox', () => {
    const items = buildVenueGalleryItems();
    render(
      <VenueGalleryView
        venueName="SOB.7 Mini Soccer"
        items={items}
        venueFacilities={['Rumput Sintetis', 'Parkir Luas', 'Mushola', 'Kantin']}
        waHref="https://wa.me/6285284661686"
      />,
    );

    expect(screen.getByText('Panorama Lapangan Utama SOB.7')).toBeInTheDocument();
    expect(screen.getByText('Lapangan Rumput Sintetis Mini Soccer')).toBeInTheDocument();
    expect(screen.queryByText(/7v7/i)).not.toBeInTheDocument();
    expect(screen.getByText('Tempat Pemain Cadangan Beratap')).toBeInTheDocument();
    expect(screen.getByText('Area Parkir Paving Block Luas')).toBeInTheDocument();
    expect(screen.getByText('Mushola')).toBeInTheDocument();
    expect(screen.getAllByText('Menyusul').length).toBeGreaterThanOrEqual(2);

    // Filter kategori Tempat Pemain Cadangan
    fireEvent.click(screen.getByRole('tab', { name: /Tempat Pemain Cadangan \(1\)/i }));
    expect(screen.getByText('Tempat Pemain Cadangan Beratap')).toBeInTheDocument();
    expect(screen.queryByText('Area Parkir Paving Block Luas')).not.toBeInTheDocument();

    // Filter kategori Tempat Parkir
    fireEvent.click(screen.getByRole('tab', { name: /Tempat Parkir \(2\)/i }));
    expect(screen.getByText('Area Parkir Paving Block Luas')).toBeInTheDocument();
    expect(
      screen.getByText('Area Parkir, Saung Istirahat & Pintu Masuk Venue'),
    ).toBeInTheDocument();

    // Buka lightbox dan navigasi foto berikutnya
    fireEvent.click(screen.getByText('Area Parkir Paving Block Luas'));
    expect(screen.getByText('Foto 1 dari 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Foto Berikutnya/i }));
    expect(screen.getByText('Foto 2 dari 2')).toBeInTheDocument();
  });
});
