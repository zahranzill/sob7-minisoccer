import { Suspense } from 'react';
import { addIsoDays } from '@/lib/format';
import { requirePageRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getFieldAndRefereeOverview } from '@/modules/admin/operations-service';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import {
  RefereeWorkloadPanel,
  type RefereePeriodMode,
} from '@/components/admin/field-maintenance-referee-panel';

function getMonthDateRange(ym: string): { fromDate: string; toDate: string } {
  const [yStr, mStr] = ym.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    fromDate: `${ym}-01`,
    toDate: `${ym}-${String(lastDay).padStart(2, '0')}`,
  };
}

async function AdminWasitContent({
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
  const check = await requirePageRole(['admin', 'owner'], '/admin/wasit');
  if (!check.authorized) {
    return null;
  }

  const sp = await searchParamsPromise;
  const now = new Date();
  const today = getJakartaParts(now).localDate;
  const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
  const isoMonthRe = /^\d{4}-\d{2}$/;

  const mode: RefereePeriodMode =
    sp.mode === 'daily' || sp.mode === 'monthly' || sp.mode === 'range'
      ? sp.mode
      : sp.date && isoDateRe.test(sp.date)
        ? 'daily'
        : sp.month && isoMonthRe.test(sp.month)
          ? 'monthly'
          : (sp.from && isoDateRe.test(sp.from)) || (sp.to && isoDateRe.test(sp.to))
            ? 'range'
            : 'daily';

  const selectedDate = sp.date && isoDateRe.test(sp.date) ? sp.date : today;
  const selectedMonth = sp.month && isoMonthRe.test(sp.month) ? sp.month : today.slice(0, 7);
  const selectedFrom = sp.from && isoDateRe.test(sp.from) ? sp.from : addIsoDays(today, -6);
  const selectedTo = sp.to && isoDateRe.test(sp.to) ? sp.to : today;

  let fromDate: string;
  let toDate: string;
  if (mode === 'daily') {
    fromDate = selectedDate;
    toDate = selectedDate;
  } else if (mode === 'monthly') {
    const monthRange = getMonthDateRange(selectedMonth);
    fromDate = monthRange.fromDate;
    toDate = monthRange.toDate;
  } else {
    fromDate = selectedFrom <= selectedTo ? selectedFrom : selectedTo;
    toDate = selectedFrom <= selectedTo ? selectedTo : selectedFrom;
  }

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
        description="Pantau jam kerja dan upah wasit sesuai filter harian, bulanan (1 bulan), atau rentang tanggal, serta lengkapi penugasan wasit untuk pertandingan yang sudah check-in."
        className={isOwner ? 'from-[#061233] via-[#122d73] to-[#b45309]' : undefined}
      />

      <RefereeWorkloadPanel
        overview={res.data}
        fromDate={res.data.fromDate}
        toDate={res.data.toDate}
        todayDate={today}
        periodMode={mode}
        selectedDate={selectedDate}
        selectedMonth={selectedMonth}
        selectedFrom={selectedFrom}
        selectedTo={selectedTo}
      />
    </div>
  );
}

export default function AdminWasitPage({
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
