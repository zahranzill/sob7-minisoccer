export const PUBLIC_NAV_ITEMS = [
  { href: '/', label: 'Beranda', iconKey: 'home' },
  { href: '/jadwal', label: 'Jadwal', iconKey: 'calendar' },
  { href: '/booking/baru', label: 'Booking', iconKey: 'ticket' },
  { href: '/akun/booking', label: 'Booking Saya', iconKey: 'list' },
  { href: '/kebijakan', label: 'Kebijakan', iconKey: 'policy' },
  { href: '/galeri', label: 'Galeri', iconKey: 'gallery' },
] as const;

export type PublicNavIconKey = (typeof PUBLIC_NAV_ITEMS)[number]['iconKey'];
