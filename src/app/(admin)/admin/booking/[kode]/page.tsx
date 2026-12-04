import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { requirePageRole } from '@/modules/auth/guards';
import { getAdminBookingDetail } from '@/modules/admin/booking-service';
import { getKnownRefereeNames } from '@/modules/admin/operations-service';
import { getBookingPaymentOverview } from '@/modules/payment/service';
import { AdminBookingDetailPanel } from '@/components/admin/admin-booking-detail-panel';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';

async function AdminBookingDetailContent({
  paramsPromise,
  searchParamsPromise,
}: {
  paramsPromise: Promise<{ kode: string }>;
  searchParamsPromise: Promise<{ created?: string; method?: string }>;
}) {
  const { kode } = await paramsPromise;
  const sp = await searchParamsPromise;

  const check = await requirePageRole(['admin'], `/admin/booking/${encodeURIComponent(kode)}`);
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const [detailRes, overview, refereeSuggestions] = await Promise.all([
    getAdminBookingDetail(check.user, kode),
    getBookingPaymentOverview(check.user, kode),
    getKnownRefereeNames(check.user),
  ]);

  if (!detailRes.ok) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {detailRes.error}
      </div>
    );
  }

  if (!detailRes.data || !overview) {
    notFound();
  }

  const walkinMethodLabel =
    sp.method === 'transfer'
      ? 'Transfer Bank Manual'
      : sp.method === 'qris'
        ? 'QRIS di Kasir'
        : 'Tunai di Kasir';

  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow="Pengelolaan Transaksi &amp; Kedatangan"
        title="Detail &amp; Aksi Booking"
        description="Catat pelunasan tunai atau transfer bank manual, konfirmasi bukti transfer, konfirmasi kedatangan (check-in), selesaikan jadwal, tandai tidak hadir, atau cetak bukti pemesanan."
        backHref="/admin/booking"
        backLabel="Kembali ke Daftar Booking"
      />

      {sp.created === 'walkin' ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900 print:hidden">
          Booking di tempat (Kasir) <strong>{detailRes.data.booking.code}</strong> berhasil dibuat
          dan pembayaran via <strong>{walkinMethodLabel}</strong> telah dicatat.
        </div>
      ) : null}

      <AdminBookingDetailPanel
        detail={detailRes.data}
        overviewForReceipt={overview}
        refereeSuggestions={refereeSuggestions}
      />
    </div>
  );
}

export default function AdminBookingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ kode: string }>;
  searchParams: Promise<{ created?: string; method?: string }>;
}) {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
    >
      <AdminBookingDetailContent paramsPromise={params} searchParamsPromise={searchParams} />
    </Suspense>
  );
}
