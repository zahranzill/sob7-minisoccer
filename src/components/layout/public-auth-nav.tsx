import Link from 'next/link';
import { getCurrentUser } from '@/modules/auth/guards';
import { CustomerAccountMenu } from './customer-account-menu';

export async function PublicAuthNav() {
  const user = await getCurrentUser().catch(() => null);

  if (!user) {
    return (
      <div className="flex items-center gap-1.5 sm:gap-2">
        <Link
          href="/masuk"
          className="rounded-full px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-sky-300 sm:px-3.5 sm:text-sm"
        >
          Masuk
        </Link>
        <Link
          href="/daftar"
          className="rounded-full bg-gradient-to-r from-blue-600 to-blue-700 px-3 py-1.5 text-xs font-bold text-white shadow-sm shadow-blue-600/25 transition-all hover:from-blue-700 hover:to-blue-800 sm:px-4 sm:text-sm"
        >
          Daftar
        </Link>
      </div>
    );
  }

  return <CustomerAccountMenu name={user.name} role={user.role} />;
}
