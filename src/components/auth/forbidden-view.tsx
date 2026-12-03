import Link from 'next/link';
import { Button } from '@/components/ui/button';

export function ForbiddenView({
  title = 'Akses Ditolak (403)',
  description = 'Anda tidak memiliki izin untuk mengakses halaman ini.',
  backHref = '/',
  backLabel = 'Kembali ke Beranda',
}: {
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-red-200 bg-white p-8 text-center shadow-sm">
      <p className="text-sm font-semibold uppercase tracking-wider text-red-600">403 Forbidden</p>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">{description}</p>
      <div className="mt-6 flex justify-center">
        <Link href={backHref}>
          <Button variant="outline">{backLabel}</Button>
        </Link>
      </div>
    </div>
  );
}
