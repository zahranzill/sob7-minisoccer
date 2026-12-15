import { Suspense } from 'react';
import { addIsoDays } from '@/lib/format';
import { requirePageRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getOperationalReport, type ReportPeriodMode } from '@/modules/report/service';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { OperationalReportPanel } from '@/components/admin/operational-report-panel';

async function AdminLaporanContent({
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
  const check = await requirePageRole(['admin', 'owner'], '/admin/laporan');
  if (!check.authorized) {
    return null;
  }

  const sp = await searchParamsPromise;
  const now = new Date();
  const today = getJakartaParts(now).localDate;

  const mode: ReportPeriodMode =
    sp.mode === 'monthly' || sp.mode === 'range' || sp.mode === 'daily' ? sp.mode : 'daily';
  const selectedDate = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const selectedMonth = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : today.slice(0, 7);
  const selectedFrom =
    sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : addIsoDays(today, -6);
  const selectedTo = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : today;

  const res = await getOperationalReport(
    check.user,
    {
      mode,
      date: selectedDate,
      month: selectedMonth,
      from: selectedFrom,
      to: selectedTo,
    },
    { now },
  );

  if (!res.ok) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {res.error}
      </div>
    );
  }

  const isOwner = check.user.role === 'owner';

  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow={isOwner ? 'Pengawasan & Analisis Bisnis' : 'Rekap Shift & Transaksi'}
        title={isOwner ? 'Laporan Bisnis & Perkembangan Omzet' : 'Laporan Operasional & Keuangan'}
        description={
          isOwner
            ? 'Pantau perkembangan omzet booking dan kantin, proporsi DP & pelunasan, serta unduh laporan Excel, CSV, atau PDF untuk evaluasi bisnis.'
            : 'Lihat ringkasan transaksi booking dan kantin, uang masuk Transfer maupun Tunai, DP & pelunasan, serta unduh file Excel, CSV, atau PDF.'
        }
        className={isOwner ? 'from-[#061233] via-[#122d73] to-[#b45309]' : undefined}
      />

      <OperationalReportPanel
        report={res.data}
        selectedDate={selectedDate}
        selectedMonth={selectedMonth}
        selectedFrom={selectedFrom}
        selectedTo={selectedTo}
        isOwner={isOwner}
      />
    </div>
  );
}

export default function AdminLaporanPage({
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
      <AdminLaporanContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
