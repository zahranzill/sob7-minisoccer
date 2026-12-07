import { Suspense } from 'react';
import Image from 'next/image';
import { connection } from 'next/server';
import { CalendarDays, Clock, Info, ShieldCheck } from 'lucide-react';
import { getCurrentUser } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getDayScheduleFromDb } from '@/modules/booking/schedule';
import { ScheduleExplorer } from '@/components/booking/schedule-explorer';
import { Badge } from '@/components/ui/badge';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

async function JadwalContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const params = await searchParams;
  const todayIso = getJakartaParts(new Date()).localDate;
  const rawDate = typeof params.tanggal === 'string' ? params.tanggal : todayIso;
  const targetDate = ISO_DATE_REGEX.test(rawDate) ? rawDate : todayIso;

  const [initialSchedule, user] = await Promise.all([
    getDayScheduleFromDb(targetDate).catch(() => null),
    getCurrentUser().catch(() => null),
  ]);

  if (!initialSchedule) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 shadow-sm">
        Jadwal belum dapat dimuat saat ini. Pastikan layanan database aktif dan migrasi sudah
        dijalankan.
      </div>
    );
  }

  return (
    <ScheduleExplorer
      initialDate={targetDate}
      todayIso={todayIso}
      initialSchedule={initialSchedule}
      isAuthenticated={Boolean(user)}
    />
  );
}

function JadwalSkeleton() {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="h-6 w-48 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-8 w-32 animate-pulse rounded-lg bg-slate-100" />
        </div>
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-20 w-[76px] shrink-0 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
          />
        ))}
      </div>
    </div>
  );
}

export default function JadwalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <div className="space-y-8 pb-8">
      {/* Stadium Page Header */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#040b1f] via-[#0b2369] to-[#1d4ed8] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <Image
            src="/images/lapangan-sob7-arena.jpg"
            alt=""
            fill
            className="object-cover object-center opacity-15 mix-blend-luminosity"
            sizes="100vw"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#020817]/92 via-[#0a1d56]/85 to-[#1d4ed8]/80" />
          <div className="animate-sob7-beam absolute -right-16 -top-20 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl" />
          <svg
            viewBox="0 0 1200 320"
            fill="none"
            className="absolute inset-0 h-full w-full opacity-[0.08]"
            preserveAspectRatio="xMidYMid slice"
          >
            <circle cx="960" cy="160" r="110" stroke="white" strokeWidth="2" />
            <line x1="960" y1="0" x2="960" y2="320" stroke="white" strokeWidth="2" />
          </svg>
        </div>

        <div className="container relative z-10 mx-auto px-4 py-7 sm:py-10 lg:py-12">
          <div className="animate-sob7-fade-up flex flex-col justify-between gap-4 sm:gap-6 lg:flex-row lg:items-end">
            <div className="space-y-2.5 sm:space-y-3">
              <div className="flex items-center gap-3">
                <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white p-1.5 shadow-lg sm:flex">
                  <Image
                    src="/images/sob7-brand-icon.png"
                    alt="SOB.7"
                    width={40}
                    height={40}
                    className="h-full w-full object-contain"
                  />
                </div>
                <h1 className="font-display text-2xl font-black tracking-tight sm:text-4xl">
                  Jadwal Lapangan
                </h1>
              </div>
              <p className="max-w-2xl text-xs leading-relaxed text-blue-100/90 sm:text-base">
                Pilih tanggal bermain dan klik slot 1 jam berurutan yang masih kosong. Status
                diperbarui otomatis secara langsung untuk mencegah bentrok jadwal.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              <Badge className="border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-blue-100 backdrop-blur-md hover:bg-white/15 sm:px-3 sm:py-1.5 sm:text-xs">
                <CalendarDays className="mr-1 h-3 w-3 text-sky-300 sm:mr-1.5 sm:h-3.5 sm:w-3.5" />
                Sewa Per Jam
              </Badge>
              <Badge className="border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-blue-100 backdrop-blur-md hover:bg-white/15 sm:px-3 sm:py-1.5 sm:text-xs">
                <Clock className="mr-1 h-3 w-3 text-sky-300 sm:mr-1.5 sm:h-3.5 sm:w-3.5" />
                Jam Berurutan
              </Badge>
              <Badge className="border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-blue-100 backdrop-blur-md hover:bg-white/15 sm:px-3 sm:py-1.5 sm:text-xs">
                <ShieldCheck className="mr-1 h-3 w-3 text-emerald-300 sm:mr-1.5 sm:h-3.5 sm:w-3.5" />
                Free Wasit &amp; Minuman 1 Karton
              </Badge>
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto space-y-5 px-3 sm:space-y-6 sm:px-4">
        <div
          role="note"
          aria-label="Catatan kedatangan pemain"
          className="flex items-start gap-3 rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50 via-sky-50/70 to-white p-3.5 shadow-sm dark:border-blue-500/30 dark:from-slate-900 dark:via-blue-950/50 dark:to-slate-900 sm:items-center sm:gap-3.5 sm:px-5 sm:py-4"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-600/20 sm:h-10 sm:w-10">
            <Info className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="space-y-0.5 text-xs sm:text-sm">
            <p className="font-bold text-slate-900">Catatan Bermain &amp; Kedatangan Pemain</p>
            <p className="text-slate-600">
              Jam operasional <strong>07:00–22:00 WIB (Close Order)</strong> dengan durasi pemesanan{' '}
              <strong>1–3 jam berurutan</strong> (khusus mulai pukul <strong>22:00 WIB</strong>{' '}
              tetap dapat memesan 1 jam s.d. 23:00, 2 jam s.d. 24:00, atau 3 jam s.d. 01:00 WIB).
              Setiap{' '}
              <strong className="text-emerald-700">
                1 booking sudah free wasit &amp; free minuman per karton
              </strong>
              . Mohon hadir{' '}
              <strong className="text-blue-700">30 menit sebelum jam main dimulai</strong> untuk
              check-in dan persiapan tim.
            </p>
          </div>
        </div>

        <Suspense fallback={<JadwalSkeleton />}>
          <JadwalContent searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
