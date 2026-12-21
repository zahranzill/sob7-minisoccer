'use client';

import { useId, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Globe, TrendingUp, Wallet } from 'lucide-react';
import { formatIdr } from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  ReportBookingRow,
  ReportDailyPoint,
  ReportPaymentRow,
  ReportSummaryMetrics,
} from '@/modules/report/service';

type RevenueChartMode = 'dp_settlement' | 'online_cash';

function formatCompactIdr(amount: number): string {
  if (amount <= 0) return 'Rp0';
  if (amount >= 1_000_000) {
    const jt = amount / 1_000_000;
    const formatted = Number.isInteger(jt) ? String(jt) : jt.toFixed(1).replace('.', ',');
    return `Rp${formatted} jt`;
  }
  if (amount >= 1_000) {
    return `Rp${Math.round(amount / 1_000)} rb`;
  }
  return `Rp${amount}`;
}

function formatIsoDayShort(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
  }).format(new Date(`${isoDate}T12:00:00Z`));
}

function formatIsoDayFull(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${isoDate}T12:00:00Z`));
}

function shouldShowAxisLabel(idx: number, total: number): boolean {
  if (total <= 7) return true;
  if (idx === 0 || idx === total - 1) return true;
  const step = total <= 14 ? 3 : 6;
  return idx % step === 0 && total - 1 - idx >= 3;
}

function defaultFocusIndex(series: ReportDailyPoint[]): number {
  if (series.length === 0) return 0;
  let bestIdx = series.length - 1;
  let bestRevenue = -1;
  series.forEach((pt, idx) => {
    if (pt.revenue > bestRevenue) {
      bestRevenue = pt.revenue;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

export function ReportCharts({
  series,
  canViewFinancialSummary,
}: {
  series: ReportDailyPoint[];
  canViewFinancialSummary: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const [revenueMode, setRevenueMode] = useState<RevenueChartMode>('online_cash');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  if (series.length === 0 || !canViewFinancialSummary) {
    return null;
  }

  const safeIndex =
    selectedIndex !== null && selectedIndex >= 0 && selectedIndex < series.length
      ? selectedIndex
      : defaultFocusIndex(series);
  const activePoint = series[safeIndex]!;

  const padLeft = 64;
  const padRight = 18;
  const padTop = 16;
  const plotHeight = 146;
  const baseY = padTop + plotHeight;
  const chartHeight = baseY + 34;

  const minStep = series.length <= 7 ? 60 : series.length <= 15 ? 30 : 16;
  const innerWidth = Math.max(420, series.length * minStep);
  const chartWidth = padLeft + innerWidth + padRight;
  const slotWidth = innerWidth / Math.max(series.length, 1);
  const barWidth = Math.max(10, Math.min(34, Math.floor(slotWidth * 0.65)));

  const maxRevenueRaw = Math.max(...series.map((p) => p.revenue), 0);
  const maxRevenue = maxRevenueRaw > 0 ? Math.ceil(maxRevenueRaw * 1.15) : 500_000;
  const avgRevenue = series.reduce((sum, p) => sum + p.revenue, 0) / Math.max(series.length, 1);
  const avgRevenueY = baseY - (avgRevenue / maxRevenue) * plotHeight;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm flex flex-col justify-between gap-4"
    >
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-xs">
              <TrendingUp className="size-4" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Grafik Perkembangan Pendapatan
              </h2>
              <p className="text-xs text-slate-500">
                Arahkan kursor atau ketuk batang untuk rincian harian (Transfer, QRIS &amp; Tunai)
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label="Mode tampilan grafik pendapatan"
            className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-bold"
          >
            <button
              type="button"
              onClick={() => setRevenueMode('online_cash')}
              className={cn(
                'rounded-lg px-2.5 py-1 transition-all',
                revenueMode === 'online_cash'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              Transfer / QRIS vs Tunai
            </button>
            <button
              type="button"
              onClick={() => setRevenueMode('dp_settlement')}
              className={cn(
                'rounded-lg px-2.5 py-1 transition-all',
                revenueMode === 'dp_settlement'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              DP Aktif vs Pelunasan
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {revenueMode === 'dp_settlement' ? (
              <>
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <span className="size-2.5 rounded-full bg-blue-600" /> DP Aktif Belum Lunas
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <span className="size-2.5 rounded-full bg-emerald-500" /> Pelunasan
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <span className="size-2.5 rounded-full bg-blue-600" /> Transfer Manual
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <span className="size-2.5 rounded-full bg-indigo-600" /> QRIS
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <span className="size-2.5 rounded-full bg-amber-500" /> Cash / Tunai
                </span>
              </>
            )}
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
            Rata-rata: {formatIdr(Math.round(avgRevenue))}/hari
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="h-52 sm:h-56 w-full min-w-[440px]"
          role="img"
          aria-label="Grafik perkembangan pendapatan harian"
        >
          <defs>
            <linearGradient id={`dpGrad-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3b82f6" />
              <stop offset="100%" stopColor="#1d4ed8" />
            </linearGradient>
            <linearGradient id={`settleGrad-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
            <linearGradient id={`onlineGrad-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3b82f6" />
              <stop offset="100%" stopColor="#1d4ed8" />
            </linearGradient>
            <linearGradient id={`qrisGrad-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#818cf8" />
              <stop offset="100%" stopColor="#4f46e5" />
            </linearGradient>
            <linearGradient id={`cashGrad-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = baseY - plotHeight * ratio;
            const tickVal = Math.round(maxRevenue * ratio);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartWidth - padRight}
                  y2={y}
                  className={
                    ratio === 0
                      ? 'stroke-slate-300 dark:stroke-slate-700'
                      : 'stroke-slate-200 dark:stroke-slate-800'
                  }
                  strokeDasharray={ratio === 0 ? undefined : '4 4'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="12"
                  fontWeight="700"
                  className="fill-slate-600 dark:fill-slate-400"
                >
                  {formatCompactIdr(tickVal)}
                </text>
              </g>
            );
          })}

          {avgRevenue > 0 ? (
            <line
              x1={padLeft}
              y1={avgRevenueY}
              x2={chartWidth - padRight}
              y2={avgRevenueY}
              stroke="#94a3b8"
              strokeDasharray="5 3"
              strokeWidth="1.25"
            />
          ) : null}

          {series.map((point, idx) => {
            const slotX = padLeft + idx * slotWidth;
            const x = slotX + (slotWidth - barWidth) / 2;
            const isSelected = idx === safeIndex;

            const pointQris = point.qrisAmount ?? 0;
            const pointTransfer = point.transferAmount ?? Math.max(0, point.onlineAmount - pointQris);
            const bottomVal =
              revenueMode === 'dp_settlement' ? point.dpAmount : pointTransfer;
            const middleVal = revenueMode === 'dp_settlement' ? 0 : pointQris;
            const topVal =
              revenueMode === 'dp_settlement' ? point.settlementAmount : point.cashAmount;
            const totalPart =
              revenueMode === 'dp_settlement'
                ? bottomVal + topVal
                : Math.max(bottomVal + middleVal + topVal, point.revenue);

            const totalH =
              totalPart > 0
                ? Math.max(4, Math.round((totalPart / maxRevenue) * plotHeight))
                : 0;
            const bottomH = totalPart > 0 ? Math.round((bottomVal / totalPart) * totalH) : 0;
            const middleH = totalPart > 0 ? Math.round((middleVal / totalPart) * totalH) : 0;
            const topH = Math.max(0, totalH - bottomH - middleH);

            return (
              <g
                key={point.date}
                role="button"
                tabIndex={0}
                aria-label={`${formatIsoDayFull(point.date)}: ${formatIdr(point.revenue)}`}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => setSelectedIndex(idx)}
                onFocus={() => setSelectedIndex(idx)}
                className="cursor-pointer outline-none"
              >
                <rect
                  x={slotX + 1}
                  y={padTop}
                  width={Math.max(slotWidth - 2, 1)}
                  height={plotHeight}
                  rx={5}
                  className={
                    isSelected ? 'fill-blue-50 dark:fill-blue-950/60' : 'fill-transparent'
                  }
                />
                {bottomH > 0 ? (
                  <motion.rect
                    x={x}
                    width={barWidth}
                    rx={middleH + topH > 0 ? 2 : 4}
                    fill={
                      revenueMode === 'dp_settlement'
                        ? `url(#dpGrad-${uid})`
                        : `url(#onlineGrad-${uid})`
                    }
                    initial={{ height: 0, y: baseY }}
                    animate={{ height: bottomH, y: baseY - bottomH }}
                    transition={{ duration: 0.35, delay: Math.min(idx * 0.015, 0.25) }}
                    opacity={isSelected ? 1 : 0.9}
                  />
                ) : null}
                {middleH > 0 ? (
                  <motion.rect
                    x={x}
                    width={barWidth}
                    rx={topH > 0 ? 2 : 4}
                    fill={`url(#qrisGrad-${uid})`}
                    initial={{ height: 0, y: baseY - bottomH }}
                    animate={{ height: middleH, y: baseY - bottomH - middleH }}
                    transition={{ duration: 0.35, delay: Math.min(idx * 0.015 + 0.03, 0.28) }}
                    opacity={isSelected ? 1 : 0.9}
                  />
                ) : null}
                {topH > 0 ? (
                  <motion.rect
                    x={x}
                    width={barWidth}
                    rx={4}
                    fill={
                      revenueMode === 'dp_settlement'
                        ? `url(#settleGrad-${uid})`
                        : `url(#cashGrad-${uid})`
                    }
                    initial={{ height: 0, y: baseY - bottomH - middleH }}
                    animate={{ height: topH, y: baseY - bottomH - middleH - topH }}
                    transition={{ duration: 0.35, delay: Math.min(idx * 0.015 + 0.05, 0.3) }}
                    opacity={isSelected ? 1 : 0.9}
                  />
                ) : null}
                {isSelected && totalH > 0 ? (
                  <rect
                    x={x - 1.5}
                    y={baseY - bottomH - middleH - topH - 1.5}
                    width={barWidth + 3}
                    height={bottomH + middleH + topH + 3}
                    rx={5}
                    fill="none"
                    className="stroke-blue-900 dark:stroke-sky-400"
                    strokeWidth="1.75"
                  />
                ) : null}
                {shouldShowAxisLabel(idx, series.length) || isSelected ? (
                  <text
                    x={slotX + slotWidth / 2}
                    y={baseY + 20}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight={isSelected ? '800' : '600'}
                    className={
                      isSelected
                        ? 'fill-blue-700 dark:fill-sky-300'
                        : 'fill-slate-600 dark:fill-slate-400'
                    }
                  >
                    {formatIsoDayShort(point.date)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="rounded-xl border border-blue-100 bg-gradient-to-r from-slate-50 to-blue-50/60 px-3.5 py-2.5 text-xs dark:border-blue-500/30 dark:from-slate-900 dark:to-blue-950/50 sm:text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-extrabold text-slate-900">
            {formatIsoDayFull(activePoint.date)}
          </span>
          <span className="font-black text-emerald-700">
            Total Masuk: {formatIdr(activePoint.revenue)}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-700">
          <span>
            Transfer Manual:{' '}
            {formatIdr(
              activePoint.transferAmount ??
              Math.max(0, activePoint.onlineAmount - (activePoint.qrisAmount ?? 0)),
            )}
          </span>
          <span>QRIS: {formatIdr(activePoint.qrisAmount ?? 0)}</span>
          <span>Cash/Tunai: {formatIdr(activePoint.cashAmount)}</span>
          <span>DP Aktif: {formatIdr(activePoint.dpAmount)}</span>
          <span>Pelunasan: {formatIdr(activePoint.settlementAmount)}</span>
          <span className="font-bold text-blue-700">{activePoint.bookingCount} booking</span>
        </div>
      </div>
    </motion.div>
  );
}

interface DonutSegment {
  id: string;
  label: string;
  value: number;
  amount: number;
  color: string;
  dotClass: string;
}

function InteractiveDonutCard({
  title,
  subtitle,
  icon,
  centerValue,
  centerLabel,
  segments,
  valueUnit,
  footerNote,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  centerValue: string;
  centerLabel: string;
  segments: DonutSegment[];
  valueUnit: 'booking' | 'rupiah';
  footerNote?: string;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const totalValue = segments.reduce((sum, s) => sum + s.value, 0);
  const size = 156;
  const strokeWidth = 21;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const activeSeg = segments.find((s) => s.id === hoveredId) ?? null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            {icon}
          </span>
          <div>
            <h2 className="text-base font-extrabold text-slate-900">{title}</h2>
            <p className="text-xs text-slate-500">{subtitle}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-5">
        <div className="relative shrink-0">
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            role="img"
            aria-label={title}
            className="-rotate-90"
          >
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="#f1f5f9"
              className="stroke-slate-100 dark:stroke-slate-800"
              strokeWidth={strokeWidth}
            />
            {totalValue > 0
              ? segments.map((seg) => {
                if (seg.value <= 0) return null;
                const ratio = seg.value / totalValue;
                const segLen = ratio * circumference;
                const dashOffset = -cumulativeOffset;
                cumulativeOffset += segLen;
                const isActive = hoveredId === seg.id;

                return (
                  <circle
                    key={seg.id}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isActive ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${segLen} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => setHoveredId((prev) => (prev === seg.id ? null : seg.id))}
                    className="cursor-pointer transition-all duration-200"
                  />
                );
              })
              : null}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
            <span className="text-base font-black text-slate-900 leading-tight">
              {activeSeg
                ? valueUnit === 'booking'
                  ? `${activeSeg.value} booking`
                  : formatCompactIdr(activeSeg.amount)
                : centerValue}
            </span>
            <span className="mt-0.5 text-[11px] font-bold text-slate-500 truncate max-w-[104px]">
              {activeSeg ? activeSeg.label : centerLabel}
            </span>
          </div>
        </div>

        <div className="w-full flex-1 space-y-2.5">
          {segments.map((seg) => {
            const pct = totalValue > 0 ? Math.round((seg.value / totalValue) * 100) : 0;
            const isActive = hoveredId === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                onMouseEnter={() => setHoveredId(seg.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => setHoveredId((prev) => (prev === seg.id ? null : seg.id))}
                className={cn(
                  'w-full rounded-xl border px-3 py-2 text-left transition-all',
                  isActive
                    ? 'border-blue-300 bg-blue-50/70 shadow-xs'
                    : 'border-slate-100 bg-slate-50/70 hover:border-slate-200',
                )}
              >
                <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <span className="inline-flex items-center gap-2 font-bold text-slate-900">
                    <span className={cn('size-2.5 rounded-full', seg.dotClass)} />
                    {seg.label}
                  </span>
                  <span className="font-black text-slate-900">{pct}%</span>
                </div>
                <div className="mt-0.5 flex items-center justify-between text-xs font-medium text-slate-600">
                  <span>
                    {valueUnit === 'booking' ? `${seg.value} booking` : `${seg.value} transaksi`}
                  </span>
                  <span className="font-bold text-slate-800">{formatIdr(seg.amount)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {footerNote ? (
        <div className="rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700">
          {footerNote}
        </div>
      ) : null}
    </div>
  );
}

export function BusinessMixDiagrams({
  bookings,
  payments,
  dailySeries,
  periodLabel,
  metrics,
}: {
  bookings: ReportBookingRow[];
  payments: ReportPaymentRow[];
  dailySeries: ReportDailyPoint[];
  periodLabel: string;
  metrics?: ReportSummaryMetrics;
}) {
  const effectiveBookings = bookings.filter(
    (b) => b.status !== 'CANCELLED' && b.status !== 'EXPIRED',
  );
  const onlineBookings = effectiveBookings.filter((b) => b.source === 'online');
  const walkinBookings = effectiveBookings.filter((b) => b.source === 'offline');

  const onlineBookingValue = onlineBookings.reduce((sum, b) => sum + b.totalAmount, 0);
  const walkinBookingValue = walkinBookings.reduce((sum, b) => sum + b.totalAmount, 0);

  const completedBookings = effectiveBookings.filter((b) => b.status === 'COMPLETED');
  const checkedInBookings = effectiveBookings.filter((b) => b.status === 'CHECKED_IN');
  const confirmedBookings = effectiveBookings.filter((b) => b.status === 'CONFIRMED');
  const pendingOrNoShowBookings = effectiveBookings.filter(
    (b) => b.status === 'PENDING_PAYMENT' || b.status === 'NO_SHOW',
  );

  const paidPayments = payments.filter((p) => p.status === 'PAID');
  const fallbackDpSame = paidPayments
    .filter((p) => p.type === 'DP' && !p.isBookingSettled && !p.isOtherPeriodBooking)
    .reduce((sum, p) => sum + p.amount, 0);
  const fallbackDpOther = paidPayments
    .filter((p) => p.type === 'DP' && !p.isBookingSettled && p.isOtherPeriodBooking)
    .reduce((sum, p) => sum + p.amount, 0);
  const fallbackSettlement = paidPayments
    .filter((p) => p.type === 'PELUNASAN')
    .reduce((sum, p) => sum + p.amount, 0);

  const dpSameSum = metrics
    ? (metrics.scheduledDpTotal ?? metrics.dpSamePeriodReceived ?? metrics.dpReceived)
    : fallbackDpSame;
  const dpOtherSum = metrics ? (metrics.dpOtherPeriodReceived ?? 0) : fallbackDpOther;
  const settlementSum = metrics
    ? (metrics.scheduledSettlementTotal ?? metrics.settlementReceived)
    : fallbackSettlement;
  const unpaidBookings = effectiveBookings.filter(
    (b) =>
      b.remainingAmount > 0 &&
      (b.status === 'PENDING_PAYMENT' || b.status === 'CONFIRMED' || b.status === 'CHECKED_IN'),
  );
  const unpaidRemainingSum = metrics
    ? metrics.remainingReceivable
    : unpaidBookings.reduce((sum, b) => sum + b.remainingAmount, 0);
  // DP jadwal hari lain TIDAK dijumlahkan ke proporsi main periode ini
  const totalBillingMix = dpSameSum + settlementSum + unpaidRemainingSum;

  const peakDay =
    dailySeries.length > 0
      ? dailySeries.reduce(
        (best, cur) => (cur.revenue > best.revenue ? cur : best),
        dailySeries[0]!,
      )
      : null;

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <InteractiveDonutCard
        title="Sumber Pemesanan Pelanggan"
        subtitle="Proporsi booking mandiri via website vs pemesanan langsung di lokasi"
        icon={<Globe className="size-4 text-blue-600" />}
        centerValue={`${effectiveBookings.length} Booking`}
        centerLabel="Terjadwal"
        valueUnit="booking"
        segments={[
          {
            id: 'online',
            label: 'Booking Online (Website)',
            value: onlineBookings.length,
            amount: onlineBookingValue,
            color: '#2563eb',
            dotClass: 'bg-blue-600',
          },
          {
            id: 'walkin',
            label: 'Booking di Tempat (Kasir)',
            value: walkinBookings.length,
            amount: walkinBookingValue,
            color: '#f59e0b',
            dotClass: 'bg-amber-500',
          },
        ]}
        footerNote={
          peakDay && peakDay.revenue > 0
            ? `Puncak omzet periode ${periodLabel} terjadi pada ${formatIsoDayFull(
              peakDay.date,
            )} sebesar ${formatIdr(peakDay.revenue)} (${peakDay.bookingCount} booking).`
            : `Belum ada puncak transaksi tercatat pada periode ${periodLabel}.`
        }
      />

      <InteractiveDonutCard
        title="Status Pemesanan & Kehadiran"
        subtitle="Distribusi status booking aktif pada periode ini"
        icon={<CheckCircle2 className="size-4 text-sky-600" />}
        centerValue={`${effectiveBookings.length} Booking`}
        centerLabel="Total Periode"
        valueUnit="booking"
        segments={[
          {
            id: 'completed',
            label: 'Pertandingan Selesai',
            value: completedBookings.length,
            amount: completedBookings.reduce((sum, b) => sum + b.paidAmount, 0),
            color: '#0f172a',
            dotClass: 'bg-slate-900',
          },
          {
            id: 'checked_in',
            label: 'Sudah Check-in',
            value: checkedInBookings.length,
            amount: checkedInBookings.reduce((sum, b) => sum + b.paidAmount, 0),
            color: '#10b981',
            dotClass: 'bg-emerald-500',
          },
          {
            id: 'confirmed',
            label: 'Terkonfirmasi (Jadwal Aktif)',
            value: confirmedBookings.length,
            amount: confirmedBookings.reduce((sum, b) => sum + b.paidAmount, 0),
            color: '#2563eb',
            dotClass: 'bg-blue-600',
          },
          {
            id: 'other',
            label: 'Menunggu Bayar / Tidak Hadir',
            value: pendingOrNoShowBookings.length,
            amount: pendingOrNoShowBookings.reduce((sum, b) => sum + b.paidAmount, 0),
            color: '#f59e0b',
            dotClass: 'bg-amber-500',
          },
        ]}
        footerNote={`Total ${effectiveBookings.length} booking aktif/terlaksana pada periode ${periodLabel}.`}
      />

      <InteractiveDonutCard
        title="Proporsi DP, Pelunasan & Sisa Tagihan"
        subtitle="Khusus jadwal main periode ini (DP hari lain dipisahkan dan tidak dijumlahkan)"
        icon={<Wallet className="size-4 text-amber-600" />}
        centerValue={formatCompactIdr(totalBillingMix)}
        centerLabel="Total Main Periode"
        valueUnit="rupiah"
        segments={[
          {
            id: 'dp_same',
            label: 'Total DP (Main Periode Ini)',
            value: dpSameSum,
            amount: dpSameSum,
            color: '#2563eb',
            dotClass: 'bg-blue-600',
          },
          {
            id: 'settlement',
            label: 'Total Pelunasan (Main Periode Ini)',
            value: settlementSum,
            amount: settlementSum,
            color: '#10b981',
            dotClass: 'bg-emerald-500',
          },
          {
            id: 'remaining',
            label: 'Sisa Tagihan Belum Lunas (Periode Ini)',
            value: unpaidRemainingSum,
            amount: unpaidRemainingSum,
            color: '#f59e0b',
            dotClass: 'bg-amber-500',
          },
        ]}
        footerNote={
          `${
            unpaidBookings.length > 0
              ? `${unpaidBookings.length} booking masih memiliki sisa tagihan ${formatIdr(unpaidRemainingSum)}.`
              : `Seluruh booking pada periode ${periodLabel} sudah lunas tanpa sisa tagihan.`
          }${dpOtherSum > 0 ? ` · Catatan terpisah (tidak dijumlahkan): DP jadwal hari lain ${formatIdr(dpOtherSum)}.` : ''}`
        }
      />
    </div>
  );
}
