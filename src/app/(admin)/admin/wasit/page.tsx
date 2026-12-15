import { Suspense } from 'react';
import { addIsoDays } from '@/lib/format';
import { requirePageRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getFieldAndRefereeOverview } from '@/modules/admin/operations-service';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { RefereeWorkloadPanel } from '@/components/admin/field-maintenance-referee-panel';

async function AdminWasitContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{
    date?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const check = await requirePageRole(['admin', 'owner'], '/admin/wasit');
  if (!check.authorized) {
    return null;
  }

  const sp = await searchParamsPromise;
  const now = new Date();
  const today = getJakartaParts(now).localDate;
  const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
  const validSingleDate = sp.date && isoDateRe.test(sp.date) ? sp.date : null;
  const rawFrom =
    validSingleDate ?? (sp.from && isoDateRe.test(sp.from) ? sp.from : addIsoDays(today, -29));
  const rawTo = validSingleDate ?? (sp.to && isoDateRe.test(sp.to) ? sp.to : today);
  const fromDate = rawFrom <= rawTo ? rawFrom : rawTo;
  const toDate = rawFrom <= rawTo ? rawTo : rawFrom;

  const res = await getFieldAndRefereeOverview(check.user, {
    fromDate,
    toDate,
    lookbackDays: 30,
    now,
  });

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
        eyebrow={isOwner ? 'Pengawasan Kinerja Wasit' : 'Operasional Wasit Pertandingan'}
        title="Rekap Jam Kerja Wasit"
        description="Pantau jam kerja masing-masing wasit harian, bulanan, dan keseluruhan, serta lengkapi penugasan wasit untuk pertandingan yang sudah check-in."
        className={isOwner ? 'from-[#061233] via-[#122d73] to-[#b45309]' : undefined}
      />

      <RefereeWorkloadPanel
        overview={res.data}
        fromDate={res.data.fromDate}
        toDate={res.data.toDate}
        todayDate={today}
      />
    </div>
  );
}

export default function AdminWasitPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; from?: string; to?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <AdminWasitContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
