'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { CalendarCheck2, Check, ClipboardCheck, CreditCard, TicketCheck } from 'lucide-react';
import { cn } from 'cn';

export type BookingFlowStep = 1 | 2 | 3 | 4;

const FLOW_STEPS: Array<{
  step: BookingFlowStep;
  label: string;
  subtitle: string;
  icon: typeof CalendarCheck2;
}> = [
  {
    step: 1,
    label: 'Pilih Jadwal',
    subtitle: 'Tanggal & jam main',
    icon: CalendarCheck2,
  },
  {
    step: 2,
    label: 'Konfirmasi & DP',
    subtitle: 'Nominal bayar & aturan',
    icon: ClipboardCheck,
  },
  {
    step: 3,
    label: 'Pembayaran',
    subtitle: 'Selesaikan tagihan',
    icon: CreditCard,
  },
  {
    step: 4,
    label: 'Tiket Booking',
    subtitle: 'Siap masuk lapangan',
    icon: TicketCheck,
  },
];

export function BookingFlowStepper({
  currentStep,
  scheduleHref = '/jadwal',
  paymentHref,
}: {
  currentStep: BookingFlowStep;
  scheduleHref?: string;
  paymentHref?: string;
}) {
  const progressPercent = ((currentStep - 1) / (FLOW_STEPS.length - 1)) * 100;

  return (
    <motion.nav
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      aria-label="Tahapan pemesanan lapangan"
      className="overflow-hidden rounded-2xl border border-blue-100 bg-white/95 shadow-md shadow-blue-950/[0.04] backdrop-blur print:hidden"
    >
      <div className="h-1 w-full bg-gradient-to-r from-[#040b1f] via-blue-600 to-emerald-400" />
      <div className="p-3 sm:p-4">
        <div className="mb-2.5 flex items-center justify-between text-[11px] sm:mb-3 sm:text-xs">
          <span className="font-display font-black uppercase tracking-wider text-blue-700">
            Alur Booking SOB.7
          </span>
          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-700">
            Langkah {currentStep} dari {FLOW_STEPS.length}
          </span>
        </div>

        <div className="relative">
          <div
            aria-hidden="true"
            className="absolute left-4 right-4 top-4 hidden h-1 overflow-hidden rounded-full bg-slate-100 sm:block"
          >
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${progressPercent}%` }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-blue-600 to-sky-500"
            />
          </div>

          <ol className="relative grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
            {FLOW_STEPS.map((item) => {
              const Icon = item.icon;
              const isCompleted = item.step < currentStep;
              const isActive = item.step === currentStep;
              const linkHref =
                item.step === 1 && isCompleted
                  ? scheduleHref
                  : item.step === 3 && isCompleted && paymentHref
                    ? paymentHref
                    : null;

              const inner = (
                <div
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-all sm:flex-col sm:items-start sm:gap-1.5 sm:bg-white',
                    isCompleted &&
                      'border-emerald-200 bg-emerald-50/70 text-emerald-900 sm:hover:border-emerald-300',
                    isActive &&
                      'border-blue-500 bg-blue-50/80 text-blue-950 shadow-sm shadow-blue-900/10 ring-1 ring-blue-500/20',
                    !isCompleted && !isActive && 'border-slate-200 bg-slate-50/60 text-slate-400',
                  )}
                >
                  <div
                    className={cn(
                      'flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors',
                      isCompleted && 'bg-emerald-500 text-white',
                      isActive &&
                        'bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-sm shadow-blue-600/30',
                      !isCompleted && !isActive && 'bg-slate-200/80 text-slate-500',
                    )}
                  >
                    {isCompleted ? <Check className="size-4" /> : <Icon className="size-4" />}
                  </div>
                  <div className="min-w-0">
                    <p
                      className={cn(
                        'truncate text-xs font-bold sm:text-sm',
                        isActive
                          ? 'text-blue-950'
                          : isCompleted
                            ? 'text-emerald-900'
                            : 'text-slate-500',
                      )}
                    >
                      {item.step}. {item.label}
                    </p>
                    <p className="hidden truncate text-[11px] text-slate-500 sm:block">
                      {item.subtitle}
                    </p>
                  </div>
                </div>
              );

              return (
                <li key={item.step} aria-current={isActive ? 'step' : undefined}>
                  {linkHref ? (
                    <Link href={linkHref} className="block focus:outline-none">
                      {inner}
                    </Link>
                  ) : (
                    inner
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </motion.nav>
  );
}
