'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, LogOut, User, UserCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { logoutAction } from '@/modules/auth/actions';
import type { UserRole } from '@/db/types';

interface CustomerAccountMenuProps {
  name: string;
  role: UserRole;
}

export function CustomerAccountMenu({ name, role }: CustomerAccountMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const isStaff = role === 'admin' || role === 'owner';
  const accountHref = isStaff ? '/admin' : '/akun/profil';
  const accountLabel =
    role === 'owner' ? 'Dashboard Owner' : role === 'admin' ? 'Panel Admin' : 'Informasi Akun';
  const roleLabel =
    role === 'owner' ? 'Pemilik (Owner)' : role === 'admin' ? 'Kasir / Admin' : 'Akun Pelanggan';

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          'inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-semibold transition-all sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-xs',
          open
            ? 'border-blue-300 bg-blue-50/70 text-blue-800 ring-2 ring-blue-100 dark:border-blue-500/50 dark:bg-blue-950/60 dark:text-sky-200 dark:ring-blue-500/20'
            : 'border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50/40 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-500/40 dark:hover:bg-slate-800 dark:hover:text-sky-300',
        )}
      >
        <User className="h-3 w-3 shrink-0 text-blue-600 dark:text-sky-400 sm:h-3.5 sm:w-3.5" />
        <span className="max-w-[68px] truncate sm:max-w-[140px]">{name}</span>
        <ChevronDown
          className={cn(
            'h-3 w-3 shrink-0 text-slate-400 transition-transform duration-150 sm:h-3.5 sm:w-3.5',
            open && 'rotate-180 text-blue-600 dark:text-sky-400',
          )}
        />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Menu akun pelanggan"
          className="absolute right-0 top-full z-50 mt-1.5 w-48 max-w-[calc(100vw-1.5rem)] origin-top-right overflow-hidden rounded-xl border border-blue-100 bg-white p-1.5 shadow-xl shadow-slate-900/10 ring-1 ring-slate-900/5 dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/50 dark:ring-white/10 sm:mt-2 sm:w-56 sm:rounded-2xl sm:p-2"
        >
          <div className="mb-1 border-b border-slate-100 px-2 py-1.5 dark:border-slate-800 sm:mb-1.5 sm:px-2.5 sm:py-2">
            <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100 sm:text-sm">
              {name}
            </p>
            <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 sm:text-[11px]">
              {roleLabel}
            </p>
          </div>

          <Link
            href={accountHref}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-sky-300 sm:gap-2.5 sm:rounded-xl sm:px-3 sm:py-2 sm:text-sm"
          >
            <UserCircle2 className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-sky-400 sm:h-4 sm:w-4" />
            <span>{accountLabel}</span>
          </Link>

          <div className="my-1 h-px bg-slate-100 dark:bg-slate-800 sm:my-1.5" />

          <form action={logoutAction}>
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-red-600 sm:gap-2 sm:rounded-xl sm:px-3 sm:py-2 sm:text-sm"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span>Keluar</span>
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
