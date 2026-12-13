import { Suspense } from 'react';
import { requirePageRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getCanteenInventoryOverview, resolveValidIsoDate } from '@/modules/inventory/service';
import { getVenueSettings } from '@/modules/venue/service';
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

  const [res, venue] = await Promise.all([
    getCanteenInventoryOverview(check.user, { date: selectedDate }, undefined, now),
    getVenueSettings().catch(() => null),
  ]);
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
        eyebrow="Kasir & Inventaris Harian Venue"
        title="Pengelolaan Kantin & Kasir"
        description="Kelola stok dan harga produk kantin per hari, catat penjualan dengan nama pelanggan & pembayaran otomatis, cetak struk thermal, serta ekspor laporan PDF."
      />

      <CanteenInventoryPanel
        overview={res.data}
        venueInfo={
          venue
            ? {
                name: venue.name,
                address: venue.address,
                whatsappNumber: venue.whatsappNumber,
              }
            : undefined
        }
      />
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
