import { Suspense } from 'react';
import { requirePageRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getCanteenInventoryOverview, resolveValidIsoDate } from '@/modules/inventory/service';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { CanteenInventoryPanel } from '@/components/admin/canteen-inventory-panel';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';

async function AdminKantinContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ date?: string }>;
}) {
  const check = await requirePageRole(['admin'], '/admin/kantin');
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const sp = await searchParamsPromise;
  const now = new Date();
  const todayDate = getJakartaParts(now).localDate;
  const selectedDate = resolveValidIsoDate(sp.date, todayDate);

  const res = await getCanteenInventoryOverview(check.user, { date: selectedDate }, undefined, now);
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
        eyebrow="Stok & Inventaris Harian Venue"
        title="Pengelolaan Kantin Harian"
        description="Kelola stok kantin per hari yang berbeda di setiap tanggalnya, catat barang masuk maupun terjual/keluar tanpa pembayaran, serta ekspor laporan penjualan PDF."
      />

      <CanteenInventoryPanel overview={res.data} />
    </div>
  );
}

export default function AdminKantinPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
    >
      <AdminKantinContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
