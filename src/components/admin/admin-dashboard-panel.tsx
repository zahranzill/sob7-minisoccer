'use client';

import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  Plus,
  Printer,
  Search,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { formatIdr, formatJakartaDateTime, formatJakartaTimeRange } from '@/lib/format';
import { formatRefereeDisplayLabel, getBookingSourceLabel, isNoRefereeValue } from '@/lib/labels';
import {
  checkInBookingAction,
  recordCashPaymentAction,
  type AdminActionState,
} from '@/modules/admin/actions';
import type { AdminBookingItem, AdminDashboardSummary } from '@/modules/admin/booking-service';
import type { FieldAndRefereeOverview } from '@/modules/admin/operations-service';
import { ThermalReceiptDialog } from '@/components/admin/thermal-receipt-dialog';
import { QrisDynamicCard } from '@/components/payment/qris-dynamic-card';
import { FieldOperationsCompactStrip } from './field-maintenance-referee-panel';
import { RefereeNameField } from './referee-name-field';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { BookingStatusBadge, PaymentStatusBadge } from '@/components/ui/status-badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type TodayFilter = 'all' | 'ready' | 'checked_in' | 'unpaid' | 'pending' | 'completed';

interface StatusRingSegment {
  id: string;
  label: string;
  count: number;
  color: string;
  dotClass: string;
}

function getBookingDurationHours(booking: AdminBookingItem): number {
  const start = new Date(booking.startAt).getTime();
  const end = new Date(booking.endAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 0;
  return Math.round(((end - start) / 3_600_000) * 10) / 10;
}

function getTimelineStripeClass(status: AdminBookingItem['status']): string {
  switch (status) {
    case 'CHECKED_IN':
      return 'border-l-4 border-l-emerald-500 bg-emerald-50/40 border-emerald-200/80';
    case 'CONFIRMED':
      return 'border-l-4 border-l-blue-600 bg-blue-50/40 border-blue-200/80';
    case 'PENDING_PAYMENT':
      return 'border-l-4 border-l-amber-500 bg-amber-50/40 border-amber-200/80';
    case 'COMPLETED':
      return 'border-l-4 border-l-slate-700 bg-slate-50/70 border-slate-200';
    default:
      return 'border-l-4 border-l-slate-300 bg-slate-50/50 border-slate-200 opacity-75';
  }
}

export function AdminDashboardPanel({
  summary,
  operationsOverview,
  refereeSuggestions = [],
}: {
  summary: AdminDashboardSummary;
  operationsOverview?: FieldAndRefereeOverview;
  refereeSuggestions?: string[];
}) {
  const router = useRouter();
  const [cashTarget, setCashTarget] = useState<AdminBookingItem | null>(null);
  const [cashAmount, setCashAmount] = useState('');
  const [cashMethod, setCashMethod] = useState<'cash' | 'transfer' | 'qris'>('cash');
  const [autoPrintAfterCash, setAutoPrintAfterCash] = useState(true);
  const autoPrintRef = useRef(true);
  const handledStatesRef = useRef(new WeakSet<AdminActionState>());
  const lastCashTargetRef = useRef<AdminBookingItem | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<{
    booking: AdminBookingItem;
    justPaidMessage?: string | null;
  } | null>(null);
  const [checkInTarget, setCheckInTarget] = useState<AdminBookingItem | null>(null);
  const [checkInReferee, setCheckInReferee] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<TodayFilter>('all');
  const [hoveredSegId, setHoveredSegId] = useState<string | null>(null);

  const [cashState, cashAction, isCashPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(recordCashPaymentAction, undefined);

  const [checkInState, checkInAction, isCheckInPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(checkInBookingAction, undefined);

  useEffect(() => {
    if (cashTarget) {
      lastCashTargetRef.current = cashTarget;
    }
  }, [cashTarget]);

  useEffect(() => {
    if (cashState && !handledStatesRef.current.has(cashState)) {
      handledStatesRef.current.add(cashState);
      if (cashState.ok && cashState.message) {
        toast.success(cashState.message);
        const settledBooking = cashState.updatedBooking ?? lastCashTargetRef.current;
        const shouldOpenReceipt = Boolean(autoPrintRef.current && settledBooking);
        const justPaidMessage = cashState.message ?? null;
        queueMicrotask(() => {
          setCashTarget(null);
          if (shouldOpenReceipt && settledBooking) {
            setReceiptTarget({
              booking: settledBooking,
              justPaidMessage,
            });
          }
          router.refresh();
        });
      } else if (!cashState.ok && cashState.error) {
        toast.error(cashState.error);
      }
    }
  }, [cashState, router]);

  useEffect(() => {
    if (checkInState && !handledStatesRef.current.has(checkInState)) {
      handledStatesRef.current.add(checkInState);
      if (checkInState.ok && checkInState.message) {
        toast.success(checkInState.message);
        queueMicrotask(() => {
          setCheckInTarget(null);
          router.refresh();
        });
      } else if (!checkInState.ok && checkInState.error) {
        toast.error(checkInState.error);
      }
    }
  }, [checkInState, router]);

  const { metrics, todayBookings, settlementWarnings } = summary;

  const stats = useMemo(() => {
    const active = todayBookings.filter((b) => b.status !== 'CANCELLED' && b.status !== 'EXPIRED');
    const confirmed = active.filter((b) => b.status === 'CONFIRMED').length;
    const checkedIn = active.filter((b) => b.status === 'CHECKED_IN').length;
    const completed = active.filter((b) => b.status === 'COMPLETED').length;
    const pending = active.filter((b) => b.status === 'PENDING_PAYMENT').length;
    const closedOrNoShow = todayBookings.filter((b) => b.status === 'NO_SHOW').length;

    const unpaidTodayCount = active.filter((b) => b.remainingAmount > 0).length;
    const onlineCount = active.filter((b) => b.source === 'online').length;
    const walkinCount = active.filter((b) => b.source === 'offline').length;
    const bookedHours = active.reduce((sum, b) => sum + getBookingDurationHours(b), 0);
    const totalActiveValue = active.reduce((sum, b) => sum + b.totalAmount, 0);
    const totalActivePaid = active.reduce((sum, b) => sum + b.paidAmount, 0);
    const collectionRate =
      totalActiveValue > 0
        ? Math.min(100, Math.round((totalActivePaid / totalActiveValue) * 100))
        : 0;

    return {
      active,
      confirmed,
      checkedIn,
      completed,
      pending,
      closedOrNoShow,
      unpaidTodayCount,
      onlineCount,
      walkinCount,
      bookedHours,
      collectionRate,
    };
  }, [todayBookings]);

  const statusSegments: StatusRingSegment[] = useMemo(
    () => [
      {
        id: 'CONFIRMED',
        label: 'Siap Check-in',
        count: stats.confirmed,
        color: '#2563eb',
        dotClass: 'bg-blue-600',
      },
      {
        id: 'CHECKED_IN',
        label: 'Sedang Main (Check-in)',
        count: stats.checkedIn,
        color: '#10b981',
        dotClass: 'bg-emerald-500',
      },
      {
        id: 'COMPLETED',
        label: 'Selesai',
        count: stats.completed,
        color: '#0f172a',
        dotClass: 'bg-slate-900',
      },
      {
        id: 'PENDING_PAYMENT',
        label: 'Menunggu DP',
        count: stats.pending,
        color: '#f59e0b',
        dotClass: 'bg-amber-500',
      },
      {
        id: 'CLOSED',
        label: 'Tidak Hadir',
        count: stats.closedOrNoShow,
        color: '#94a3b8',
        dotClass: 'bg-slate-400',
      },
    ],
    [stats],
  );

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return todayBookings.filter((b) => {
      if (activeFilter === 'ready' && b.status !== 'CONFIRMED') return false;
      if (activeFilter === 'checked_in' && b.status !== 'CHECKED_IN') return false;
      if (activeFilter === 'completed' && b.status !== 'COMPLETED') return false;
      if (activeFilter === 'pending' && b.status !== 'PENDING_PAYMENT') return false;
      if (
        activeFilter === 'unpaid' &&
        !(
          b.remainingAmount > 0 &&
          b.status !== 'CANCELLED' &&
          b.status !== 'EXPIRED' &&
          b.status !== 'NO_SHOW'
        )
      ) {
        return false;
      }

      if (q) {
        const hay = `${b.code} ${b.customerName} ${b.customerPhone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [todayBookings, activeFilter, searchQuery]);

  // SVG Donut math untuk status hari ini
  const ringTotal = statusSegments.reduce((sum, s) => sum + s.count, 0);
  const ringSize = 148;
  const ringStroke = 20;
  const ringRadius = (ringSize - ringStroke) / 2;
  const ringCirc = 2 * Math.PI * ringRadius;
  const activeSeg = statusSegments.find((s) => s.id === hoveredSegId) ?? null;

  return (
    <div className="space-y-6">
      {/* Row 1: 4 Scoreboard KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.03 }}
          className="rounded-2xl border border-blue-100 border-t-4 border-t-blue-600 bg-white p-5 shadow-sm transition-all hover:border-blue-200 hover:shadow-md"
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Booking Hari Ini</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <CalendarDays className="size-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <p className="font-display text-3xl font-black text-slate-900">
              {metrics.todayBookingCount}
            </p>
            <span className="text-xs font-semibold text-blue-700">({stats.bookedHours} jam)</span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-semibold">
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
              Check-in: {stats.checkedIn}
            </span>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-blue-700">
              Siap: {stats.confirmed}
            </span>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">
              Pending: {stats.pending}
            </span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          style={metrics.nextBooking ? { backgroundColor: '#020817' } : undefined}
          className={cn(
            'relative overflow-hidden rounded-2xl p-5 shadow-sm transition-all',
            metrics.nextBooking
              ? 'border border-blue-800 bg-gradient-to-br from-[#020817] via-[#0a1d56] to-[#1d4ed8] text-white shadow-blue-950/15'
              : 'border border-blue-100 border-t-4 border-t-sky-500 bg-white',
          )}
        >
          <div className="relative z-10">
            <div
              className={cn(
                'flex items-center justify-between text-xs font-bold uppercase tracking-wider',
                metrics.nextBooking ? 'text-sky-200' : 'text-slate-500',
              )}
            >
              <span>Jadwal Berikutnya</span>
              <span
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-xl',
                  metrics.nextBooking ? 'bg-white/15 text-sky-200' : 'bg-sky-50 text-sky-600',
                )}
              >
                <Clock className="size-4" />
              </span>
            </div>
            {metrics.nextBooking ? (
              <div className="mt-2 space-y-1.5">
                <p className="font-display text-lg font-black text-white">
                  {formatJakartaTimeRange(metrics.nextBooking.startAt, metrics.nextBooking.endAt)}
                </p>
                <p className="truncate text-xs text-blue-100">
                  <Link
                    href={`/admin/booking/${encodeURIComponent(metrics.nextBooking.code)}`}
                    className="font-mono font-black text-emerald-300 underline-offset-2 hover:underline"
                  >
                    {metrics.nextBooking.code}
                  </Link>{' '}
                  · {metrics.nextBooking.customerName}
                </p>
                <div className="flex items-center justify-between pt-1 text-[11px]">
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-semibold text-sky-100">
                    {metrics.nextBooking.remainingAmount > 0
                      ? `Sisa ${formatIdr(metrics.nextBooking.remainingAmount)}`
                      : 'Sudah Lunas'}
                  </span>
                  <Link
                    href={`/admin/booking/${encodeURIComponent(metrics.nextBooking.code)}`}
                    className="inline-flex items-center gap-1 font-bold text-white hover:text-emerald-300"
                  >
                    Buka <ArrowRight className="size-3" />
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-2.5 text-lg font-bold text-slate-500">Belum Ada</p>
                <p className="mt-1 text-xs text-slate-400">Belum ada jadwal aktif berikutnya</p>
              </>
            )}
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.13 }}
          className="rounded-2xl border border-amber-200 border-t-4 border-t-amber-500 bg-white p-5 shadow-sm transition-all hover:border-amber-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Sisa Tagihan Belum Lunas</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <CreditCard className="size-4" />
            </span>
          </div>
          <p className="mt-2.5 font-display text-2xl font-black text-amber-700 sm:text-3xl">
            {formatIdr(metrics.unpaidRemainingTotal)}
          </p>
          <p className="mt-2 text-xs font-medium text-slate-600">
            {stats.unpaidTodayCount > 0
              ? `${stats.unpaidTodayCount} booking hari ini masih perlu pelunasan`
              : 'Semua booking hari ini sudah beres tagihannya'}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18 }}
          className="rounded-2xl border border-emerald-200 border-t-4 border-t-emerald-500 bg-white p-5 shadow-sm transition-all hover:border-emerald-300 hover:shadow-md"
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Pendapatan Hari Ini</span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Wallet className="size-4" />
            </span>
          </div>
          <p className="mt-2.5 font-display text-2xl font-black text-emerald-700 sm:text-3xl">
            {formatIdr(metrics.todayRevenueTotal)}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
            <span>Tanggal {summary.todayDate}</span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
              {stats.collectionRate}% terkumpul
            </span>
          </div>
        </motion.div>
      </div>

      {/* Row 2: Matchday Visual Ring & Today's Schedule Strip */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Circle Diagram: Status & Sumber Booking Hari Ini */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.08 }}
          className="flex flex-col justify-between gap-4 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm lg:col-span-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Activity className="size-4" />
              </span>
              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900">
                  Komposisi Status Hari Ini
                </h2>
                <p className="text-xs text-slate-500">
                  Proporsi booking aktif, check-in, dan menunggu DP
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold">
              <span className="rounded-full bg-blue-50 px-2.5 py-1 text-blue-700">
                Online: {stats.onlineCount}
              </span>
              <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">
                Di Tempat: {stats.walkinCount}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-center gap-5 sm:flex-row">
            <div className="relative shrink-0">
              <svg
                width={ringSize}
                height={ringSize}
                viewBox={`0 0 ${ringSize} ${ringSize}`}
                role="img"
                aria-label="Diagram lingkaran status booking hari ini"
                className="-rotate-90"
              >
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={ringRadius}
                  fill="none"
                  stroke="#f1f5f9"
                  strokeWidth={ringStroke}
                />
                {ringTotal > 0
                  ? (() => {
                      let offset = 0;
                      return statusSegments.map((seg) => {
                        if (seg.count <= 0) return null;
                        const segLen = (seg.count / ringTotal) * ringCirc;
                        const dashOffset = -offset;
                        offset += segLen;
                        const active = hoveredSegId === seg.id;
                        return (
                          <circle
                            key={seg.id}
                            cx={ringSize / 2}
                            cy={ringSize / 2}
                            r={ringRadius}
                            fill="none"
                            stroke={seg.color}
                            strokeWidth={active ? ringStroke + 4 : ringStroke}
                            strokeDasharray={`${segLen} ${ringCirc}`}
                            strokeDashoffset={dashOffset}
                            strokeLinecap="butt"
                            onMouseEnter={() => setHoveredSegId(seg.id)}
                            onMouseLeave={() => setHoveredSegId(null)}
                            onClick={() =>
                              setHoveredSegId((prev) => (prev === seg.id ? null : seg.id))
                            }
                            className="cursor-pointer transition-all duration-200"
                          />
                        );
                      });
                    })()
                  : null}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
                <span className="font-display text-xl font-black text-slate-900">
                  {activeSeg ? activeSeg.count : ringTotal}
                </span>
                <span className="max-w-[96px] truncate text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {activeSeg ? activeSeg.label : 'Total Hari Ini'}
                </span>
              </div>
            </div>

            <div className="w-full flex-1 space-y-1.5">
              {statusSegments.map((seg) => {
                const pct = ringTotal > 0 ? Math.round((seg.count / ringTotal) * 100) : 0;
                const active = hoveredSegId === seg.id;
                return (
                  <button
                    key={seg.id}
                    type="button"
                    onMouseEnter={() => setHoveredSegId(seg.id)}
                    onMouseLeave={() => setHoveredSegId(null)}
                    onClick={() => setHoveredSegId((prev) => (prev === seg.id ? null : seg.id))}
                    className={cn(
                      'flex w-full items-center justify-between rounded-xl border px-3 py-1.5 text-left text-xs transition-all',
                      active
                        ? 'border-blue-300 bg-blue-50/70 font-bold shadow-2xs'
                        : 'border-slate-100 bg-slate-50/70 hover:border-slate-200',
                    )}
                  >
                    <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
                      <span className={cn('size-2.5 shrink-0 rounded-full', seg.dotClass)} />
                      <span className="truncate">{seg.label}</span>
                    </span>
                    <span className="ml-2 shrink-0 font-mono font-black text-slate-900">
                      {seg.count} ({pct}%)
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </motion.div>

        {/* Papan Timeline Lapangan Hari Ini */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.14 }}
          className="flex flex-col justify-between gap-4 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Trophy className="size-4" />
              </span>
              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900">
                  Timeline Matchday Hari Ini
                </h2>
                <p className="text-xs text-slate-500">
                  Urutan jadwal main lapangan &amp; progres pelunasan setiap tim
                </p>
              </div>
            </div>
            <Link
              href="/admin/jadwal"
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className: 'rounded-xl text-xs font-semibold',
              })}
            >
              Kalender Penuh
            </Link>
          </div>

          {stats.active.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
              <Users className="size-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                Belum ada sesi aktif hari ini
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Tambahkan booking di tempat jika ada tim datang langsung ke lokasi.
              </p>
            </div>
          ) : (
            <div className="grid max-h-[245px] gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {stats.active.map((b) => {
                const paidPct =
                  b.totalAmount > 0
                    ? Math.min(100, Math.round((b.paidAmount / b.totalAmount) * 100))
                    : 0;
                return (
                  <Link
                    key={b.id}
                    href={`/admin/booking/${encodeURIComponent(b.code)}`}
                    className={cn(
                      'group flex flex-col justify-between gap-2 rounded-xl border p-3 transition-all hover:-translate-y-0.5 hover:shadow-sm',
                      getTimelineStripeClass(b.status),
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-black text-slate-900">
                        {formatJakartaTimeRange(b.startAt, b.endAt)}
                      </span>
                      <BookingStatusBadge status={b.status} />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 group-hover:text-blue-700">
                          {b.customerName}
                        </p>
                        <p className="font-mono text-[11px] font-semibold text-blue-700">
                          {b.code} · {getBookingSourceLabel(b.source)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold',
                          b.remainingAmount > 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800',
                        )}
                      >
                        {b.remainingAmount > 0 ? `Sisa ${formatIdr(b.remainingAmount)}` : 'Lunas'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          paidPct >= 100 ? 'bg-emerald-500' : 'bg-blue-600',
                        )}
                        style={{ width: `${paidPct}%` }}
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </motion.div>
      </div>

      {settlementWarnings.length > 0 ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-xs sm:p-5">
          <div className="flex items-center gap-2 text-amber-950">
            <AlertTriangle className="size-5 shrink-0 text-amber-600" />
            <h2 className="text-sm font-bold sm:text-base">
              Pengingat Pelunasan DP ({settlementWarnings.length} Jadwal)
            </h2>
          </div>
          <div className="mt-3 space-y-2">
            {settlementWarnings.map((w) => (
              <div
                key={w.booking.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white px-4 py-3 text-sm"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">{w.booking.code}</span>
                    <Badge variant={w.overdue ? 'destructive' : 'outline'}>
                      {w.overdue ? 'Melewati Batas Pelunasan' : 'Mendekati Batas Pelunasan'}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {w.booking.customerName} ({w.booking.customerPhone}) · Jadwal:{' '}
                    {formatJakartaTimeRange(w.booking.startAt, w.booking.endAt)} · Batas lunas:{' '}
                    {formatJakartaDateTime(w.deadlineAt)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-amber-800">
                    Sisa {formatIdr(w.booking.remainingAmount)}
                  </span>
                  <Link
                    href={`/admin/booking/${encodeURIComponent(w.booking.code)}`}
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    Tindak Lanjuti
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {operationsOverview ? (
        <FieldOperationsCompactStrip overview={operationsOverview} role="admin" />
      ) : null}

      {/* Row 4: Daftar Lengkap Booking Hari Ini (Filter + Pencarian + Progress + Mobile Cards) */}
      <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold text-slate-900">
                Jadwal Booking Hari Ini
              </h2>
              <p className="text-xs text-slate-500">
                Konfirmasi kedatangan pemain (check-in) atau catat pelunasan tunai / transfer bank
                manual di loket kasir.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/admin/booking/baru" className={buttonVariants({ size: 'sm' })}>
                <Plus className="mr-1.5 size-4" />
                Booking di Tempat
              </Link>
              <Link
                href="/admin/jadwal"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                Kalender Jadwal
              </Link>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `Semua (${todayBookings.length})` },
                  { id: 'ready', label: `Siap Check-in (${stats.confirmed})` },
                  { id: 'checked_in', label: `Check-in (${stats.checkedIn})` },
                  { id: 'unpaid', label: `Belum Lunas (${stats.unpaidTodayCount})` },
                  { id: 'pending', label: `Menunggu DP (${stats.pending})` },
                  { id: 'completed', label: `Selesai (${stats.completed})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id)}
                  className={cn(
                    'rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all',
                    activeFilter === tab.id
                      ? 'border-blue-600 bg-blue-600 text-white shadow-2xs'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kode, nama, no. HP..."
                className="h-9 rounded-xl pl-9 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Jam Main</TableHead>
                <TableHead>Kode &amp; Asal</TableHead>
                <TableHead>Pelanggan</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Pembayaran</TableHead>
                <TableHead className="text-right">Aksi Cepat</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredBookings.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    {todayBookings.length === 0
                      ? 'Belum ada booking untuk hari ini.'
                      : 'Tidak ada booking yang cocok dengan filter / pencarian.'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredBookings.map((b) => {
                  const canCash =
                    b.remainingAmount > 0 &&
                    (b.status === 'PENDING_PAYMENT' ||
                      b.status === 'CONFIRMED' ||
                      b.status === 'CHECKED_IN');
                  const canCheckIn = b.status === 'CONFIRMED';
                  const paidPct =
                    b.totalAmount > 0
                      ? Math.min(100, Math.round((b.paidAmount / b.totalAmount) * 100))
                      : 0;

                  return (
                    <TableRow key={b.id}>
                      <TableCell className="font-mono font-bold whitespace-nowrap text-slate-900">
                        {formatJakartaTimeRange(b.startAt, b.endAt)}
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/admin/booking/${encodeURIComponent(b.code)}`}
                          className="font-mono font-bold text-blue-600 hover:underline"
                        >
                          {b.code}
                        </Link>
                        <p className="text-xs text-slate-400">{getBookingSourceLabel(b.source)}</p>
                      </TableCell>
                      <TableCell>
                        <p className="font-semibold text-slate-900">{b.customerName}</p>
                        <p className="font-mono text-xs text-slate-500">{b.customerPhone}</p>
                        {b.refereeName ? (
                          <p
                            className={cn(
                              'mt-0.5 text-[11px] font-semibold',
                              isNoRefereeValue(b.refereeName) ? 'text-slate-500' : 'text-blue-700',
                            )}
                          >
                            {formatRefereeDisplayLabel(b.refereeName)}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <BookingStatusBadge status={b.status} />
                      </TableCell>
                      <TableCell>
                        <div className="min-w-[155px] space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <PaymentStatusBadge status={b.paymentStatus} />
                            <span className="font-mono text-[11px] font-bold text-slate-500">
                              {paidPct}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={cn(
                                'h-full rounded-full',
                                paidPct >= 100 ? 'bg-emerald-500' : 'bg-blue-600',
                              )}
                              style={{ width: `${paidPct}%` }}
                            />
                          </div>
                          <p className="text-slate-600">
                            {formatIdr(b.paidAmount)} / {formatIdr(b.totalAmount)}
                          </p>
                          {b.remainingAmount > 0 ? (
                            <p className="font-bold text-amber-700">
                              Sisa {formatIdr(b.remainingAmount)}
                            </p>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap justify-end gap-2">
                          {canCash ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="border-blue-200 text-blue-700 hover:bg-blue-50"
                              onClick={() => {
                                setCashTarget(b);
                                setCashMethod('cash');
                                setCashAmount(String(b.remainingAmount));
                              }}
                            >
                              Catat Pelunasan
                            </Button>
                          ) : null}
                          {canCheckIn ? (
                            <Button
                              type="button"
                              size="sm"
                              className="bg-emerald-600 text-white hover:bg-emerald-700"
                              onClick={() => {
                                setCheckInTarget(b);
                                setCheckInReferee(b.refereeName ?? '');
                              }}
                            >
                              <CheckCircle2 className="mr-1 size-3.5" />
                              Check-in
                            </Button>
                          ) : null}
                          {b.paidAmount > 0 || b.paymentStatus === 'PAID' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="border-emerald-300 bg-emerald-50/70 font-semibold text-emerald-800 hover:bg-emerald-100"
                              onClick={() => setReceiptTarget({ booking: b })}
                            >
                              <Printer className="mr-1 size-3.5 text-emerald-700" />
                              Struk
                            </Button>
                          ) : null}
                          <Link
                            href={`/admin/booking/${encodeURIComponent(b.code)}`}
                            className={buttonVariants({
                              variant: 'outline',
                              size: 'sm',
                              className: 'font-semibold',
                            })}
                          >
                            Detail
                          </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Mobile Cards */}
        <div className="space-y-3 p-4 md:hidden">
          {filteredBookings.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              {todayBookings.length === 0
                ? 'Belum ada booking untuk hari ini.'
                : 'Tidak ada booking yang cocok dengan filter / pencarian.'}
            </p>
          ) : (
            filteredBookings.map((b) => {
              const canCash =
                b.remainingAmount > 0 &&
                (b.status === 'PENDING_PAYMENT' ||
                  b.status === 'CONFIRMED' ||
                  b.status === 'CHECKED_IN');
              const canCheckIn = b.status === 'CONFIRMED';

              return (
                <div
                  key={b.id}
                  className={cn(
                    'space-y-3 rounded-2xl border p-4 shadow-2xs',
                    getTimelineStripeClass(b.status),
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-sm font-black text-slate-900">
                        {formatJakartaTimeRange(b.startAt, b.endAt)}
                      </p>
                      <Link
                        href={`/admin/booking/${encodeURIComponent(b.code)}`}
                        className="font-mono text-xs font-bold text-blue-700 hover:underline"
                      >
                        {b.code} · {getBookingSourceLabel(b.source)}
                      </Link>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <BookingStatusBadge status={b.status} />
                      <PaymentStatusBadge status={b.paymentStatus} />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-700">
                    <div>
                      <p className="font-bold text-slate-900">{b.customerName}</p>
                      <p className="font-mono text-slate-500">{b.customerPhone}</p>
                      {b.refereeName ? (
                        <p
                          className={cn(
                            'mt-0.5 text-[11px] font-semibold',
                            isNoRefereeValue(b.refereeName) ? 'text-slate-500' : 'text-blue-700',
                          )}
                        >
                          {formatRefereeDisplayLabel(b.refereeName)}
                        </p>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <p>
                        {formatIdr(b.paidAmount)} / {formatIdr(b.totalAmount)}
                      </p>
                      {b.remainingAmount > 0 ? (
                        <p className="font-bold text-amber-700">
                          Sisa {formatIdr(b.remainingAmount)}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:flex">
                    {canCash ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="w-full border-blue-200 bg-white text-blue-700"
                        onClick={() => {
                          setCashTarget(b);
                          setCashMethod('cash');
                          setCashAmount(String(b.remainingAmount));
                        }}
                      >
                        Catat Pelunasan
                      </Button>
                    ) : null}
                    {canCheckIn ? (
                      <Button
                        type="button"
                        size="sm"
                        className="w-full bg-emerald-600 text-white hover:bg-emerald-700"
                        onClick={() => {
                          setCheckInTarget(b);
                          setCheckInReferee(b.refereeName ?? '');
                        }}
                      >
                        <CheckCircle2 className="mr-1 size-3.5" />
                        Check-in
                      </Button>
                    ) : null}
                    {b.paidAmount > 0 || b.paymentStatus === 'PAID' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="w-full border-emerald-300 bg-emerald-50 font-semibold text-emerald-800 hover:bg-emerald-100"
                        onClick={() => setReceiptTarget({ booking: b })}
                      >
                        <Printer className="mr-1 size-3.5 text-emerald-700" />
                        Cetak Struk
                      </Button>
                    ) : null}
                    <Link
                      href={`/admin/booking/${encodeURIComponent(b.code)}`}
                      className={buttonVariants({
                        variant: 'outline',
                        size: 'sm',
                        className: 'w-full bg-white font-semibold',
                      })}
                    >
                      Buka Detail &amp; Aksi
                    </Link>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Dialog Pembayaran Tunai / Transfer Bank / QRIS */}
      <Dialog open={cashTarget !== null} onOpenChange={(open) => !open && setCashTarget(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Catat Pembayaran Kasir ({cashTarget?.code})</DialogTitle>
            <DialogDescription>
              Pelanggan: {cashTarget?.customerName}. Sisa tagihan:{' '}
              {cashTarget ? formatIdr(cashTarget.remainingAmount) : '-'}.
            </DialogDescription>
          </DialogHeader>
          <form action={cashAction} className="space-y-4">
            <input type="hidden" name="bookingCode" value={cashTarget?.code ?? ''} />
            <input type="hidden" name="paymentMethod" value={cashMethod} />
            <Field>
              <FieldLabel>Metode Pembayaran</FieldLabel>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
                <Button
                  type="button"
                  variant={cashMethod === 'cash' ? 'default' : 'ghost'}
                  size="sm"
                  className="h-9 px-2 text-xs font-semibold"
                  onClick={() => setCashMethod('cash')}
                >
                  Tunai Kasir
                </Button>
                <Button
                  type="button"
                  variant={cashMethod === 'transfer' ? 'default' : 'ghost'}
                  size="sm"
                  className="h-9 px-2 text-xs font-semibold"
                  onClick={() => setCashMethod('transfer')}
                >
                  Transfer Bank
                </Button>
                <Button
                  type="button"
                  variant={cashMethod === 'qris' ? 'default' : 'ghost'}
                  size="sm"
                  className="h-9 px-2 text-xs font-semibold"
                  onClick={() => setCashMethod('qris')}
                >
                  QRIS
                </Button>
              </div>
            </Field>
            {cashMethod === 'qris' ? (
              <QrisDynamicCard
                amount={Number(cashAmount) || cashTarget?.remainingAmount || 0}
                bookingCode={cashTarget?.code}
                customerName={cashTarget?.customerName}
                paymentLabel="QRIS Pelunasan Tagihan"
                showDownload
                stacked
                helperText="Scan QRIS dengan nominal otomatis atau unduh gambar PNG QRIS untuk dikirim ke pelanggan."
              />
            ) : null}
            <Field>
              <FieldLabel htmlFor="quickCashAmount">
                Nominal Diterima (
                {cashMethod === 'transfer'
                  ? 'Transfer Bank'
                  : cashMethod === 'qris'
                    ? 'QRIS'
                    : 'Tunai'}
                ) (Rp)
              </FieldLabel>
              <Input
                id="quickCashAmount"
                name="amount"
                type="number"
                min={1}
                max={cashTarget?.remainingAmount}
                required
                value={cashAmount}
                onChange={(e) => setCashAmount(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="quickCashNotes">Catatan (opsional)</FieldLabel>
              <Input
                id="quickCashNotes"
                name="notes"
                placeholder="Contoh: Pelunasan di loket kasir"
              />
            </Field>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={autoPrintAfterCash}
                onChange={(e) => {
                  setAutoPrintAfterCash(e.target.checked);
                  autoPrintRef.current = e.target.checked;
                }}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>Otomatis buka cetak struk thermal setelah simpan</span>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCashTarget(null)}>
                Batal
              </Button>
              <Button type="submit" disabled={isCashPending}>
                {isCashPending ? 'Menyimpan...' : 'Simpan Pembayaran'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Check-in */}
      <Dialog
        open={checkInTarget !== null}
        onOpenChange={(open) => !open && setCheckInTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Konfirmasi Check-in ({checkInTarget?.code})</DialogTitle>
            <DialogDescription>
              Pelanggan: {checkInTarget?.customerName} ({checkInTarget?.customerPhone}).
            </DialogDescription>
          </DialogHeader>
          {checkInTarget && checkInTarget.remainingAmount > 0 ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              Perhatian: Booking ini masih memiliki sisa tagihan{' '}
              <strong>{formatIdr(checkInTarget.remainingAmount)}</strong>. Anda dapat mencatat
              pelunasan terlebih dahulu atau tetap melanjutkan check-in.
            </div>
          ) : (
            <p className="text-sm text-emerald-700">Pembayaran booking ini sudah lunas.</p>
          )}
          <form action={checkInAction} className="space-y-4 pt-2">
            <input type="hidden" name="bookingCode" value={checkInTarget?.code ?? ''} />
            <div className="rounded-xl border border-blue-200/80 bg-blue-50/40 p-3.5">
              <RefereeNameField
                id="dashboardCheckinReferee"
                value={checkInReferee}
                savedValue={checkInTarget?.refereeName ?? null}
                showStatusBadge
                onChange={setCheckInReferee}
                suggestions={refereeSuggestions}
                helperText="Otomatis tersimpan dan dihitung ke Jam Kerja Wasit saat Anda menekan Konfirmasi Check-in."
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {checkInTarget &&
              (checkInTarget.paidAmount > 0 || checkInTarget.paymentStatus === 'PAID') ? (
                <Button
                  type="button"
                  variant="outline"
                  className="border-emerald-300 bg-emerald-50 font-semibold text-emerald-800 hover:bg-emerald-100"
                  onClick={() => {
                    const target = checkInTarget;
                    setCheckInTarget(null);
                    setReceiptTarget({ booking: target });
                  }}
                >
                  <Printer className="mr-1.5 size-4" />
                  Cetak Struk
                </Button>
              ) : null}
              <Button type="button" variant="outline" onClick={() => setCheckInTarget(null)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={isCheckInPending}
                className="bg-emerald-600 text-white hover:bg-emerald-700"
              >
                {isCheckInPending ? 'Memproses...' : 'Konfirmasi Check-in'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ThermalReceiptDialog
        open={receiptTarget !== null}
        onOpenChange={(open) => {
          if (!open) setReceiptTarget(null);
        }}
        booking={receiptTarget?.booking ?? null}
        justPaidMessage={receiptTarget?.justPaidMessage}
      />
    </div>
  );
}
