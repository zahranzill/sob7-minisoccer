import { Suspense } from 'react';
import Link from 'next/link';
import { BarChart3, Plus, Tag, UserCheck, UserCog } from 'lucide-react';
import { requirePageRole } from '@/modules/auth/guards';
import { getAdminDashboardSummary } from '@/modules/admin/booking-service';
import { getFieldAndRefereeOverview } from '@/modules/admin/operations-service';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getOperationalReport } from '@/modules/report/service';
import { AdminDashboardPanel } from '@/components/admin/admin-dashboard-panel';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { OwnerBusinessDashboard } from '@/components/admin/owner-business-dashboard';
import { buttonVariants } from '@/components/ui/button';

async function AdminDashboardContent() {
  const check = await requirePageRole(['admin', 'owner'], '/admin');
  if (!check.authorized) {
    return null;
  }

  if (check.user.role === 'owner') {
    const now = new Date();
    const todayDate = getJakartaParts(now).localDate;
    const currentMonth = todayDate.slice(0, 7);

    const [monthlyRes, todayRes, opsRes] = await Promise.all([
      getOperationalReport(check.user, { mode: 'monthly', month: currentMonth }, { now }),
      getOperationalReport(check.user, { mode: 'daily', date: todayDate }, { now }),
      getFieldAndRefereeOverview(check.user, { lookbackDays: 14, now }),
    ]);

    if (!monthlyRes.ok || !todayRes.ok) {
      return (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {!monthlyRes.ok ? monthlyRes.error : !todayRes.ok ? todayRes.error : 'Gagal memuat data.'}
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <AdminPageBanner
          eyebrow="Panel Pengawasan Pemilik (Owner)"
          title="Dashboard Perkembangan Bisnis SOB.7"
          description="Pantau perkembangan omzet, tingkat keterisian lapangan, komposisi sumber pemesanan, serta kontrol strategi harga dan akun staf."
          className="from-[#061233] via-[#122d73] to-[#b45309]"
          actions={
            <>
              <Link
                href="/admin/laporan"
                className={buttonVariants({
                  variant: 'secondary',
                  size: 'sm',
                  className: 'bg-white text-slate-900 hover:bg-amber-50 font-bold shadow-sm',
                })}
              >
                <BarChart3 className="mr-1.5 size-4" />
                Laporan &amp; Analisis
              </Link>
              <Link
                href="/admin/pengaturan/harga"
                className={buttonVariants({
                  variant: 'outline',
                  size: 'sm',
                  className:
                    'border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white',
                })}
              >
                <Tag className="mr-1.5 size-4" />
                Harga &amp; Jam Buka
              </Link>
              <Link
                href="/admin/akun"
                className={buttonVariants({
                  variant: 'outline',
                  size: 'sm',
                  className:
                    'border-amber-300/60 bg-amber-400/20 text-white hover:bg-amber-400/30 hover:text-white',
                })}
              >
                <UserCog className="mr-1.5 size-4" />
                Akun &amp; Password
              </Link>
            </>
          }
        />

        <OwnerBusinessDashboard
          monthlyReport={monthlyRes.data}
          todayReport={todayRes.data}
          operationsOverview={opsRes.ok ? opsRes.data : undefined}
        />
      </div>
    );
  }

  const [res, opsRes] = await Promise.all([
    getAdminDashboardSummary(check.user),
    getFieldAndRefereeOverview(check.user, { lookbackDays: 14 }),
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
        eyebrow="Panel Operasional Kasir / Admin"
        title="Dashboard Operasional Admin"
        description="Pantau jadwal main hari ini, check-in kedatangan pelanggan, pencatatan booking di tempat, dan pelunasan di loket."
        className="from-[#020817] via-[#0a1d56] to-[#1d4ed8]"
        actions={
          <>
            <Link
              href="/admin/jadwal"
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className:
                  'border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white',
              })}
            >
              <BarChart3 className="mr-1.5 size-4" />
              Kalender Jadwal
            </Link>
            <Link
              href="/admin/checkin"
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className:
                  'border-emerald-300/50 bg-emerald-500/20 text-white hover:bg-emerald-500/30 hover:text-white',
              })}
            >
              <UserCheck className="mr-1.5 size-4" />
              Buka Loket Check-in
            </Link>
            <Link
              href="/admin/booking/baru"
              className={buttonVariants({
                variant: 'secondary',
                size: 'sm',
                className: 'bg-white text-blue-700 hover:bg-blue-50 font-bold shadow-sm',
              })}
            >
              <Plus className="mr-1.5 size-4" />
              Booking di Tempat
            </Link>
          </>
        }
      />

      <AdminDashboardPanel
        summary={res.data}
        operationsOverview={opsRes.ok ? opsRes.data : undefined}
        refereeSuggestions={opsRes.ok ? opsRes.data.knownReferees : []}
      />
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <div className="h-32 animate-pulse rounded-2xl bg-slate-200" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        </div>
      }
    >
      <AdminDashboardContent />
    </Suspense>
  );
}
