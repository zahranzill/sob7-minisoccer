import Link from 'next/link';
import { Logo } from './logo';

export function PublicFooter() {
  return (
    <footer className="mt-auto border-t border-blue-900/40 bg-gradient-to-b from-[#040b1f] to-[#020617] text-slate-200 print:hidden">
      <div className="h-1 w-full bg-gradient-to-r from-blue-600 via-sky-400 to-emerald-400" />
      <div className="container mx-auto px-4 py-10">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="space-y-2.5">
            <Logo inverted />
            <p className="max-w-md text-xs leading-relaxed text-slate-400 sm:text-sm">
              Arena Mini Soccer dengan rumput sintetis standar pro, jadwal real-time anti bentrok,
              dan pembayaran transfer bank manual yang terkonfirmasi.
            </p>
          </div>
          <nav
            aria-label="Navigasi Footer"
            className="grid grid-cols-2 gap-x-8 gap-y-2.5 text-sm sm:flex sm:flex-wrap sm:items-center sm:gap-5"
          >
            <Link href="/" className="text-slate-300 transition-colors hover:text-white">
              Beranda
            </Link>
            <Link href="/jadwal" className="text-slate-300 transition-colors hover:text-sky-300">
              Jadwal
            </Link>
            <Link
              href="/booking/baru"
              className="text-slate-300 transition-colors hover:text-sky-300"
            >
              Booking
            </Link>
            <Link
              href="/akun/booking"
              className="text-slate-300 transition-colors hover:text-sky-300"
            >
              Booking Saya
            </Link>
            <Link
              href="/kebijakan"
              className="text-slate-300 transition-colors hover:text-emerald-300"
            >
              Kebijakan Privasi
            </Link>
            <Link href="/galeri" className="text-slate-300 transition-colors hover:text-sky-300">
              Galeri
            </Link>
            <Link href="/galeri" className="text-slate-300 transition-colors hover:text-sky-300">
              Galeri
            </Link>
          </nav>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-2 border-t border-white/10 pt-5 text-xs text-slate-400 sm:flex-row sm:items-center">
          <p>&copy; 2026 SOB.7 Mini Soccer. Semua hak dilindungi.</p>
          <p className="font-mono text-[11px] text-sky-300/80">
            MATCHDAY EXPERIENCE • MINI SOCCER ARENA
          </p>
        </div>
      </div>
    </footer>
  );
}
