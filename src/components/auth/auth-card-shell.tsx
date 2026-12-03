import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '@/components/layout/logo';

/**
 * Pembungkus kartu halaman autentikasi (/masuk & /daftar) lengkap dengan
 * tombol navigasi kembali ke beranda dan header brand SOB.7.
 */
export function AuthCardShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-white/30 bg-white/95 p-5 shadow-2xl backdrop-blur sm:p-8">
      <div className="mb-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
        >
          <ArrowLeft className="size-3.5" />
          Kembali ke Beranda
        </Link>
      </div>

      <div className="mb-6 flex flex-col items-center text-center">
        <Link
          href="/"
          aria-label="Kembali ke beranda SOB.7 Mini Soccer"
          className="mb-3 transition-transform hover:scale-[1.02]"
        >
          <Logo />
        </Link>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
      </div>

      {children}
    </div>
  );
}
