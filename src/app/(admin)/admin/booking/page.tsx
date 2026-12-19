import { Suspense } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import type { BookingStatus, PaymentStatus } from '@/db/types';
import { requirePageRole } from '@/modules/auth/guards';
import { listAdminBookings } from '@/modules/admin/booking-service';
import {
  AdminBookingListPanel,
  type BookingPaymentTab,
} from '@/components/admin/admin-booking-list-panel';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';
import { buttonVariants } from '@/components/ui/button';

const BOOKING_STATUS_OPTIONS: BookingStatus[] = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'CHECKED_IN',
  'COMPLETED',
  'NO_SHOW',
];

const PAYMENT_STATUS_OPTIONS: PaymentStatus[] = ['UNPAID', 'PARTIAL', 'PAID'];

async function AdminBookingListContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{
    q?: string;
    date?: string;
    status?: string;
    paymentStatus?: string;
  }>;
}) {
  const check = await requirePageRole(['admin'], '/admin/booking');
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const sp = await searchParamsPromise;
  const q = sp.q ?? '';
  const date = sp.date ?? '';
  const status = BOOKING_STATUS_OPTIONS.includes(sp.status as BookingStatus)
    ? (sp.status as BookingStatus)
    : '';
  const initialPaymentTab: BookingPaymentTab = PAYMENT_STATUS_OPTIONS.includes(
    sp.paymentStatus as PaymentStatus,
  )
    ? (sp.paymentStatus as PaymentStatus)
    : 'ALL';

  const res = await listAdminBookings(check.user, { q, date, status, limit: 300 });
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
        eyebrow="Riwayat &amp; Pengelolaan Pesanan"
        title="Daftar Booking"
        description="Cari dan kelola seluruh pemesanan online maupun langsung di lokasi (kasir), serta kelompokkan cepat berdasarkan tab status pembayaran."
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

      <AdminBookingListPanel
        bookings={res.data}
        initialQuery={q}
        initialDate={date}
        initialStatus={status}
        initialPaymentTab={initialPaymentTab}
      />
    </div>
  );
}

export default function AdminBookingPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    date?: string;
    status?: string;
    paymentStatus?: string;
  }>;
}) {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
    >
      <AdminBookingListContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
