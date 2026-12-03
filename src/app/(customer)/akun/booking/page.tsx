import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { CalendarPlus, ShieldCheck, Trophy } from 'lucide-react';
import { requirePageAuth } from '@/modules/auth/guards';
import { listCustomerBookings } from '@/modules/booking/service';
import { getVenueSettings } from '@/modules/venue/service';
import { CustomerBookingsTabs } from '@/components/booking/customer-bookings-tabs';
import { Button } from '@/components/ui/button';

async function AkunBookingContent() {
  const user = await requirePageAuth('/akun/booking');
  const [bookings, settings] = await Promise.all([listCustomerBookings(user), getVenueSettings()]);

  return <CustomerBookingsTabs bookings={bookings} whatsappNumber={settings.whatsappNumber} />;
}

export default function AkunBookingPage() {
  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#020817] via-[#0a1d56] to-[#1d4ed8] p-4 text-white shadow-xl shadow-blue-950/15 sm:rounded-3xl sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-sky-400/20 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-14 left-1/3 h-40 w-40 rounded-full bg-emerald-400/15 blur-2xl"
        />

        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 sm:gap-4">
            <div className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white p-2 shadow-lg sm:flex">
              <Image
                src="/images/sob7-brand-icon.png"
                alt="SOB.7 Logo"
                width={44}
                height={44}
                className="h-full w-full object-contain"
              />
            </div>
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200 sm:px-3 sm:text-[11px]">
                <Trophy className="size-3 text-emerald-300" />
                Portal Pemain SOB.7
              </span>
              <h1 className="font-display text-xl font-black tracking-tight sm:text-3xl">
                Riwayat Booking Saya
              </h1>
              <p className="max-w-xl text-xs leading-relaxed text-blue-100/90 sm:text-sm">
                Pantau jadwal main yang sudah terkonfirmasi, selesaikan transfer DP &amp; unggah
                bukti bila tertunda, atau buka e-tiket untuk check-in di arena.
              </p>
            </div>
          </div>

          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/20 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 backdrop-blur sm:py-2 sm:text-xs">
              <Trophy className="size-3.5 shrink-0 text-emerald-300" />
              <span>1 Booking Free Wasit &amp; Minuman 1 Karton</span>
            </span>
            <span className="hidden items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-blue-100 backdrop-blur sm:inline-flex">
              <ShieldCheck className="size-3.5 text-emerald-300" />
              Transfer Bank Manual
            </span>
            <Link href="/jadwal" className="w-full sm:w-auto">
              <Button
                size="lg"
                variant="secondary"
                className="h-10 w-full rounded-xl bg-white font-black text-blue-800 shadow-md hover:bg-sky-50 sm:h-11 sm:w-auto"
              >
                <CalendarPlus className="mr-2 size-4" />
                Booking Baru
              </Button>
            </Link>
          </div>
        </div>
      </div>

      <Suspense
        fallback={
          <div className="rounded-2xl border border-blue-100 bg-white p-6 text-sm text-slate-500 shadow-sm">
            Memuat riwayat booking...
          </div>
        }
      >
        <AkunBookingContent />
      </Suspense>
    </div>
  );
}
