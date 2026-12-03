import { Suspense } from 'react';
import { requirePageRole } from '@/modules/auth/guards';
import { getCanteenInventoryOverview } from '@/modules/inventory/service';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { CanteenInventoryPanel } from '@/components/admin/canteen-inventory-panel';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';

async function AdminKantinContent() {
  const check = await requirePageRole(['admin'], '/admin/kantin');
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const res = await getCanteenInventoryOverview(check.user);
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
        eyebrow="Stok & Inventaris Venue"
        title="Pengelolaan Kantin"
        description="Input daftar barang kantin serta kelola penambahan stok barang masuk dan pengurangan barang terjual/keluar tanpa alur pembayaran."
      />

      <CanteenInventoryPanel overview={res.data} />
    </div>
  );
}

export default function AdminKantinPage() {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
    >
      <AdminKantinContent />
    </Suspense>
  );
}
