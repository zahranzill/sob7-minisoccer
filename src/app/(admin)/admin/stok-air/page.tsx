import { Suspense } from 'react';
import { requirePageRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getWaterStockOverview, resolveValidIsoDate } from '@/modules/inventory/service';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { WaterStockPanel } from '@/components/admin/water-stock-panel';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';

async function AdminStokAirContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ date?: string }>;
}) {
  const check = await requirePageRole(['admin'], '/admin/stok-air');
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const sp = await searchParamsPromise;
  const now = new Date();
  const todayDate = getJakartaParts(now).localDate;
  const selectedDate = resolveValidIsoDate(sp.date, todayDate);

  const res = await getWaterStockOverview(check.user, { date: selectedDate }, undefined, now);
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
        eyebrow="Fasilitas Minuman Pelanggan Booking"
        title="Pengelolaan Stok Air per Dus"
        description="Kelola laporan & posisi stok dus air minum gratis pelanggan booking per hari yang dipilih. Otomatis berkurang 1 dus per jam bermain (1–3 dus) saat pelunasan atau check-in."
      />

      <WaterStockPanel overview={res.data} />
    </div>
  );
}

export default function AdminStokAirPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
    >
      <AdminStokAirContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
