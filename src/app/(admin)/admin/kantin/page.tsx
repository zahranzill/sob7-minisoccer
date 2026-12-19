import { Suspense } from 'react';
import { addIsoDays } from '@/lib/format';
import { requirePageRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getCanteenInventoryOverview, resolveValidIsoDate } from '@/modules/inventory/service';
import { resolveReportPeriod, type ReportPeriodMode } from '@/modules/report/service';
import { getVenueSettings } from '@/modules/venue/service';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { CanteenInventoryPanel } from '@/components/admin/canteen-inventory-panel';
import { OwnerCanteenStockPanel } from '@/components/admin/owner-canteen-stock-panel';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';

async function AdminKantinContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{
    mode?: string;
    date?: string;
    month?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const check = await requirePageRole(['admin', 'owner'], '/admin/kantin');
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const sp = await searchParamsPromise;
  const now = new Date();
  const todayDate = getJakartaParts(now).localDate;
  const isOwner = check.user.role === 'owner';

  const mode: ReportPeriodMode =
    sp.mode === 'monthly' || sp.mode === 'range' || sp.mode === 'daily'
      ? sp.mode
      : sp.month && /^\d{4}-\d{2}$/.test(sp.month)
        ? 'monthly'
        : sp.from || sp.to
          ? 'range'
          : 'daily';
  const selectedDate = resolveValidIsoDate(sp.date, todayDate);
  const selectedMonth = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : todayDate.slice(0, 7);
  const selectedFrom = resolveValidIsoDate(sp.from, addIsoDays(todayDate, -6));
  const selectedTo = resolveValidIsoDate(sp.to, todayDate);

  const resolvedPeriod = resolveReportPeriod(
    {
      mode,
      date: selectedDate,
      month: selectedMonth,
      from: selectedFrom,
      to: selectedTo,
    },
    null,
    now,
  );

  const [res, venue] = await Promise.all([
    getCanteenInventoryOverview(
      check.user,
      {
        date: resolvedPeriod.toDate,
        fromDate: resolvedPeriod.fromDate,
        toDate: resolvedPeriod.toDate,
      },
      undefined,
      now,
    ),
    isOwner ? Promise.resolve(null) : getVenueSettings().catch(() => null),
  ]);
  if (!res.ok) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {res.error}
      </div>
    );
  }

  if (isOwner) {
    return (
      <div className="space-y-6">
        <AdminPageBanner
          eyebrow="Pengawasan Inventaris Kantin"
          title="Pengelolaan Kantin — Daftar Barang & Stok"
          description="Pantau daftar barang dan riwayat stok harian, bulanan, maupun rentang tanggal sebelumnya dengan filter kategori dan status stok."
          className="from-[#061233] via-[#122d73] to-[#b45309]"
        />

        <OwnerCanteenStockPanel
          items={res.data.items}
          period={{
            mode: resolvedPeriod.mode,
            fromDate: resolvedPeriod.fromDate,
            toDate: resolvedPeriod.toDate,
            label: resolvedPeriod.label,
            selectedDate,
            selectedMonth,
            selectedFrom,
            selectedTo,
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow="Kasir & Inventaris Harian Venue"
        title="Pengelolaan Kantin & Kasir"
        description="Kelola stok dan harga produk kantin per periode harian, bulanan, atau rentang tanggal, catat penjualan dengan struk thermal, serta ekspor laporan PDF, Excel, dan CSV."
      />

      <CanteenInventoryPanel
        overview={res.data}
        period={{
          mode: resolvedPeriod.mode,
          fromDate: resolvedPeriod.fromDate,
          toDate: resolvedPeriod.toDate,
          selectedDate,
          selectedMonth,
          selectedFrom,
          selectedTo,
        }}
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
  searchParams: Promise<{
    mode?: string;
    date?: string;
    month?: string;
    from?: string;
    to?: string;
  }>;
}) {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
    >
      <AdminKantinContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
