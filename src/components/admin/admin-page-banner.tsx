'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowLeft } from 'lucide-react';
import { cn } from 'cn';

export function AdminPageBanner({
  title,
  description,
  eyebrow,
  backHref,
  backLabel,
  actions,
  className,
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  backHref?: string;
  backLabel?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      style={{ backgroundColor: '#061233' }}
      className={cn(
        'relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#061233] via-[#0e2a7a] to-[#1d4ed8] p-5 text-white shadow-lg shadow-blue-950/10 sm:p-6 print:hidden',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-sky-400/20 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 left-1/3 h-40 w-40 rounded-full bg-emerald-400/15 blur-2xl"
      />

      <div className="relative z-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="space-y-1.5">
          {backHref && backLabel ? (
            <Link
              href={backHref}
              className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-200 hover:text-white hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </Link>
          ) : null}

          {eyebrow ? (
            <p className="text-[11px] font-bold uppercase tracking-wider text-sky-200">{eyebrow}</p>
          ) : null}

          <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{title}</h1>

          {description ? (
            <p className="max-w-2xl text-xs leading-relaxed text-blue-100/90 sm:text-sm">
              {description}
            </p>
          ) : null}
        </div>

        {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
      </div>
    </motion.div>
  );
}
