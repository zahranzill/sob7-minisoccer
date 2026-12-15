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
            Transfer: {formatIdr(m.onlineReceived)} · Tunai: {formatIdr(m.cashReceived)}
          </p>
          <p className="mt-2 inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
            Hari ini: {formatIdr(t.totalRevenue)}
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
            <span>Volume Transaksi Bulan Ini</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <TrendingUp className="size-4" />
            </span>
          </div>
          <p className="mt-2.5 text-3xl font-black text-slate-900">{m.activeBookings}</p>
          <p className="mt-1.5 text-sm text-slate-600">
            Selesai: {m.completedBookings} · Check-in: {m.checkedInBookings} · Konfirmasi:{' '}
            {m.confirmedBookings}
          </p>
          <p className="mt-2 text-xs font-semibold text-slate-600">
            Hari ini: {t.activeBookings} booking aktif ({t.bookedHours} jam)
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
          <p className="mt-2.5 text-3xl font-black text-slate-900">
            {formatIdr(m.totalBookingValue)}
          </p>
          <p className="mt-1.5 text-xs font-semibold text-slate-600">
            DP Aktif: {formatIdr(m.dpReceived)} · Pelunasan: {formatIdr(m.settlementReceived)}
          </p>
          <p className="mt-1.5 text-xs font-bold text-amber-700">
            Sisa Tagihan Bulan Ini: {formatIdr(m.remainingReceivable)} (Hari ini:{' '}
            {formatIdr(t.remainingReceivable)})
          </p>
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
