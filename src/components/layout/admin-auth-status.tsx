import { Crown, LogOut, Shield, User } from 'lucide-react';
import { getCurrentUser } from '@/modules/auth/guards';
import { logoutAction } from '@/modules/auth/actions';

export async function AdminAuthStatus() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) {
    return null;
  }

  const isOwner = user.role === 'owner';

  return (
    <div className="flex items-center gap-2">
      <div className="hidden lg:flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 dark:border-slate-700 dark:bg-slate-800/80">
        <User className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
          {user.name}
        </span>
      </div>
      {isOwner ? (
        <span className="hidden items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 ring-1 ring-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-500/40 sm:inline-flex">
          <Crown className="h-3 w-3 text-amber-600 dark:text-amber-400" />
          Pemilik (Owner)
        </span>
      ) : (
        <span className="hidden items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 ring-1 ring-blue-200/70 dark:bg-blue-950/50 dark:text-sky-300 dark:ring-blue-500/40 sm:inline-flex">
          <Shield className="h-3 w-3" />
          Kasir / Admin
        </span>
      )}
      <form action={logoutAction}>
        <button
          type="submit"
          aria-label="Keluar"
          className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-rose-500/40 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Keluar</span>
        </button>
      </form>
    </div>
  );
}
