import { Suspense } from 'react';
import { requirePageRole } from '@/modules/auth/guards';
import { getWaterStockOverview } from '@/modules/inventory/service';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { WaterStockPanel } from '@/components/admin/water-stock-panel';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';

async function AdminStokAirContent() {
  const check = await requirePageRole(['admin'], '/admin/stok-air');
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const res = await getWaterStockOverview(check.user);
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
        description="Kelola stok dus air minum gratis pelanggan booking. Otomatis berkurang 1 dus untuk 1 jam dan 2 dus untuk 2 jam saat pelunasan atau check-in."
      />

      <WaterStockPanel overview={res.data} />
    </div>
  );
}

export default function AdminStokAirPage() {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
    >
      <AdminStokAirContent />
    </Suspense>
  );
}
