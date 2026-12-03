import { Suspense } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { requirePageRole } from '@/modules/auth/guards';
import { getAdminScheduleRange } from '@/modules/admin/booking-service';
import { getJakartaParts } from '@/modules/booking/pricing';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { AdminScheduleCalendar } from '@/components/admin/admin-schedule-calendar';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';
import { buttonVariants } from '@/components/ui/button';

async function AdminJadwalContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ mode?: string; date?: string }>;
}) {
  const check = await requirePageRole(['admin'], '/admin/jadwal');
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const sp = await searchParamsPromise;
  const now = new Date();
  const todayDate = getJakartaParts(now).localDate;
  const mode = sp.mode === 'week' ? 'week' : 'day';
  const anchorDate = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayDate;

  const res = await getAdminScheduleRange(check.user, mode, anchorDate, undefined, now);
  if (!res.ok) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {res.error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow="Manajemen Slot Harian & Mingguan"
        title="Kalender &amp; Blokir Jadwal"
        description="Klik jam yang masih kosong untuk mencatat pesanan langsung di tempat (kasir) atau memblokir jam lapangan untuk perawatan maupun acara."
        actions={
          <Link
            href="/admin/booking/baru"
            className={buttonVariants({
              variant: 'secondary',
              size: 'sm',
              className: 'bg-white text-blue-700 hover:bg-blue-50 font-bold shadow-sm',
            })}
          >
            <Plus className="mr-1.5 size-4" />
            Booking di Tempat
          </Link>
        }
      />

      <AdminScheduleCalendar schedule={res.data} todayDate={todayDate} />
    </div>
  );
}

export default function AdminJadwalPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; date?: string }>;
}) {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
    >
      <AdminJadwalContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
