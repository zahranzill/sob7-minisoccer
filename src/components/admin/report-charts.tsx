'use client';

import { useId, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Globe,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { formatIdr } from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  ReportBookingRow,
  ReportDailyPoint,
  ReportPaymentRow,
} from '@/modules/report/service';

type RevenueChartMode = 'dp_settlement' | 'online_cash';
type OccupancyChartMode = 'percent' | 'hours';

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

function buildSmoothLinePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0]!.x} ${points[0]!.y}`;
  let d = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i]!;
    const p1 = points[i + 1]!;
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function ReportCharts({
  series,
  canViewFinancialSummary,
}: {
  series: ReportDailyPoint[];
  canViewFinancialSummary: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const [revenueMode, setRevenueMode] = useState<RevenueChartMode>('dp_settlement');
  const [occupancyMode, setOccupancyMode] = useState<OccupancyChartMode>('percent');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  if (series.length === 0) {
    return null;
  }

  const safeIndex =
    selectedIndex !== null && selectedIndex >= 0 && selectedIndex < series.length
      ? selectedIndex
      : defaultFocusIndex(series);
  const activePoint = series[safeIndex]!;

  // Ukuran sedang (2 kolom bersebelahan), tetapi viewBox proporsional (~1:1) agar teks 12px terbaca tajam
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

  // Kalkulasi pendapatan
  const maxRevenueRaw = Math.max(...series.map((p) => p.revenue), 0);
  const maxRevenue = maxRevenueRaw > 0 ? Math.ceil(maxRevenueRaw * 1.15) : 500_000;
  const avgRevenue = series.reduce((sum, p) => sum + p.revenue, 0) / Math.max(series.length, 1);
  const avgRevenueY = baseY - (avgRevenue / maxRevenue) * plotHeight;

  // Kalkulasi okupansi & jam
  const maxAvailableHours = Math.max(
    ...series.map((p) => Math.max(p.availableOperatingHours, p.bookedHours)),
    1,
  );
  const avgOccupancy =
    series.reduce((sum, p) => sum + p.occupancyPercent, 0) / Math.max(series.length, 1);
  const avgOccupancyY = baseY - (Math.min(avgOccupancy, 100) / 100) * plotHeight;

  const occupancyPoints = series.map((pt, idx) => {
    const cx = padLeft + idx * slotWidth + slotWidth / 2;
    const pct = Math.max(0, Math.min(100, pt.occupancyPercent));
    const cy = baseY - (pct / 100) * plotHeight;
    return { x: cx, y: cy, pt, idx };
  });

  const smoothLinePath = buildSmoothLinePath(occupancyPoints);
  const smoothAreaPath =
    occupancyPoints.length > 0
      ? `${smoothLinePath} L ${occupancyPoints[occupancyPoints.length - 1]!.x} ${baseY} L ${occupancyPoints[0]!.x} ${baseY} Z`
      : '';

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {canViewFinancialSummary ? (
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
                    Arahkan kursor atau ketuk batang untuk rincian harian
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
                  onClick={() => setRevenueMode('dp_settlement')}
                  className={cn(
                    'rounded-lg px-2.5 py-1 transition-all',
                    revenueMode === 'dp_settlement'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900',
                  )}
                >
                  DP vs Pelunasan
                </button>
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
                  Online vs Tunai
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                {revenueMode === 'dp_settlement' ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                      <span className="size-2.5 rounded-full bg-blue-600" /> Uang Muka (DP)
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                      <span className="size-2.5 rounded-full bg-emerald-500" /> Pelunasan
                    </span>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                      <span className="size-2.5 rounded-full bg-indigo-600" /> Transfer &amp; Online
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                      <span className="size-2.5 rounded-full bg-amber-500" /> Tunai di Kasir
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
                  <stop offset="0%" stopColor="#6366f1" />
                  <stop offset="100%" stopColor="#4338ca" />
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

                const bottomVal =
                  revenueMode === 'dp_settlement' ? point.dpAmount : point.onlineAmount;
                const topVal =
                  revenueMode === 'dp_settlement' ? point.settlementAmount : point.cashAmount;
                const totalPart = Math.max(bottomVal + topVal, point.revenue);

                const totalH =
                  totalPart > 0
                    ? Math.max(4, Math.round((totalPart / maxRevenue) * plotHeight))
                    : 0;
                const bottomH = totalPart > 0 ? Math.round((bottomVal / totalPart) * totalH) : 0;
                const topH = Math.max(0, totalH - bottomH);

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
                        rx={topH > 0 ? 2 : 4}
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
                        initial={{ height: 0, y: baseY - bottomH }}
                        animate={{ height: topH, y: baseY - bottomH - topH }}
                        transition={{ duration: 0.35, delay: Math.min(idx * 0.015 + 0.05, 0.3) }}
                        opacity={isSelected ? 1 : 0.9}
                      />
                    ) : null}
                    {isSelected && totalH > 0 ? (
                      <rect
                        x={x - 1.5}
                        y={baseY - bottomH - topH - 1.5}
                        width={barWidth + 3}
                        height={bottomH + topH + 3}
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
                Total: {formatIdr(activePoint.revenue)}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-700">
              <span>DP: {formatIdr(activePoint.dpAmount)}</span>
              <span>Pelunasan: {formatIdr(activePoint.settlementAmount)}</span>
              <span>Transfer/Online: {formatIdr(activePoint.onlineAmount)}</span>
              <span>Tunai: {formatIdr(activePoint.cashAmount)}</span>
              <span className="font-bold text-blue-700">{activePoint.bookingCount} booking</span>
            </div>
          </div>
        </motion.div>
      ) : null}

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.06 }}
        className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm flex flex-col justify-between gap-4"
      >
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-xs">
                <Activity className="size-4" />
              </span>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Grafik Okupansi Lapangan
                </h2>
                <p className="text-xs text-slate-500">
                  Persentase keterisian jam buka dan total jam terpakai
                </p>
              </div>
            </div>

            <div
              role="group"
              aria-label="Mode tampilan grafik okupansi"
              className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-bold"
            >
              <button
                type="button"
                onClick={() => setOccupancyMode('percent')}
                className={cn(
                  'rounded-lg px-2.5 py-1 transition-all',
                  occupancyMode === 'percent'
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                Okupansi (%)
              </button>
              <button
                type="button"
                onClick={() => setOccupancyMode('hours')}
                className={cn(
                  'rounded-lg px-2.5 py-1 transition-all',
                  occupancyMode === 'hours'
                    ? 'bg-white text-sky-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                Jam Terisi
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-3">
              {occupancyMode === 'percent' ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <span className="size-2.5 rounded-full bg-sky-500" /> Okupansi Harian (%)
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                    <span className="size-2.5 rounded-full bg-sky-600" /> Jam Terisi
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                    <span className="size-2.5 rounded-full bg-slate-200" /> Kapasitas Buka
                  </span>
                </>
              )}
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-800">
              Rata-rata: {avgOccupancy.toFixed(1)}%
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="h-52 sm:h-56 w-full min-w-[440px]"
            role="img"
            aria-label="Grafik okupansi dan jam terpakai lapangan"
          >
            <defs>
              <linearGradient id={`occArea-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id={`hoursBar-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#0284c7" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = baseY - plotHeight * ratio;
              const label =
                occupancyMode === 'percent'
                  ? `${Math.round(ratio * 100)}%`
                  : `${Math.round(maxAvailableHours * ratio)} jam`;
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
                    {label}
                  </text>
                </g>
              );
            })}

            {occupancyMode === 'percent' ? (
              <>
                {avgOccupancy > 0 ? (
                  <line
                    x1={padLeft}
                    y1={avgOccupancyY}
                    x2={chartWidth - padRight}
                    y2={avgOccupancyY}
                    stroke="#0284c7"
                    strokeOpacity="0.45"
                    strokeDasharray="5 3"
                    strokeWidth="1.25"
                  />
                ) : null}

                {occupancyPoints.length > 1 ? (
                  <>
                    <path d={smoothAreaPath} fill={`url(#occArea-${uid})`} />
                    <path
                      d={smoothLinePath}
                      fill="none"
                      stroke="#0284c7"
                      strokeWidth="2.75"
                      strokeLinecap="round"
                    />
                  </>
                ) : null}

                {occupancyPoints.map(({ x, y, pt, idx }) => {
                  const slotX = padLeft + idx * slotWidth;
                  const isSelected = idx === safeIndex;
                  return (
                    <g
                      key={pt.date}
                      role="button"
                      tabIndex={0}
                      aria-label={`${formatIsoDayFull(pt.date)}: Okupansi ${pt.occupancyPercent}%`}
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
                        fill="transparent"
                      />
                      {isSelected ? (
                        <line
                          x1={x}
                          y1={padTop}
                          x2={x}
                          y2={baseY}
                          stroke="#38bdf8"
                          strokeDasharray="3 3"
                          strokeWidth="1.5"
                        />
                      ) : null}
                      <circle
                        cx={x}
                        cy={y}
                        r={isSelected ? 6 : pt.occupancyPercent > 0 ? 4 : 2.5}
                        fill={
                          isSelected ? '#0369a1' : pt.occupancyPercent > 0 ? '#0ea5e9' : '#64748b'
                        }
                        className="stroke-white dark:stroke-slate-900"
                        strokeWidth={isSelected ? 2 : 1.5}
                      />
                      {shouldShowAxisLabel(idx, series.length) || isSelected ? (
                        <text
                          x={x}
                          y={baseY + 20}
                          textAnchor="middle"
                          fontSize="12"
                          fontWeight={isSelected ? '800' : '600'}
                          className={
                            isSelected
                              ? 'fill-sky-700 dark:fill-sky-300'
                              : 'fill-slate-600 dark:fill-slate-400'
                          }
                        >
                          {formatIsoDayShort(pt.date)}
                        </text>
                      ) : null}
                    </g>
                  );
                })}
              </>
            ) : (
              series.map((point, idx) => {
                const slotX = padLeft + idx * slotWidth;
                const x = slotX + (slotWidth - barWidth) / 2;
                const isSelected = idx === safeIndex;
                const capH = Math.max(
                  0,
                  Math.round((point.availableOperatingHours / maxAvailableHours) * plotHeight),
                );
                const bookedH = Math.max(
                  point.bookedHours > 0 ? 4 : 0,
                  Math.round((point.bookedHours / maxAvailableHours) * plotHeight),
                );
                return (
                  <g
                    key={point.date}
                    role="button"
                    tabIndex={0}
                    aria-label={`${formatIsoDayFull(point.date)}: ${point.bookedHours} dari ${point.availableOperatingHours} jam`}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => setSelectedIndex(idx)}
                    onFocus={() => setSelectedIndex(idx)}
                    className="cursor-pointer outline-none"
                  >
                    {capH > 0 ? (
                      <rect
                        x={x}
                        y={baseY - capH}
                        width={barWidth}
                        height={capH}
                        rx={4}
                        className={
                          isSelected
                            ? 'fill-sky-100 dark:fill-sky-900/50'
                            : 'fill-slate-100 dark:fill-slate-800'
                        }
                      />
                    ) : null}
                    {bookedH > 0 ? (
                      <motion.rect
                        x={x}
                        width={barWidth}
                        rx={4}
                        fill={`url(#hoursBar-${uid})`}
                        initial={{ height: 0, y: baseY }}
                        animate={{ height: bookedH, y: baseY - bookedH }}
                        transition={{ duration: 0.35, delay: Math.min(idx * 0.015, 0.25) }}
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
                            ? 'fill-sky-700 dark:fill-sky-300'
                            : 'fill-slate-600 dark:fill-slate-400'
                        }
                      >
                        {formatIsoDayShort(point.date)}
                      </text>
                    ) : null}
                  </g>
                );
              })
            )}
          </svg>
        </div>

        <div className="rounded-xl border border-sky-100 bg-gradient-to-r from-slate-50 to-sky-50/70 px-3.5 py-2.5 text-xs dark:border-sky-500/30 dark:from-slate-900 dark:to-sky-950/50 sm:text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-900">
              <CalendarClock className="size-4 text-sky-600" />
              {formatIsoDayFull(activePoint.date)}
            </span>
            <span className="font-black text-sky-700">
              Okupansi: {activePoint.occupancyPercent}%
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-700">
            <span>
              Jam Terisi: <strong className="text-slate-900">{activePoint.bookedHours} jam</strong>{' '}
              dari {activePoint.availableOperatingHours} jam buka
            </span>
            <span className="font-bold text-blue-700">{activePoint.bookingCount} booking</span>
          </div>
        </div>
      </motion.div>
    </div>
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
}: {
  bookings: ReportBookingRow[];
  payments: ReportPaymentRow[];
  dailySeries: ReportDailyPoint[];
  periodLabel: string;
}) {
  const effectiveBookings = bookings.filter(
    (b) => b.status !== 'CANCELLED' && b.status !== 'EXPIRED',
  );
  const onlineBookings = effectiveBookings.filter((b) => b.source === 'online');
  const walkinBookings = effectiveBookings.filter((b) => b.source === 'offline');

  const onlineBookingValue = onlineBookings.reduce((sum, b) => sum + b.totalAmount, 0);
  const walkinBookingValue = walkinBookings.reduce((sum, b) => sum + b.totalAmount, 0);

  const completedBookings = bookings.filter((b) => b.status === 'COMPLETED');
  const checkedInBookings = bookings.filter((b) => b.status === 'CHECKED_IN');
  const confirmedBookings = bookings.filter((b) => b.status === 'CONFIRMED');
  const otherStatusBookings = bookings.filter(
    (b) =>
      b.status === 'PENDING_PAYMENT' ||
      b.status === 'CANCELLED' ||
      b.status === 'EXPIRED' ||
      b.status === 'NO_SHOW',
  );

  const paidPayments = payments.filter((p) => p.status === 'PAID');
  const isCashierNonCashProvider = (provider: string | null) =>
    provider === 'manual_transfer_kasir' || provider === 'qris_kasir';

  const onlineGatewayPayments = paidPayments.filter(
    (p) => p.method === 'online' && !isCashierNonCashProvider(p.provider),
  );
  const qrisCashierPayments = paidPayments.filter(
    (p) => p.method === 'online' && isCashierNonCashProvider(p.provider),
  );
  const cashPayments = paidPayments.filter((p) => p.method === 'cash');

  const onlineGatewaySum = onlineGatewayPayments.reduce((sum, p) => sum + p.amount, 0);
  const qrisCashierSum = qrisCashierPayments.reduce((sum, p) => sum + p.amount, 0);
  const cashSum = cashPayments.reduce((sum, p) => sum + p.amount, 0);
  const totalRevenue = onlineGatewaySum + qrisCashierSum + cashSum;

  const dpPayments = paidPayments.filter((p) => p.type === 'DP');
  const settlementPayments = paidPayments.filter((p) => p.type === 'PELUNASAN');
  const dpSum = dpPayments.reduce((sum, p) => sum + p.amount, 0);
  const settlementSum = settlementPayments.reduce((sum, p) => sum + p.amount, 0);
  const unpaidBookings = effectiveBookings.filter((b) => b.remainingAmount > 0);
  const unpaidRemainingSum = unpaidBookings.reduce((sum, b) => sum + b.remainingAmount, 0);
  const totalBillingMix = dpSum + settlementSum + unpaidRemainingSum;

  const peakDay =
    dailySeries.length > 0
      ? dailySeries.reduce(
          (best, cur) => (cur.revenue > best.revenue ? cur : best),
          dailySeries[0]!,
        )
      : null;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <InteractiveDonutCard
        title="Sumber Pemesanan Pelanggan"
        subtitle="Proporsi booking mandiri via website vs pemesanan langsung di lokasi"
        icon={<Globe className="size-4 text-blue-600" />}
        centerValue={`${effectiveBookings.length} Booking`}
        centerLabel="Efektif"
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
              )} sebesar ${formatIdr(peakDay.revenue)} (okupansi ${peakDay.occupancyPercent}%).`
            : `Belum ada puncak transaksi tercatat pada periode ${periodLabel}.`
        }
      />

      <InteractiveDonutCard
        title="Komposisi Kanal Pembayaran"
        subtitle="Distribusi dana masuk per metode bayar (lunas terverifikasi)"
        icon={<CreditCard className="size-4 text-emerald-600" />}
        centerValue={formatCompactIdr(totalRevenue)}
        centerLabel="Total Masuk"
        valueUnit="rupiah"
        segments={[
          {
            id: 'gateway',
            label: 'Transfer Manual / Online (Website)',
            value: onlineGatewaySum,
            amount: onlineGatewaySum,
            color: '#4f46e5',
            dotClass: 'bg-indigo-600',
          },
          {
            id: 'qris_kasir',
            label: 'Transfer / Non-Tunai Kasir',
            value: qrisCashierSum,
            amount: qrisCashierSum,
            color: '#0ea5e9',
            dotClass: 'bg-sky-500',
          },
          {
            id: 'cash',
            label: 'Tunai di Kasir',
            value: cashSum,
            amount: cashSum,
            color: '#10b981',
            dotClass: 'bg-emerald-500',
          },
        ]}
        footerNote={`Total ${paidPayments.length} transaksi pembayaran masuk pada periode ${periodLabel}.`}
      />

      <InteractiveDonutCard
        title="Status Pemesanan & Kehadiran"
        subtitle="Distribusi status seluruh booking yang tercatat pada periode ini"
        icon={<CheckCircle2 className="size-4 text-sky-600" />}
        centerValue={`${bookings.length} Booking`}
        centerLabel="Total Periode"
        valueUnit="booking"
        segments={[
          {
            id: 'completed',
            label: 'Pertandingan Selesai',
            value: completedBookings.length,
            amount: completedBookings.reduce((sum, b) => sum + b.paidAmount, 0),
            color: '#64748b',
            dotClass: 'bg-slate-500',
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
            label: 'Pending / Batal / Tidak Hadir',
            value: otherStatusBookings.length,
            amount: otherStatusBookings.reduce((sum, b) => sum + b.paidAmount, 0),
            color: '#f59e0b',
            dotClass: 'bg-amber-500',
          },
        ]}
        footerNote={`Total ${effectiveBookings.length} booking aktif/terlaksana dari ${bookings.length} catatan periode ${periodLabel}.`}
      />

      <InteractiveDonutCard
        title="Proporsi DP, Pelunasan & Sisa Tagihan"
        subtitle="Transparansi dana diterima (DP & Lunas) vs sisa piutang berjalan"
        icon={<Wallet className="size-4 text-amber-600" />}
        centerValue={formatCompactIdr(totalBillingMix)}
        centerLabel="Total Siklus"
        valueUnit="rupiah"
        segments={[
          {
            id: 'dp',
            label: 'Uang Muka (DP) Masuk',
            value: dpSum,
            amount: dpSum,
            color: '#2563eb',
            dotClass: 'bg-blue-600',
          },
          {
            id: 'settlement',
            label: 'Pelunasan Masuk',
            value: settlementSum,
            amount: settlementSum,
            color: '#10b981',
            dotClass: 'bg-emerald-500',
          },
          {
            id: 'remaining',
            label: 'Sisa Tagihan Belum Lunas',
            value: unpaidRemainingSum,
            amount: unpaidRemainingSum,
            color: '#f59e0b',
            dotClass: 'bg-amber-500',
          },
        ]}
        footerNote={
          unpaidBookings.length > 0
            ? `${unpaidBookings.length} booking aktif masih memiliki sisa tagihan senilai ${formatIdr(unpaidRemainingSum)}.`
            : `Seluruh booking aktif periode ${periodLabel} sudah lunas tanpa sisa tagihan.`
        }
      />
    </div>
  );
}
