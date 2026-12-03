'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { CalendarDays, ClipboardList, FileCheck2, Home, Images, Ticket } from 'lucide-react';
import { cn } from 'cn';
import { PUBLIC_NAV_ITEMS, type PublicNavIconKey } from './public-nav-items';

const NAV_ICONS: Record<PublicNavIconKey, typeof Home> = {
  home: Home,
  calendar: CalendarDays,
  ticket: Ticket,
  list: ClipboardList,
  policy: FileCheck2,
  gallery: Images,
};

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  if (href === '/booking/baru') {
    return pathname.startsWith('/booking');
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function PublicNavLinksList({ activePathname }: { activePathname: string | null }) {
  return (
    <nav
      aria-label="Navigasi Publik"
      className="hidden lg:flex items-center gap-1 rounded-full border border-blue-100/90 bg-slate-100/80 p-1 shadow-inner dark:border-slate-800 dark:bg-slate-900/90"
    >
      {PUBLIC_NAV_ITEMS.map((item) => {
        const active = activePathname !== null && isNavItemActive(activePathname, item.href);
        const Icon = NAV_ICONS[item.iconKey];
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              'relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 xl:px-3.5 xl:text-sm',
              active
                ? 'text-white'
                : 'text-slate-600 hover:text-blue-700 dark:text-slate-300 dark:hover:text-sky-300',
            )}
          >
            {active && (
              <motion.span
                layoutId="sporty-public-nav-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-full bg-gradient-to-r from-blue-600 to-blue-700 shadow-sm shadow-blue-600/30"
              />
            )}
            <Icon className="relative z-10 h-3.5 w-3.5" />
            <span className="relative z-10">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function PublicNavLinksInner() {
  const pathname = usePathname() ?? '/';
  return <PublicNavLinksList activePathname={pathname} />;
}

export function PublicNavLinks() {
  return (
    <Suspense fallback={<PublicNavLinksList activePathname={null} />}>
      <PublicNavLinksInner />
    </Suspense>
  );
}
