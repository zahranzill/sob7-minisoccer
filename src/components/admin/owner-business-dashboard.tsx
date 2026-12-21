'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  Layers,
  Package,
  Percent,
  PieChart,
  Tag,
  TrendingUp,
  UserCog,
  Wallet,
} from 'lucide-react';
import { formatIdr } from '@/lib/format';
import type { FieldAndRefereeOverview } from '@/modules/admin/operations-service';
import type { OperationalReportData } from '@/modules/report/service';
import { FieldOperationsCompactStrip } from './field-maintenance-referee-panel';
import { BusinessMixDiagrams, ReportCharts } from './report-charts';

export function OwnerBusinessDashboard({
  monthlyReport,
  todayReport,
  operationsOverview,
}: {
  monthlyReport: OperationalReportData;
  todayReport: OperationalReportData;
  operationsOverview?: FieldAndRefereeOverview;
}) {
  const m = monthlyReport.metrics;
  const t = todayReport.metrics;
  const mDpSame = m.scheduledDpTotal ?? m.dpSamePeriodReceived ?? m.dpReceived;
  const mDpOther = m.dpOtherPeriodReceived ?? 0;
  const tDpSame = t.scheduledDpTotal ?? t.dpSamePeriodReceived ?? t.dpReceived;
  const tDpOther = t.dpOtherPeriodReceived ?? 0;
  const mSettlementMain = m.scheduledSettlementTotal ?? m.settlementReceived;
  const tSettlementMain = t.scheduledSettlementTotal ?? t.settlementReceived;
  const mCanteenRev = monthlyReport.canteen?.summary.totalRevenue ?? 0;
  const tCanteenRev = todayReport.canteen?.summary.totalRevenue ?? 0;
  const mCombinedRev = m.totalRevenue + mCanteenRev;
  const tCombinedRev = t.totalRevenue + tCanteenRev;

  const managementShortcuts = [
    {
      href: '/admin/laporan',
      title: 'Laporan & Ekspor Bisnis',
      description:
        'Analisis omzet harian/bulanan, laporan kantin, serta unduh Excel, CSV & PDF.',
      icon: BarChart3,
      accent: 'bg-blue-50 text-blue-700 border-blue-100',
    },
    {
      href: '/admin/kantin',
      title: 'Daftar Barang & Stok Kantin',
      description: 'Pantau daftar produk kantin serta ketersediaan stok harian dengan filter cepat.',
      icon: Package,
      accent: 'bg-sky-50 text-sky-700 border-sky-100',
    },
    {
      href: '/admin/pengaturan/harga',
      title: 'Harga & Jam Buka',
      description: 'Sesuaikan tarif reguler, prime time, akhir pekan, hari libur, dan jam buka.',
      icon: Tag,
      accent: 'bg-amber-50 text-amber-700 border-amber-100',
    },
    {
      href: '/admin/pengaturan/dp',
      title: 'Aturan DP & Kebijakan Main',
      description: 'Atur nominal minimum DP, batas pelunasan, durasi sewa, dan kebijakan lapangan.',
      icon: Percent,
      accent: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    },
    {
      href: '/admin/akun',
      title: 'Akun Staf & Profil Venue',
      description: 'Kelola akun kasir/admin, ubah password staf maupun owner, dan profil venue.',
      icon: UserCog,
      accent: 'bg-slate-100 text-slate-800 border-slate-200',
    },
  ];

  return (
    <div className="space-y-6">
      {/* 4 Kartu KPI Bisnis */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.03 }}
          className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between text-sm font-bold text-slate-600">
            <span>Omzet Masuk ({monthlyReport.period.label})</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Wallet className="size-4" />
            </span>
          </div>
          <p className="mt-2.5 text-3xl font-black text-emerald-700">{formatIdr(m.totalRevenue)}</p>
          <p className="mt-1.5 text-xs font-semibold text-slate-600">
            Transfer: {formatIdr(m.transferReceived ?? m.onlineReceived)} · QRIS:{' '}
            {formatIdr(m.qrisReceived ?? 0)} · Tunai: {formatIdr(m.cashReceived)}
          </p>
          <p className="mt-2 inline-flex flex-wrap rounded-xl bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
            Hari ini: {formatIdr(t.totalRevenue)} (Transfer:{' '}
            {formatIdr(t.transferReceived ?? t.onlineReceived)} · QRIS:{' '}
            {formatIdr(t.qrisReceived ?? 0)} · Tunai: {formatIdr(t.cashReceived)})
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between text-sm font-bold text-slate-600">
            <span>Gabungan Booking &amp; Kantin</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Layers className="size-4" />
            </span>
          </div>
          <p className="mt-2.5 text-3xl font-black text-slate-900">{formatIdr(mCombinedRev)}</p>
          <p className="mt-1.5 text-xs font-semibold text-slate-600">
            Booking: {formatIdr(m.totalRevenue)} · Kantin: {formatIdr(mCanteenRev)}
          </p>
          <p className="mt-2 inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
            Hari ini: {formatIdr(tCombinedRev)}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.13 }}
          className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between text-sm font-bold text-slate-600">
            <span>Jumlah Booking ({monthlyReport.period.label})</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <TrendingUp className="size-4" />
            </span>
          </div>
          <p className="mt-2.5 text-3xl font-black text-slate-900">
            {m.totalBookings}{' '}
            <span className="text-base font-bold text-indigo-700">({m.bookedHours} jam)</span>
          </p>
          <p className="mt-1.5 text-xs font-semibold text-slate-600">
            Check-in: {m.checkedInBookings} · Selesai: {m.completedBookings} · Konfirmasi:{' '}
            {m.confirmedBookings} · Pending: {m.pendingPaymentBookings}
          </p>
          <p className="mt-2 inline-flex rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-800">
            Hari ini: {t.totalBookings} booking ({t.bookedHours} jam main)
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18 }}
          className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between text-sm font-bold text-slate-600">
            <span>DP, Pelunasan &amp; Sisa Tagihan</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <PieChart className="size-4" />
            </span>
          </div>
          <div className="mt-2.5 space-y-1 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Total DP Main:</span>
              <span className="font-bold text-blue-700">
                {formatIdr(mDpSame)}{' '}
                <span className="font-normal text-slate-500">(Hari ini: {formatIdr(tDpSame)})</span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Total Pelunasan Main:</span>
              <span className="font-bold text-emerald-700">
                {formatIdr(mSettlementMain)}{' '}
                <span className="font-normal text-slate-500">
                  (Hari ini: {formatIdr(tSettlementMain)})
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-amber-100 pt-1">
              <span className="font-semibold text-amber-800">Sisa Tagihan Belum Lunas:</span>
              <span className="font-extrabold text-amber-700">
                {formatIdr(m.remainingReceivable)}{' '}
                <span className="font-semibold text-amber-600">
                  (Hari ini: {formatIdr(t.remainingReceivable)})
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-dashed border-sky-200 pt-1 text-[11px]">
              <span className="font-semibold text-sky-800">DP Hari Lain (Dipisah):</span>
              <span className="font-bold text-sky-700">
                {formatIdr(mDpOther)}{' '}
                <span className="font-normal text-slate-500">
                  (Hari ini: {formatIdr(tDpOther)})
                </span>
              </span>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Grafik Tren Pendapatan Bulanan */}
      <ReportCharts series={monthlyReport.dailySeries} canViewFinancialSummary={true} />

      {operationsOverview ? (
        <FieldOperationsCompactStrip overview={operationsOverview} role="owner" />
      ) : null}

      {/* Diagram Donat Sumber Pemesanan, Status & Proporsi DP/Pelunasan */}
      <BusinessMixDiagrams
        bookings={monthlyReport.bookings}
        payments={monthlyReport.payments}
        dailySeries={monthlyReport.dailySeries}
        periodLabel={monthlyReport.period.label}
        metrics={m}
      />

      {/* Akses Cepat Manajemen Pemilik */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              Kontrol &amp; Strategi Pemilik
            </h2>
            <p className="text-xs text-slate-500">
              Kelola laporan usaha, tarif lapangan, aturan DP, profil venue, dan akun staf kasir.
            </p>
          </div>
          <Link
            href="/admin/pengaturan/venue"
            className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-amber-800 hover:underline"
          >
            <Building2 className="size-3.5" />
            Profil Venue
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {managementShortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition-all hover:border-amber-300 hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${item.accent}`}
                  >
                    <Icon className="size-4" />
                  </span>
                  <ArrowUpRight className="size-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-amber-700" />
                </div>
                <h3 className="mt-3 text-sm font-extrabold text-slate-900">{item.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{item.description}</p>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
