'use client';

import { Suspense, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  BarChart3,
  Building2,
  CalendarDays,
  ClipboardList,
  Crown,
  Droplets,
  LayoutDashboard,
  Package,
  Percent,
  PlusCircle,
  Shield,
  ShieldCheck,
  Tag,
  UserCheck,
  UserCog,
  Users,
  Wrench,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { AdminNotificationsOverview } from '@/modules/admin/booking-service';
import { Logo } from './logo';

export type StaffPanelRole = 'admin' | 'owner';

const adminOperationalNav = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  {
    href: '/admin/checkin',
    label: 'Loket Check-in',
    icon: UserCheck,
    notifType: 'attention' as const,
  },
  { href: '/admin/jadwal', label: 'Kalender Jadwal', icon: CalendarDays },
  {
    href: '/admin/booking',
    label: 'Daftar Booking',
    icon: ClipboardList,
    notifType: 'pending' as const,
  },
  { href: '/admin/booking/baru', label: 'Booking di Tempat', icon: PlusCircle },
  { href: '/admin/pelanggan', label: 'Pelanggan', icon: Users },
  { href: '/admin/laporan', label: 'Laporan', icon: BarChart3 },
];

const adminInventoryNav = [
  { href: '/admin/kantin', label: 'Pengelolaan Kantin', icon: Package },
  { href: '/admin/stok-air', label: 'Stok Air per Dus', icon: Droplets },
  { href: '/admin/pemeliharaan', label: 'Pemeliharaan Lapangan', icon: Wrench },
  { href: '/admin/wasit', label: 'Jam Kerja Wasit', icon: Shield },
];

const ownerBusinessNav = [
  { href: '/admin', label: 'Dashboard Bisnis', icon: LayoutDashboard },
  { href: '/admin/laporan', label: 'Laporan & Analisis', icon: BarChart3 },
  { href: '/admin/kantin', label: 'Pengelolaan Kantin', icon: Package },
  { href: '/admin/pemeliharaan', label: 'Pemeliharaan Lapangan', icon: Wrench },
  { href: '/admin/wasit', label: 'Jam Kerja Wasit', icon: Shield },
];

const ownerControlNav = [
  { href: '/admin/pengaturan/harga', label: 'Harga & Jam Buka', icon: Tag },
  { href: '/admin/pengaturan/dp', label: 'Aturan DP & Main', icon: Percent },
  { href: '/admin/pengaturan/venue', label: 'Profil Venue', icon: Building2 },
  { href: '/admin/akun', label: 'Akun & Password Staf', icon: UserCog },
];

function isAdminLinkActive(pathname: string, href: string): boolean {
  if (href === '/admin') return pathname === '/admin';
  if (href === '/admin/booking') {
    return (
      pathname === '/admin/booking' ||
      (pathname.startsWith('/admin/booking/') && pathname !== '/admin/booking/baru')
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

const emptySubscribe = () => () => {};

function AdminSidebarNavList({
  activePathname,
  userRole,
}: {
  activePathname: string | null;
  userRole: StaffPanelRole;
}) {
  const isOwner = userRole === 'owner';
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const { data: notifData } = useQuery<AdminNotificationsOverview>({
    queryKey: ['admin-notifications-bell'],
    queryFn: async () => {
      const res = await fetch('/api/admin/notifications', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Gagal memuat notifikasi');
      }
      return (await res.json()) as AdminNotificationsOverview;
    },
    enabled: !isOwner,
    staleTime: 8_000,
    refetchInterval: 12_000,
    refetchIntervalInBackground: false,
  });

  const attentionCount = isClient && !isOwner ? (notifData?.counts.totalAttention ?? 0) : 0;
  const pendingCount = isClient && !isOwner ? (notifData?.counts.pendingPayment ?? 0) : 0;

  const renderGroup = (
    items: Array<{
      href: string;
      label: string;
      icon: typeof LayoutDashboard;
      notifType?: 'attention' | 'pending';
    }>,
  ) =>
    items.map((item) => {
      const active = activePathname !== null && isAdminLinkActive(activePathname, item.href);
      const Icon = item.icon;
      const bubbleCount =
        item.notifType === 'attention'
          ? attentionCount
          : item.notifType === 'pending'
            ? pendingCount
            : 0;

      return (
        <Link
          key={item.href}
          href={item.href}
          className={cn(
            'relative flex items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors',
            active
              ? 'text-white'
              : isOwner
                ? 'text-slate-600 hover:bg-amber-50/70 hover:text-amber-900 dark:text-slate-300 dark:hover:bg-amber-950/35 dark:hover:text-amber-200'
                : 'text-slate-600 hover:bg-blue-50/80 hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-sky-300',
          )}
        >
          {active && (
            <motion.span
              layoutId="admin-sidebar-active-pill"
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className={cn(
                'absolute inset-0 rounded-xl shadow-sm',
                isOwner
                  ? 'bg-gradient-to-r from-[#0b1f52] via-[#173c8a] to-blue-700 shadow-blue-900/25'
                  : 'bg-gradient-to-r from-blue-600 to-blue-700 shadow-blue-600/25',
              )}
            />
          )}
          <span className="relative z-10 flex items-center gap-2.5 min-w-0">
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{item.label}</span>
          </span>

          {bubbleCount > 0 ? (
            <motion.span
              initial={false}
              animate={{ scale: 1, opacity: 1 }}
              aria-label={`${bubbleCount} notifikasi pada ${item.label}`}
              className={cn(
                'relative z-10 inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-extrabold shadow-xs',
                active
                  ? 'bg-white text-blue-700'
                  : item.notifType === 'attention'
                    ? 'bg-rose-600 text-white'
                    : 'bg-amber-500 text-white',
              )}
            >
              {bubbleCount > 99 ? '99+' : bubbleCount}
            </motion.span>
          ) : null}
        </Link>
      );
    });

  return (
    <nav
      aria-label={isOwner ? 'Navigasi Panel Owner' : 'Navigasi Panel Admin'}
      className="flex-1 space-y-6 p-3.5"
    >
      {isOwner ? (
        <>
          <div className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Pengawasan Bisnis
            </p>
            {renderGroup(ownerBusinessNav)}
          </div>

          <div className="space-y-1 border-t border-amber-100 pt-4 dark:border-amber-500/20">
            <p className="flex items-center gap-1.5 px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              <Crown className="h-3 w-3" />
              Khusus Pemilik (Owner)
            </p>
            {renderGroup(ownerControlNav)}
          </div>
        </>
      ) : (
        <>
          <div className="space-y-1">
            <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Operasional Kasir
            </p>
            {renderGroup(adminOperationalNav)}
          </div>

          <div className="space-y-1 border-t border-slate-100 pt-4 dark:border-slate-800">
            <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Kantin &amp; Stok Venue
            </p>
            {renderGroup(adminInventoryNav)}
          </div>
        </>
      )}
    </nav>
  );
}

function AdminSidebarNavInner({ userRole }: { userRole: StaffPanelRole }) {
  const pathname = usePathname() ?? '/admin';
  return <AdminSidebarNavList activePathname={pathname} userRole={userRole} />;
}

export function AdminSidebar({ userRole = 'admin' }: { userRole?: StaffPanelRole }) {
  const isOwner = userRole === 'owner';

  return (
    <aside
      className={cn(
        'fixed left-0 top-0 z-40 hidden md:flex h-screen w-64 flex-col border-r bg-white overflow-y-auto dark:bg-[#091122]',
        isOwner
          ? 'border-amber-200/80 dark:border-amber-500/25'
          : 'border-blue-100 dark:border-slate-800',
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          'h-1.5 w-full shrink-0 bg-gradient-to-r',
          isOwner
            ? 'from-[#040b1f] via-amber-500 to-blue-600'
            : 'from-[#040b1f] via-blue-600 to-emerald-500',
        )}
      />
      <div
        className={cn(
          'flex h-16 shrink-0 items-center justify-between border-b px-4',
          isOwner
            ? 'border-amber-100 bg-amber-50/30 dark:border-amber-500/20 dark:bg-amber-950/15'
            : 'border-blue-100 bg-white dark:border-slate-800 dark:bg-[#091122]',
        )}
      >
        <Link href="/admin" className="transition-transform hover:scale-[1.01]">
          <Logo />
        </Link>
        {isOwner ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-300">
            <Crown className="h-3 w-3 text-amber-600 dark:text-amber-400" />
            Owner
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/50 dark:text-sky-300">
            <ShieldCheck className="h-3 w-3 text-blue-600 dark:text-sky-400" />
            Admin
          </span>
        )}
      </div>

      <Suspense fallback={<AdminSidebarNavList activePathname={null} userRole={userRole} />}>
        <AdminSidebarNavInner userRole={userRole} />
      </Suspense>
    </aside>
  );
}
