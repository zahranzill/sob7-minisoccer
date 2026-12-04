import { Suspense } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { requirePageRole } from '@/modules/auth/guards';
import { getAdminCheckinNotifications, listAdminBookings } from '@/modules/admin/booking-service';
import { getKnownRefereeNames } from '@/modules/admin/operations-service';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { CheckinDeskPanel } from '@/components/admin/checkin-desk-panel';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';
import { buttonVariants } from '@/components/ui/button';

async function AdminCheckinContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ q?: string }>;
}) {
  const check = await requirePageRole(['admin'], '/admin/checkin');
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const sp = await searchParamsPromise;
  const query = (sp.q ?? '').trim();

  const [bookingsRes, notifRes, refereeSuggestions] = await Promise.all([
    listAdminBookings(check.user, { q: query, limit: 80 }),
    getAdminCheckinNotifications(check.user),
    getKnownRefereeNames(check.user),
  ]);

  if (!bookingsRes.ok) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {bookingsRes.error}
      </div>
    );
  }

  const actionable = bookingsRes.data.filter(
    (b) =>
      b.status === 'CONFIRMED' ||
      b.status === 'PENDING_PAYMENT' ||
      b.status === 'CHECKED_IN' ||
      (query.length > 0 && b.status === 'COMPLETED'),
  );

  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow="Loket Kedatangan Lapangan"
        title="Loket Check-in Pelanggan"
        description="Pantau notifikasi booking baru secara langsung, cek sisa pembayaran DP, dan konfirmasi kedatangan pemain dengan cepat."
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
            Catat Booking di Tempat
          </Link>
        }
      />

      <CheckinDeskPanel
        query={query}
        bookings={actionable}
        initialNotifications={notifRes.ok ? notifRes.data : null}
        refereeSuggestions={refereeSuggestions}
      />
    </div>
  );
}

export default function AdminCheckinPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <AdminCheckinContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
