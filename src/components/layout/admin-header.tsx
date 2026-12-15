import { Suspense } from 'react';
import { Crown, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AdminNotificationsBell } from '@/components/admin/admin-notifications-bell';
import { AdminAuthStatus } from './admin-auth-status';
import type { StaffPanelRole } from './admin-sidebar';
import { MobileNavMenu, type MobileNavSection } from './mobile-nav-menu';
import { ThemeToggle } from './theme-toggle';

function buildMobileSections(userRole: StaffPanelRole): MobileNavSection[] {
  if (userRole === 'owner') {
    return [
      {
        title: 'Pengawasan Bisnis',
        items: [
          { href: '/admin', label: 'Dashboard Bisnis' },
          { href: '/admin/laporan', label: 'Laporan & Analisis' },
          { href: '/admin/kantin', label: 'Pengelolaan Kantin' },
          { href: '/admin/pemeliharaan', label: 'Pemeliharaan Lapangan' },
          { href: '/admin/wasit', label: 'Jam Kerja Wasit' },
        ],
      },
      {
        title: 'Khusus Pemilik (Owner)',
        items: [
          { href: '/admin/pengaturan/harga', label: 'Harga & Jam Buka' },
          { href: '/admin/pengaturan/dp', label: 'Aturan DP & Main' },
          { href: '/admin/pengaturan/venue', label: 'Profil Venue' },
          { href: '/admin/akun', label: 'Akun & Password Staf' },
        ],
      },
    ];
  }

  return [
    {
      title: 'Operasional Kasir',
      items: [
        { href: '/admin', label: 'Dashboard' },
        { href: '/admin/checkin', label: 'Loket Check-in' },
        { href: '/admin/jadwal', label: 'Kalender Jadwal' },
        { href: '/admin/booking', label: 'Daftar Booking' },
        { href: '/admin/booking/baru', label: 'Booking di Tempat' },
        { href: '/admin/pelanggan', label: 'Pelanggan' },
        { href: '/admin/laporan', label: 'Laporan' },
      ],
    },
    {
      title: 'Kantin & Stok Venue',
      items: [
        { href: '/admin/kantin', label: 'Pengelolaan Kantin' },
        { href: '/admin/stok-air', label: 'Stok Air per Dus' },
        { href: '/admin/pemeliharaan', label: 'Pemeliharaan Lapangan' },
        { href: '/admin/wasit', label: 'Jam Kerja Wasit' },
      ],
    },
  ];
}

export function AdminHeader({ userRole = 'admin' }: { userRole?: StaffPanelRole }) {
  const isOwner = userRole === 'owner';

  return (
    <header
      className={cn(
        'sticky top-0 z-30 border-b bg-white/95 backdrop-blur-xl shadow-xs dark:bg-[#081022]/95',
        isOwner
          ? 'border-amber-200/80 dark:border-amber-500/25'
          : 'border-blue-100 dark:border-slate-800',
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          'h-1.5 w-full bg-gradient-to-r',
          isOwner
            ? 'from-[#040b1f] via-amber-500 to-blue-600'
            : 'from-[#040b1f] via-blue-600 to-emerald-500',
        )}
      />
      <div className="flex h-16 items-center justify-between gap-2 px-3 sm:gap-3 md:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <MobileNavMenu
            label={isOwner ? 'Owner' : 'Admin'}
            sections={buildMobileSections(userRole)}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-xs font-extrabold tracking-tight text-slate-900 dark:text-slate-100 sm:text-sm md:text-base">
                {isOwner ? 'Panel Owner SOB.7' : 'Panel Admin Kasir SOB.7'}
              </h2>
              <span
                className={cn(
                  'hidden sm:inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                  isOwner
                    ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-300'
                    : 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/50 dark:text-sky-300',
                )}
              >
                {isOwner ? <Crown className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
                {isOwner ? 'Pemilik' : 'Kasir'}
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-500 dark:text-slate-400 sm:block">
              {isOwner
                ? 'Pengawasan perkembangan bisnis, laporan omzet booking & kantin, dan kontrol usaha'
                : 'Loket check-in, pencatatan booking di tempat, pelunasan, dan laporan harian'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 md:gap-2.5">
          <ThemeToggle variant={isOwner ? 'owner' : 'admin'} />

          {!isOwner ? <AdminNotificationsBell /> : null}

          <Suspense
            fallback={<span className="text-xs text-slate-400">Memuat profil staf...</span>}
          >
            <AdminAuthStatus />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
