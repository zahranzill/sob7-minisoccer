import { Suspense } from 'react';
import { addIsoDays } from '@/lib/format';
import { requirePageRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getWaterStockOverview, resolveValidIsoDate } from '@/modules/inventory/service';
import { resolveReportPeriod, type ReportPeriodMode } from '@/modules/report/service';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { WaterStockPanel } from '@/components/admin/water-stock-panel';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';

async function AdminStokAirContent({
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
  const check = await requirePageRole(['admin'], '/admin/stok-air');
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const sp = await searchParamsPromise;
  const now = new Date();
  const todayDate = getJakartaParts(now).localDate;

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

  const res = await getWaterStockOverview(
    check.user,
    {
      date: resolvedPeriod.toDate,
      fromDate: resolvedPeriod.fromDate,
      toDate: resolvedPeriod.toDate,
    },
    undefined,
    now,
  );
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
        description="Kelola laporan & posisi stok dus air minum gratis pelanggan booking per periode harian, bulanan, atau rentang tanggal serta ekspor laporan PDF, Excel, dan CSV."
      />

      <WaterStockPanel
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
      />
    </div>
  );
}

export default function AdminStokAirPage({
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
      <AdminStokAirContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
