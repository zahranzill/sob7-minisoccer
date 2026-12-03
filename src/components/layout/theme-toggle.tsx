'use client';

import { useSyncExternalStore } from 'react';
import { useTheme } from 'next-themes';
import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';

const emptySubscribe = () => () => {};

export function ThemeToggle({
  variant = 'public',
  className,
}: {
  variant?: 'public' | 'admin' | 'owner';
  className?: string;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const isDark = isClient && resolvedTheme === 'dark';

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
      aria-pressed={isDark}
      title={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
      data-testid="navbar-theme-toggle"
      className={cn(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-all sm:h-9 sm:w-9',
        isDark
          ? variant === 'owner'
            ? 'border-amber-500/40 bg-amber-950/40 text-amber-300 hover:border-amber-400/70 hover:bg-amber-900/50'
            : 'border-slate-700 bg-slate-800/90 text-amber-300 hover:border-sky-500/60 hover:bg-slate-800'
          : variant === 'owner'
            ? 'border-amber-200 bg-amber-50/70 text-amber-800 hover:border-amber-300 hover:bg-amber-100/70'
            : 'border-slate-200 bg-slate-50/90 text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700',
        className,
      )}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
