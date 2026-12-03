import { Suspense } from 'react';
import Link from 'next/link';
import { Logo } from './logo';
import { MobileNavMenu } from './mobile-nav-menu';
import { PublicAuthNav } from './public-auth-nav';
import { PUBLIC_NAV_ITEMS } from './public-nav-items';
import { PublicNavLinks } from './public-nav-links';
import { ThemeToggle } from './theme-toggle';

export function PublicHeader() {
  return (
    <header className="sticky top-0 z-50 w-full border-b border-blue-100/80 bg-white/92 shadow-[0_4px_24px_-10px_rgba(15,23,42,0.1)] backdrop-blur-xl dark:border-slate-800 dark:bg-[#081022]/95 dark:shadow-slate-950/60">
      {/* Sporty athletic top accent line */}
      <div
        aria-hidden="true"
        className="h-1 w-full bg-gradient-to-r from-[#040b1f] via-[#1d4ed8] via-65% to-emerald-400"
      />
      <div className="container mx-auto flex h-16 items-center justify-between gap-2 px-3 sm:gap-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <MobileNavMenu
            label="Publik"
            triggerClassName="lg:hidden"
            sections={[{ items: PUBLIC_NAV_ITEMS.map(({ href, label }) => ({ href, label })) }]}
          />
          <Link
            href="/"
            aria-label="SOB.7 Mini Soccer Beranda"
            className="group inline-flex items-center gap-2.5 transition-transform hover:scale-[1.01]"
          >
            <Logo />
          </Link>
        </div>

        <PublicNavLinks />

        <div className="flex items-center gap-1.5 sm:gap-2.5">
          <ThemeToggle variant="public" />
          <Suspense
            fallback={
              <div className="flex items-center gap-2">
                <Link
                  href="/masuk"
                  className="rounded-full px-3.5 py-1.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Masuk
                </Link>
                <Link
                  href="/daftar"
                  className="rounded-full bg-gradient-to-r from-blue-600 to-blue-700 px-4 py-1.5 text-sm font-bold text-white shadow-sm shadow-blue-600/25 hover:from-blue-700 hover:to-blue-800 transition-all"
                >
                  Daftar
                </Link>
              </div>
            }
          >
            <PublicAuthNav />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
