'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

export interface MobileNavSection {
  title?: string;
  items: Array<{ href: string; label: string; badgeCount?: number }>;
}

function MobileNavMenuFallback({
  label,
  triggerClassName,
}: {
  label: string;
  triggerClassName: string;
}) {
  return (
    <div className={triggerClassName}>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label={`Buka menu ${label}`}
        aria-expanded={false}
        className="rounded-xl border-blue-200/80"
      >
        <Menu className="size-4" />
      </Button>
    </div>
  );
}

function MobileNavMenuInner({
  label,
  sections,
  triggerClassName,
}: {
  label: string;
  sections: MobileNavSection[];
  triggerClassName: string;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname() ?? '/';
  const menuId = `mobile-nav-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

  return (
    <div className={triggerClassName}>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label={open ? `Tutup menu ${label}` : `Buka menu ${label}`}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((prev) => !prev)}
        className="rounded-xl border-blue-200/80"
      >
        {open ? <X className="size-4" /> : <Menu className="size-4" />}
      </Button>

      <AnimatePresence>
        {open ? (
          <motion.div
            id={menuId}
            role="dialog"
            aria-label={`Menu navigasi ${label}`}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="fixed inset-x-0 top-[68px] z-50 max-h-[calc(100vh-4.5rem)] overflow-y-auto border-b border-blue-100 bg-white/95 p-4 shadow-xl backdrop-blur-xl dark:border-slate-800 dark:bg-[#0b1326]/95"
          >
            <nav aria-label={`Navigasi Mobile ${label}`} className="space-y-4">
              {sections.map((section, idx) => (
                <div key={section.title ?? idx} className="space-y-1.5">
                  {section.title ? (
                    <p className="px-3 text-xs font-bold uppercase tracking-wider text-slate-400">
                      {section.title}
                    </p>
                  ) : null}
                  {section.items.map((item) => {
                    const active =
                      item.href === '/' || item.href === '/admin'
                        ? pathname === item.href
                        : pathname === item.href || pathname.startsWith(`${item.href}/`);
                    const badgeCount = item.badgeCount ?? 0;

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setOpen(false)}
                        className={cn(
                          'flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-blue-600',
                          active
                            ? 'bg-gradient-to-r from-blue-600 to-blue-700 text-white shadow-sm'
                            : 'text-slate-700 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-sky-300',
                        )}
                      >
                        <span>{item.label}</span>
                        <span className="flex items-center gap-2">
                          {badgeCount > 0 ? (
                            <span
                              className={cn(
                                'inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold',
                                active ? 'bg-white text-blue-700' : 'bg-rose-600 text-white',
                              )}
                            >
                              {badgeCount > 99 ? '99+' : badgeCount}
                            </span>
                          ) : null}
                          {active && <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function MobileNavMenu({
  label,
  sections,
  triggerClassName = 'md:hidden',
}: {
  label: string;
  sections: MobileNavSection[];
  triggerClassName?: string;
}) {
  return (
    <Suspense
      fallback={<MobileNavMenuFallback label={label} triggerClassName={triggerClassName} />}
    >
      <MobileNavMenuInner label={label} sections={sections} triggerClassName={triggerClassName} />
    </Suspense>
  );
}
