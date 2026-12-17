'use client';

import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  CreditCard,
  EyeOff,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from 'cn';
import { formatIdr, formatJakartaSchedule, formatJakartaTimeRange } from '@/lib/format';
import { formatRefereeDisplayLabel, getBookingSourceLabel, isNoRefereeValue } from '@/lib/labels';
import {
  checkInBookingAction,
  recordCashPaymentAction,
  settleAndCheckInAction,
  type AdminActionState,
} from '@/modules/admin/actions';
import type {
  AdminBookingItem,
  AdminCheckinNotification,
  AdminNotificationsOverview,
} from '@/modules/admin/booking-service';
import { ThermalReceiptDialog } from '@/components/admin/thermal-receipt-dialog';
import { QrisDynamicCard } from '@/components/payment/qris-dynamic-card';
import { RefereeNameField } from './referee-name-field';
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

type DeskFilter = 'all' | 'ready' | 'pending' | 'unpaid' | 'paid';

function getNotificationStyle(kind: AdminCheckinNotification['kind']) {
  switch (kind) {
    case 'NEEDS_REVIEW':
      return {
        border: 'border-rose-200 bg-rose-50/80',
        pill: 'bg-rose-600 text-white',
        label: 'Perlu Dicek',
        icon: AlertTriangle,
      };
    case 'STARTING_SOON':
      return {
        border: 'border-emerald-200 bg-emerald-50/80',
        pill: 'bg-emerald-600 text-white',
        label: 'Segera Main',
        icon: UserCheck,
      };
    case 'NEW_BOOKING':
      return {
        border: 'border-blue-200 bg-blue-50/85',
        pill: 'bg-blue-600 text-white',
        label: 'Booking Baru',
        icon: Sparkles,
      };
    case 'PENDING_PAYMENT':
      return {
        border: 'border-amber-200 bg-amber-50/80',
        pill: 'bg-amber-500 text-white',
        label: 'Belum Bayar',
        icon: Clock,
      };
    case 'UNPAID_BALANCE':
      return {
        border: 'border-sky-200 bg-sky-50/80',
        pill: 'bg-sky-600 text-white',
        label: 'Sisa DP',
        icon: CreditCard,
      };
  }
}

export function CheckinDeskPanel({
  query,
  bookings,
  initialNotifications,
  refereeSuggestions = [],
}: {
  query: string;
  bookings: AdminBookingItem[];
  initialNotifications: AdminNotificationsOverview | null;
  refereeSuggestions?: string[];
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [searchText, setSearchText] = useState(query);
  const [deskFilter, setDeskFilter] = useState<DeskFilter>('all');
  const [selected, setSelected] = useState<AdminBookingItem | null>(null);
  const [cashInput, setCashInput] = useState('');
  const [refereeInput, setRefereeInput] = useState('');
  const [settleMethod, setSettleMethod] = useState<'cash' | 'transfer' | 'qris'>('cash');
  const [autoPrintAfterPay, setAutoPrintAfterPay] = useState(true);
  const autoPrintRef = useRef(true);
  const handledStatesRef = useRef(new WeakSet<AdminActionState>());
  const lastSelectedRef = useRef<AdminBookingItem | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<{
    booking: AdminBookingItem;
    justPaidMessage?: string | null;
  } | null>(null);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [highlightedCodes, setHighlightedCodes] = useState<string[]>([]);
  const seenCodesRef = useRef<Set<string> | null>(null);

  const [checkInState, checkInAction, isCheckInPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(checkInBookingAction, undefined);

  const [settleState, settleAction, isSettlePending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(settleAndCheckInAction, undefined);

  const [cashState, cashAction, isCashPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(recordCashPaymentAction, undefined);

  const {
    data: liveData,
    isFetching,
    refetch,
  } = useQuery<AdminNotificationsOverview>({
    queryKey: ['admin-checkin-live'],
    queryFn: async () => {
      const res = await fetch('/api/admin/notifications', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Gagal memuat pembaruan check-in');
      }
      return (await res.json()) as AdminNotificationsOverview;
    },
    initialData: initialNotifications ?? undefined,
    staleTime: 6_000,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (selected) {
      lastSelectedRef.current = selected;
    }
  }, [selected]);

  // Deteksi booking baru yang masuk saat halaman terbuka
  useEffect(() => {
    const actionable = Array.isArray(liveData?.actionableBookings)
      ? liveData.actionableBookings
      : null;
    if (!actionable) return;
    const allCodes = new Set(actionable.map((b) => b.code));
    if (seenCodesRef.current === null) {
      seenCodesRef.current = allCodes;
      return;
    }

    const newlyArrived = actionable.filter((b) => !seenCodesRef.current!.has(b.code));
    if (newlyArrived.length > 0) {
      for (const b of newlyArrived) {
        toast.success(`Booking baru masuk: ${b.code}`, {
          id: `checkin-new-${b.code}`,
          description: `${b.customerName} · ${formatJakartaTimeRange(b.startAt, b.endAt)}`,
        });
      }
      const addedCodes = newlyArrived.map((b) => b.code);
      queueMicrotask(() => {
        setHighlightedCodes((prev) => Array.from(new Set([...prev, ...addedCodes])));
      });
    }
    seenCodesRef.current = allCodes;
  }, [liveData]);

  useEffect(() => {
    const unhandled = [settleState, cashState, checkInState].filter((s): s is AdminActionState =>
      Boolean(s && !handledStatesRef.current.has(s)),
    );
    if (unhandled.length === 0) return;

    for (const s of unhandled) {
      handledStatesRef.current.add(s);
    }

    const paymentCompleted = unhandled.find(
      (s) => (s === settleState || s === cashState) && s.ok && s.message,
    );
    const checkInCompleted = unhandled.find((s) => s === checkInState && s.ok && s.message);
    const completed = paymentCompleted ?? checkInCompleted;
    const errored = unhandled.find((s) => !s.ok && s.error);

    if (completed?.message) {
      toast.success(completed.message);
      const settledBooking = paymentCompleted
        ? (paymentCompleted.updatedBooking ?? lastSelectedRef.current)
        : null;
      const shouldOpenReceipt = Boolean(paymentCompleted && autoPrintRef.current && settledBooking);
      const justPaidMessage = paymentCompleted?.message ?? null;

      queueMicrotask(() => {
        setSelected(null);
        if (shouldOpenReceipt && settledBooking) {
          setReceiptTarget({
            booking: settledBooking,
            justPaidMessage,
          });
        }
        void queryClient.invalidateQueries({ queryKey: ['admin-checkin-live'] });
        void queryClient.invalidateQueries({ queryKey: ['admin-notifications-bell'] });
        router.refresh();
      });
    } else if (errored?.error) {
      toast.error(errored.error);
    }
  }, [checkInState, settleState, cashState, queryClient, router]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    router.push(`/admin/checkin?q=${encodeURIComponent(searchText.trim())}`);
  }

  // Jika tidak sedang melakukan pencarian spesifik, gabungkan data live (termasuk yang sudah check-in/lunas) agar tetap bisa dicetak struknya
  const activeBookings = useMemo(() => {
    if (query.trim().length > 0) {
      return bookings;
    }
    if (liveData?.actionableBookings) {
      const checkedInList =
        liveData.checkedInBookings ?? bookings.filter((b) => b.status === 'CHECKED_IN');
      const byId = new Map<string, AdminBookingItem>();
      for (const item of [...liveData.actionableBookings, ...checkedInList]) {
        byId.set(item.id, item);
      }
      return Array.from(byId.values());
    }
    return bookings;
  }, [query, bookings, liveData]);

  const filteredBookings = useMemo(() => {
    return activeBookings.filter((b) => {
      if (deskFilter === 'ready') return b.status === 'CONFIRMED';
      if (deskFilter === 'pending') return b.status === 'PENDING_PAYMENT';
      if (deskFilter === 'unpaid') return b.remainingAmount > 0;
      if (deskFilter === 'paid') return b.paymentStatus === 'PAID' || b.remainingAmount <= 0;
      return true;
    });
  }, [activeBookings, deskFilter]);

  const visibleNotifications = useMemo(() => {
    const list = liveData?.notifications ?? [];
    return list.filter((n) => !dismissedIds.includes(n.id));
  }, [liveData, dismissedIds]);

  const counts = liveData?.counts ?? {
    totalAttention: 0,
    newBookings: 0,
    startingSoon: 0,
    pendingPayment: 0,
    unpaidBalance: 0,
    needsReview: 0,
  };

  const bookingLookupMap = useMemo(
    () => new Map(activeBookings.map((b) => [b.code, b])),
    [activeBookings],
  );

  return (
    <div className="space-y-6">
      {/* Panel Notifikasi Real-time */}
      <div className="rounded-2xl border border-blue-200/80 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-600/25">
              <BellRing className="h-5 w-5" />
              {visibleNotifications.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                  <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-rose-500 ring-2 ring-white" />
                </span>
              )}
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Notifikasi &amp; Antrean Perlu Dicek ({visibleNotifications.length})
              </h2>
              <p className="text-xs text-slate-500">
                Memantau pemesanan baru, jadwal yang hampir mulai, dan sisa pembayaran tiap 10
                detik.
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            className="rounded-xl"
          >
            <RefreshCw
              className={cn('mr-1.5 h-3.5 w-3.5', isFetching && 'animate-spin text-blue-600')}
            />
            {isFetching ? 'Memperbarui...' : 'Perbarui Sekarang'}
          </Button>
        </div>

        {/* Ringkasan Angka Cepat */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-blue-100 bg-blue-50/60 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-blue-700">Booking Baru (2 Jam)</p>
            <p className="mt-0.5 text-xl font-black text-blue-950">{counts.newBookings}</p>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-emerald-700">Segera Main / Check-in</p>
            <p className="mt-0.5 text-xl font-black text-emerald-950">{counts.startingSoon}</p>
          </div>
          <div className="rounded-xl border border-amber-100 bg-amber-50/60 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-amber-800">Menunggu Bayar</p>
            <p className="mt-0.5 text-xl font-black text-amber-950">{counts.pendingPayment}</p>
          </div>
          <div className="rounded-xl border border-sky-100 bg-sky-50/60 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-sky-700">Masih Ada Sisa DP</p>
            <p className="mt-0.5 text-xl font-black text-sky-950">{counts.unpaidBalance}</p>
          </div>
        </div>

        {/* Kartu Notifikasi Aktif */}
        {visibleNotifications.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-4 py-4 text-center text-xs font-medium text-slate-500">
            Semua notifikasi terbaru sudah ditinjau atau belum ada antrean mendesak saat ini.
          </div>
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2">
            <AnimatePresence>
              {visibleNotifications.slice(0, 6).map((notif) => {
                const style = getNotificationStyle(notif.kind);
                const Icon = style.icon;
                const matchedBooking = bookingLookupMap.get(notif.bookingCode);

                return (
                  <motion.div
                    key={notif.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    className={cn(
                      'flex flex-col justify-between gap-3 rounded-xl border p-3.5',
                      style.border,
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-800" />
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-extrabold text-slate-900">
                              {notif.bookingCode}
                            </span>
                            <span
                              className={cn(
                                'rounded-full px-2 py-0.5 text-[10px] font-bold',
                                style.pill,
                              )}
                            >
                              {style.label}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-slate-900">{notif.title}</p>
                          <p className="text-[11px] text-slate-600">{notif.message}</p>
                          <p className="text-[11px] font-medium text-slate-700">
                            {formatJakartaTimeRange(notif.startAt, notif.endAt)} ·{' '}
                            {notif.customerName}
                            {notif.remainingAmount > 0
                              ? ` · Sisa ${formatIdr(notif.remainingAmount)}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        title="Tandai sudah dicek"
                        aria-label={`Sembunyikan notifikasi ${notif.bookingCode}`}
                        onClick={() => setDismissedIds((prev) => [...prev, notif.id])}
                        className="rounded-lg p-1 text-slate-400 hover:bg-white/70 hover:text-slate-700"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap justify-end gap-2">
                      {matchedBooking && (
                        <Button
                          type="button"
                          size="xs"
                          onClick={() => {
                            setSelected(matchedBooking);
                            setCashInput(String(matchedBooking.remainingAmount));
                            setRefereeInput(matchedBooking.refereeName ?? '');
                          }}
                        >
                          Proses Sekarang
                        </Button>
                      )}
                      <Link
                        href={`/admin/booking/${encodeURIComponent(notif.bookingCode)}`}
                        className={buttonVariants({ variant: 'outline', size: 'xs' })}
                      >
                        Lihat Rincian
                      </Link>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Pencarian & Filter */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[240px] flex-1">
            <Field>
              <FieldLabel htmlFor="checkinSearch">
                Cari Kode Booking, Nama Pemain, atau Nomor HP
              </FieldLabel>
              <Input
                id="checkinSearch"
                placeholder="Contoh: ABCD23, Budi, atau 0812..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </Field>
          </div>
          <Button type="submit">
            <Search className="mr-1.5 size-4" />
            Cari Booking
          </Button>
          {query ? (
            <Link href="/admin/checkin" className={buttonVariants({ variant: 'outline' })}>
              Tampilkan Semua
            </Link>
          ) : null}
        </form>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          {(
            [
              { id: 'all', label: `Semua Antrean (${activeBookings.length})` },
              {
                id: 'ready',
                label: `Siap Check-in (${activeBookings.filter((b) => b.status === 'CONFIRMED').length})`,
              },
              {
                id: 'pending',
                label: `Menunggu Bayar (${activeBookings.filter((b) => b.status === 'PENDING_PAYMENT').length})`,
              },
              {
                id: 'unpaid',
                label: `Masih Ada Sisa Tagihan (${activeBookings.filter((b) => b.remainingAmount > 0).length})`,
              },
              {
                id: 'paid',
                label: `Sudah Lunas (${activeBookings.filter((b) => b.paymentStatus === 'PAID' || b.remainingAmount <= 0).length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDeskFilter(tab.id)}
              className={cn(
                'rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all',
                deskFilter === tab.id
                  ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-200 hover:bg-blue-50',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Daftar Antrean Booking Check-in */}
      <div className="space-y-3">
        {filteredBookings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            {query
              ? `Tidak ditemukan booking aktif yang cocok dengan "${query}".`
              : 'Belum ada booking aktif pada kategori ini.'}
          </div>
        ) : (
          filteredBookings.map((b) => {
            const isFreshHighlighted = highlightedCodes.includes(b.code);
            return (
              <motion.div
                key={b.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={cn(
                  'grid gap-4 rounded-2xl border bg-white p-5 shadow-sm transition-all lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center',
                  isFreshHighlighted
                    ? 'border-blue-400 ring-2 ring-blue-200'
                    : 'border-slate-200 hover:border-blue-200',
                )}
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-lg font-extrabold text-slate-900">
                      {b.code}
                    </span>
                    <BookingStatusBadge status={b.status} />
                    <PaymentStatusBadge status={b.paymentStatus} />
                    {b.needsAdminReview && (
                      <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
                        Perlu Konfirmasi Transfer
                      </span>
                    )}
                    {isFreshHighlighted && (
                      <span className="animate-pulse rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        BARU MASUK
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-slate-800">
                    {b.customerName} · <span className="font-mono">{b.customerPhone}</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span>
                      {formatJakartaSchedule(b.startAt, b.endAt)} · {getBookingSourceLabel(b.source)}
                    </span>
                    {b.refereeName ? (
                      <span
                        className={cn(
                          'inline-block rounded-full px-2 py-0.5 font-semibold',
                          isNoRefereeValue(b.refereeName)
                            ? 'bg-slate-100 text-slate-700'
                            : 'bg-blue-50 text-blue-700',
                        )}
                      >
                        {formatRefereeDisplayLabel(b.refereeName)}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col items-start gap-2.5 border-t border-slate-100 pt-3 lg:items-end lg:border-t-0 lg:pt-0">
                  <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-1.5 text-xs sm:text-sm lg:text-right">
                    <span className="text-slate-500">Sisa Tagihan: </span>
                    <span
                      className={cn(
                        'font-extrabold tabular-nums',
                        b.remainingAmount > 0 ? 'text-amber-700' : 'text-emerald-700',
                      )}
                    >
                      {formatIdr(b.remainingAmount)}
                    </span>
                    <span className="ml-2 text-xs text-slate-400">
                      (Sudah bayar {formatIdr(b.paidAmount)} dari {formatIdr(b.totalAmount)})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                    {b.status === 'CONFIRMED' || b.status === 'PENDING_PAYMENT' ? (
                      <Button
                        type="button"
                        size="sm"
                        className="h-9"
                        onClick={() => {
                          setSelected(b);
                          setCashInput(String(b.remainingAmount));
                          setRefereeInput(b.refereeName ?? '');
                        }}
                      >
                        <CheckCircle2 className="mr-1.5 size-4" />
                        {b.remainingAmount > 0
                          ? 'Proses Pelunasan / Check-in'
                          : 'Konfirmasi Check-in'}
                      </Button>
                    ) : null}
                    {b.paidAmount > 0 || b.paymentStatus === 'PAID' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-9 border-emerald-300 bg-emerald-50/70 font-semibold text-emerald-800 hover:border-emerald-400 hover:bg-emerald-100"
                        onClick={() => setReceiptTarget({ booking: b })}
                      >
                        <Printer className="mr-1.5 size-4 text-emerald-700" />
                        Cetak Struk
                      </Button>
                    ) : null}
                    <Link
                      href={`/admin/booking/${encodeURIComponent(b.code)}`}
                      className={buttonVariants({
                        variant: b.needsAdminReview ? 'default' : 'outline',
                        size: 'sm',
                        className: 'h-9',
                      })}
                    >
                      {b.needsAdminReview ? 'Konfirmasi Bukti' : 'Detail'}
                    </Link>
                  </div>
                </div>
              </motion.div>
            );
          })
        )}
      </div>

      {/* Modal Proses Pelunasan / Check-in */}
      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-h-[90vh] gap-0 overflow-y-auto p-0 sm:max-w-xl">
          <DialogHeader className="border-b border-slate-100 bg-slate-50/80 px-6 py-4 pr-12 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 font-mono text-xs font-extrabold tracking-wider text-white">
                {selected?.code}
              </span>
              {selected ? <BookingStatusBadge status={selected.status} /> : null}
              {selected ? <PaymentStatusBadge status={selected.paymentStatus} /> : null}
            </div>
            <DialogTitle className="mt-2 text-lg font-extrabold text-slate-900">
              Konfirmasi Check-in ({selected?.code})
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed text-slate-600">
              {selected?.customerName} ({selected?.customerPhone}) ·{' '}
              {selected ? formatJakartaSchedule(selected.startAt, selected.endAt) : ''}
            </DialogDescription>
          </DialogHeader>

          {selected ? (
            <div className="space-y-4 px-6 py-5">
              {/* Ringkasan Tagihan */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Total Biaya
                  </p>
                  <p className="mt-0.5 text-sm font-extrabold tabular-nums text-slate-900">
                    {formatIdr(selected.totalAmount)}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                    Sudah Dibayar
                  </p>
                  <p className="mt-0.5 text-sm font-extrabold tabular-nums text-emerald-800">
                    {formatIdr(selected.paidAmount)}
                  </p>
                </div>
                <div
                  className={cn(
                    'rounded-xl border px-3.5 py-2.5',
                    selected.remainingAmount > 0
                      ? 'border-amber-200 bg-amber-50/70'
                      : 'border-emerald-200 bg-emerald-50/60',
                  )}
                >
                  <p
                    className={cn(
                      'text-[11px] font-semibold uppercase tracking-wide',
                      selected.remainingAmount > 0 ? 'text-amber-700' : 'text-emerald-700',
                    )}
                  >
                    Sisa Tagihan
                  </p>
                  <p
                    className={cn(
                      'mt-0.5 text-sm font-extrabold tabular-nums',
                      selected.remainingAmount > 0 ? 'text-amber-800' : 'text-emerald-800',
                    )}
                  >
                    {formatIdr(selected.remainingAmount)}
                  </p>
                </div>
              </div>

              {selected.needsAdminReview ? (
                <div className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 text-xs text-rose-950 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <div>
                      <p className="font-bold">Bukti Transfer Pelanggan Menunggu Verifikasi</p>
                      <p className="mt-0.5 text-rose-900">
                        Periksa foto bukti transfer untuk konfirmasi atau penolakan di detail booking.
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`/admin/booking/${encodeURIComponent(selected.code)}`}
                    className={buttonVariants({
                      size: 'sm',
                      variant: 'destructive',
                      className: 'shrink-0',
                    })}
                  >
                    Periksa / Tolak Bukti
                  </Link>
                </div>
              ) : null}

              {selected.status === 'PENDING_PAYMENT' ? (
                <form
                  action={cashAction}
                  className="space-y-3.5 rounded-xl border border-amber-200 bg-amber-50/60 p-4"
                >
                  <input type="hidden" name="bookingCode" value={selected.code} />
                  <input type="hidden" name="paymentMethod" value={settleMethod} />
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wide text-amber-900">
                      Pembayaran Loket Sebelum Check-in
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-amber-900/90">
                      Catat pembayaran di loket (Tunai, Transfer Manual, atau QRIS) agar jadwal
                      terkonfirmasi.
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-amber-200 bg-white p-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={settleMethod === 'cash' ? 'default' : 'ghost'}
                      onClick={() => setSettleMethod('cash')}
                      className="h-8 px-2 text-xs"
                    >
                      Tunai Kasir
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={settleMethod === 'transfer' ? 'default' : 'ghost'}
                      onClick={() => setSettleMethod('transfer')}
                      className="h-8 px-2 text-xs"
                    >
                      Transfer Bank
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={settleMethod === 'qris' ? 'default' : 'ghost'}
                      onClick={() => setSettleMethod('qris')}
                      className="h-8 px-2 text-xs"
                    >
                      QRIS
                    </Button>
                  </div>
                  {settleMethod === 'qris' ? (
                    <QrisDynamicCard
                      amount={Number(cashInput) || selected.remainingAmount}
                      bookingCode={selected.code}
                      customerName={selected.customerName}
                      paymentLabel="QRIS Pembayaran Booking"
                      showDownload
                      stacked
                      helperText="Pelanggan dapat memindai QRIS ini langsung atau Admin dapat mengunduh PNG."
                    />
                  ) : null}
                  <Field>
                    <FieldLabel htmlFor="pendingCashAmt" className="text-xs font-bold text-slate-800">
                      Nominal Diterima (
                      {settleMethod === 'transfer'
                        ? 'Transfer Bank'
                        : settleMethod === 'qris'
                          ? 'QRIS'
                          : 'Tunai'}
                      ) (Rp)
                    </FieldLabel>
                    <Input
                      id="pendingCashAmt"
                      name="amount"
                      type="number"
                      min={1}
                      max={selected.remainingAmount}
                      required
                      value={cashInput}
                      onChange={(e) => setCashInput(e.target.value)}
                      className="h-10 bg-white"
                    />
                  </Field>
                  <label className="flex items-center gap-2 text-xs font-medium text-amber-950">
                    <input
                      type="checkbox"
                      checked={autoPrintAfterPay}
                      onChange={(e) => {
                        setAutoPrintAfterPay(e.target.checked);
                        autoPrintRef.current = e.target.checked;
                      }}
                      className="h-4 w-4 rounded border-amber-400 text-blue-600"
                    />
                    <span>Buka cetak struk thermal setelah pembayaran dicatat</span>
                  </label>
                  <div className="flex flex-col-reverse gap-2 border-t border-amber-200/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <Button type="button" variant="outline" onClick={() => setSelected(null)}>
                      Batal
                    </Button>
                    <Button type="submit" disabled={isCashPending} className="sm:min-w-[200px]">
                      {isCashPending ? 'Menyimpan...' : 'Catat Pembayaran Kasir'}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <RefereeNameField
                      id="checkinDeskReferee"
                      name="refereeNameDisplay"
                      value={refereeInput}
                      savedValue={selected.refereeName ?? null}
                      showStatusBadge
                      onChange={setRefereeInput}
                      suggestions={refereeSuggestions}
                      helperText="Otomatis tersimpan ke Jam Kerja Wasit saat Anda memproses pelunasan / check-in."
                    />
                  </div>

                  {selected.remainingAmount > 0 ? (
                    <form
                      action={settleAction}
                      className="space-y-3.5 rounded-xl border border-blue-200 bg-blue-50/60 p-4"
                    >
                      <input type="hidden" name="bookingCode" value={selected.code} />
                      <input type="hidden" name="paymentMethod" value={settleMethod} />
                      <input type="hidden" name="refereeName" value={refereeInput} />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-extrabold uppercase tracking-wide text-blue-950">
                          Pelunasan Sisa Tagihan &amp; Check-in
                        </p>
                        <span className="rounded-full bg-blue-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                          Disarankan
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-blue-200 bg-white p-1">
                        <Button
                          type="button"
                          size="sm"
                          variant={settleMethod === 'cash' ? 'default' : 'ghost'}
                          onClick={() => setSettleMethod('cash')}
                          className="h-8 px-2 text-xs"
                        >
                          Tunai Kasir
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={settleMethod === 'transfer' ? 'default' : 'ghost'}
                          onClick={() => setSettleMethod('transfer')}
                          className="h-8 px-2 text-xs"
                        >
                          Transfer Bank
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={settleMethod === 'qris' ? 'default' : 'ghost'}
                          onClick={() => setSettleMethod('qris')}
                          className="h-8 px-2 text-xs"
                        >
                          QRIS
                        </Button>
                      </div>
                      {settleMethod === 'qris' ? (
                        <QrisDynamicCard
                          amount={Number(cashInput) || selected.remainingAmount}
                          bookingCode={selected.code}
                          customerName={selected.customerName}
                          paymentLabel="QRIS Pelunasan & Check-in"
                          showDownload
                          stacked
                          helperText="Pelanggan dapat memindai QRIS dengan nominal otomatis ini di meja check-in atau unduh gambar PNG QRIS."
                        />
                      ) : null}
                      <Field>
                        <FieldLabel
                          htmlFor="settleCashInput"
                          className="text-xs font-bold text-slate-800"
                        >
                          Nominal Pelunasan (
                          {settleMethod === 'transfer'
                            ? 'Transfer Bank'
                            : settleMethod === 'qris'
                              ? 'QRIS'
                              : 'Tunai'}
                          ) (Rp)
                        </FieldLabel>
                        <Input
                          id="settleCashInput"
                          name="cashAmount"
                          type="number"
                          min={1}
                          max={selected.remainingAmount}
                          required
                          value={cashInput}
                          onChange={(e) => setCashInput(e.target.value)}
                          className="h-10 bg-white"
                        />
                      </Field>
                      <label className="flex items-center gap-2 text-xs font-medium text-blue-950">
                        <input
                          type="checkbox"
                          checked={autoPrintAfterPay}
                          onChange={(e) => {
                            setAutoPrintAfterPay(e.target.checked);
                            autoPrintRef.current = e.target.checked;
                          }}
                          className="h-4 w-4 rounded border-blue-400 text-blue-600"
                        />
                        <span>Buka cetak struk thermal setelah pelunasan dicatat</span>
                      </label>
                      <Button
                        type="submit"
                        disabled={isSettlePending || isCheckInPending}
                        className="h-10 w-full font-bold"
                      >
                        <Wallet className="mr-1.5 size-4" />
                        {isSettlePending
                          ? 'Memproses...'
                          : `Catat Pembayaran (${formatIdr(Number(cashInput) || 0)}) & Check-in`}
                      </Button>
                    </form>
                  ) : null}

                  <form
                    action={checkInAction}
                    className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <input type="hidden" name="bookingCode" value={selected.code} />
                    <input type="hidden" name="refereeName" value={refereeInput} />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" variant="outline" onClick={() => setSelected(null)}>
                        Batal
                      </Button>
                      {selected.paidAmount > 0 || selected.paymentStatus === 'PAID' ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="border-emerald-300 bg-emerald-50 font-semibold text-emerald-800 hover:bg-emerald-100"
                          onClick={() => {
                            const target = selected;
                            setSelected(null);
                            setReceiptTarget({ booking: target });
                          }}
                        >
                          <Printer className="mr-1.5 size-4" />
                          Cetak Struk
                        </Button>
                      ) : null}
                    </div>
                    <Button
                      type="submit"
                      variant={selected.remainingAmount > 0 ? 'outline' : 'default'}
                      disabled={isCheckInPending || isSettlePending}
                      className={cn(
                        'font-bold',
                        selected.remainingAmount > 0
                          ? 'border-slate-300 text-slate-700 hover:bg-slate-100'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700',
                      )}
                    >
                      <CheckCircle2 className="mr-1.5 size-4" />
                      {isCheckInPending
                        ? 'Memproses...'
                        : selected.remainingAmount > 0
                          ? 'Check-in Saja (Tanpa Pelunasan)'
                          : 'Konfirmasi Check-in'}
                    </Button>
                  </form>
                </div>
              )}
            </div>
          ) : null}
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
