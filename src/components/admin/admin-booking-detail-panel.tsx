'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Ban,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Flag,
  Landmark,
  Lock,
  MessageCircle,
  Printer,
  QrCode,
  Shield,
  ShieldCheck,
  StickyNote,
  UserX,
  Wallet,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  addIsoDays,
  formatClockRange,
  formatIdr,
  formatJakartaDate,
  formatJakartaDateTime,
  formatJakartaSchedule,
} from '@/lib/format';
import {
  formatRefereeDisplayLabel,
  getBookingStatusMeta,
  getPaymentTypeLabel,
  isNoRefereeValue,
} from '@/lib/labels';
import { REJECT_PROOF_REASON_PRESETS } from '@/lib/payment-proof-status';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import {
  cancelBookingAction,
  checkInBookingAction,
  completeBookingAction,
  confirmManualTransferAction,
  markNoShowAction,
  recordCashPaymentAction,
  rejectManualTransferAction,
  rescheduleBookingAction,
  updateBookingRefereeAction,
  updatePaymentMethodAction,
  type AdminActionState,
} from '@/modules/admin/actions';
import type {
  AdminBookingDetail,
  AdminBookingItem,
  AdminBookingPaymentRecord,
  CashierPaymentChannel,
} from '@/modules/admin/booking-service';
import { getJakartaParts } from '@/modules/booking/pricing';
import type { DayScheduleResponse } from '@/modules/booking/schedule';
import type { BookingPaymentOverview } from '@/modules/payment/service';
import { DEFAULT_OWNER_BANK_ACCOUNT } from '@/modules/venue/types';
import { ThermalReceiptDialog } from '@/components/admin/thermal-receipt-dialog';
import { QrisDynamicCard } from '@/components/payment/qris-dynamic-card';
import { BookingReceiptCard } from '@/components/booking/booking-receipt-card';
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
import {
  BookingStatusBadge,
  PaymentRecordStatusBadge,
  PaymentStatusBadge,
} from '@/components/ui/status-badge';

function resolvePaymentChannel(
  p: Pick<AdminBookingPaymentRecord, 'method' | 'provider'>,
): CashierPaymentChannel {
  if (p.method === 'cash') return 'cash';
  if (p.provider === 'manual_qris' || p.provider === 'qris_kasir') return 'qris';
  return 'transfer';
}

function getChannelDisplayLabel(channel: CashierPaymentChannel): string {
  if (channel === 'qris') return 'QRIS';
  if (channel === 'transfer') return 'Transfer Bank';
  return 'Tunai Kasir';
}

export function AdminBookingDetailPanel({
  detail,
  overviewForReceipt,
  refereeSuggestions = [],
}: {
  detail: AdminBookingDetail;
  overviewForReceipt: BookingPaymentOverview;
  refereeSuggestions?: string[];
}) {
  const router = useRouter();
  const { booking, payments, statusHistory, whatsappNumber } = detail;

  const [refereeInput, setRefereeInput] = useState(booking.refereeName ?? '');

  const [cashOpen, setCashOpen] = useState(false);
  const [cashAmount, setCashAmount] = useState(String(booking.remainingAmount));
  const [cashMethod, setCashMethod] = useState<'cash' | 'transfer' | 'qris'>('cash');
  const [copiedBankNo, setCopiedBankNo] = useState(false);
  const [autoPrintAfterCash, setAutoPrintAfterCash] = useState(true);
  const ownerBankAccount = overviewForReceipt.bankTransferAccount ?? DEFAULT_OWNER_BANK_ACCOUNT;
  const cashierNoteEntries = payments
    .map((p) => p.cashierNotes?.trim())
    .filter((note, idx, arr): note is string => Boolean(note) && arr.indexOf(note) === idx);
  const autoPrintRef = useRef(true);
  const handledStatesRef = useRef(new WeakSet<AdminActionState>());
  const latestBookingRef = useRef(booking);
  const [receiptTarget, setReceiptTarget] = useState<{
    booking: AdminBookingItem;
    justPaidMessage?: string | null;
  } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [noShowOpen, setNoShowOpen] = useState(false);
  const [rejectTargetPaymentId, setRejectTargetPaymentId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [editMethodTarget, setEditMethodTarget] = useState<AdminBookingPaymentRecord | null>(null);
  const [editMethodChannel, setEditMethodChannel] = useState<CashierPaymentChannel>('cash');
  const [editMethodReason, setEditMethodReason] = useState('');
  const [zoomProof, setZoomProof] = useState<{
    url: string;
    title: string;
    fileName?: string | null;
    isImage: boolean;
  } | null>(null);

  // State modal Pindah Jam / Jadwal (khusus Admin)
  const todayJakarta = getJakartaParts(new Date()).localDate;
  const tomorrowJakarta = addIsoDays(todayJakarta, 1);
  const dayAfterTomorrowJakarta = addIsoDays(todayJakarta, 2);
  const currentStartParts = booking.startAt ? getJakartaParts(new Date(booking.startAt)) : null;
  const currentBookingDate = currentStartParts?.localDate ?? todayJakarta;
  const currentBookingStartHour = currentStartParts?.hour ?? 0;
  const currentBookingHours =
    booking.startAt && booking.endAt
      ? Math.max(
          1,
          Math.round(
            (new Date(booking.endAt).getTime() - new Date(booking.startAt).getTime()) / 3_600_000,
          ),
        )
      : 1;

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState(
    currentBookingDate >= todayJakarta ? currentBookingDate : todayJakarta,
  );
  const [rescheduleHours, setRescheduleHours] = useState<number>(currentBookingHours);
  const [rescheduleStartHour, setRescheduleStartHour] = useState<number | null>(null);
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [rescheduleFetchState, setRescheduleFetchState] = useState<{
    date: string;
    data: DayScheduleResponse | null;
    error: string | null;
  } | null>(null);
  const rescheduleSchedule =
    rescheduleFetchState?.date === rescheduleDate ? rescheduleFetchState.data : null;
  const rescheduleFetchError =
    rescheduleFetchState?.date === rescheduleDate ? rescheduleFetchState.error : null;
  const rescheduleLoading = rescheduleOpen && rescheduleFetchState?.date !== rescheduleDate;

  const [cashState, cashAction, isCashPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(recordCashPaymentAction, undefined);
  const [confirmState, confirmAction, isConfirmPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(confirmManualTransferAction, undefined);
  const [rejectState, rejectAction, isRejectPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(rejectManualTransferAction, undefined);
  const [checkInState, checkInAction, isCheckInPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(checkInBookingAction, undefined);
  const [completeState, completeAction, isCompletePending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(completeBookingAction, undefined);
  const [noShowState, noShowAction, isNoShowPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(markNoShowAction, undefined);
  const [cancelState, cancelAction, isCancelPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(cancelBookingAction, undefined);
  const [refereeState, refereeAction, isRefereePending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(updateBookingRefereeAction, undefined);
  const [rescheduleState, rescheduleAction, isReschedulePending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(rescheduleBookingAction, undefined);
  const [editMethodState, editMethodAction, isEditMethodPending] = useActionState<
    AdminActionState | undefined,
    FormData
  >(updatePaymentMethodAction, undefined);

  useEffect(() => {
    if (!rescheduleOpen) return;
    let cancelled = false;
    fetch(
      `/api/admin/bookings/${encodeURIComponent(booking.code)}/reschedule-slots?date=${encodeURIComponent(rescheduleDate)}`,
      { cache: 'no-store' },
    )
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as
          | (DayScheduleResponse & { error?: string })
          | null;
        if (!res.ok || !json || !Array.isArray(json.slots)) {
          throw new Error(json?.error ?? 'Gagal memuat daftar slot kosong.');
        }
        if (!cancelled) {
          setRescheduleFetchState({ date: rescheduleDate, data: json, error: null });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setRescheduleFetchState({
            date: rescheduleDate,
            data: null,
            error: err instanceof Error ? err.message : 'Gagal memuat daftar slot kosong.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [rescheduleOpen, rescheduleDate, booking.code]);

  useEffect(() => {
    latestBookingRef.current = booking;
  }, [booking]);

  useEffect(() => {
    const states = [
      cashState,
      confirmState,
      rejectState,
      checkInState,
      completeState,
      noShowState,
      cancelState,
      refereeState,
      rescheduleState,
      editMethodState,
    ];
    const unhandled = states.filter((s): s is AdminActionState =>
      Boolean(s && !handledStatesRef.current.has(s)),
    );
    if (unhandled.length === 0) return;

    for (const s of unhandled) {
      handledStatesRef.current.add(s);
    }

    const ok = unhandled.find((s) => s.ok && s.message);
    const err = unhandled.find((s) => !s.ok && s.error);
    if (ok?.message) {
      toast.success(ok.message);
      const shouldOpenReceipt = ok === cashState && autoPrintRef.current;
      const receiptBooking =
        (ok === cashState ? cashState.updatedBooking : undefined) ?? latestBookingRef.current;
      const receiptMsg = ok.message ?? null;
      queueMicrotask(() => {
        if (ok.updatedBooking && typeof ok.updatedBooking.refereeName !== 'undefined') {
          setRefereeInput(ok.updatedBooking.refereeName ?? '');
        }
        setCashOpen(false);
        setCancelOpen(false);
        setNoShowOpen(false);
        setRescheduleOpen(false);
        setRescheduleStartHour(null);
        setRescheduleReason('');
        setRejectTargetPaymentId(null);
        setRejectReason('');
        setEditMethodTarget(null);
        setEditMethodReason('');
        if (shouldOpenReceipt) {
          setReceiptTarget({
            booking: receiptBooking,
            justPaidMessage: receiptMsg,
          });
        }
        router.refresh();
      });
    } else if (err?.error) {
      toast.error(err.error);
    }
  }, [
    cashState,
    confirmState,
    rejectState,
    checkInState,
    completeState,
    noShowState,
    cancelState,
    refereeState,
    rescheduleState,
    editMethodState,
    router,
  ]);

  const canRecordCash =
    booking.remainingAmount > 0 &&
    (booking.status === 'PENDING_PAYMENT' ||
      booking.status === 'CONFIRMED' ||
      booking.status === 'CHECKED_IN');
  const canCheckIn = booking.status === 'CONFIRMED';
  const canComplete = booking.status === 'CONFIRMED' || booking.status === 'CHECKED_IN';
  const canReschedule = booking.status === 'PENDING_PAYMENT' || booking.status === 'CONFIRMED';
  const canNoShow = booking.status === 'CONFIRMED';
  const canCancel = booking.status === 'PENDING_PAYMENT' || booking.status === 'CONFIRMED';

  const rescheduleMaxHours = rescheduleSchedule?.maxBookingHours ?? 3;

  function canSelectRescheduleBlock(startHour: number, hours: number): boolean {
    if (!rescheduleSchedule || !rescheduleSchedule.isOpen) return false;
    if (startHour === 22 && hours >= 2) {
      const slot22 = rescheduleSchedule.slots.find((s) => s.hour === 22);
      if (!slot22 || slot22.status !== 'AVAILABLE') return false;
      if (hours === 2) return Boolean(rescheduleSchedule.lateNightExtension?.available);
      if (hours === 3) {
        return Boolean(
          rescheduleSchedule.lateNightExtension?.available &&
            rescheduleSchedule.lateNightExtension?.thirdHourAvailable,
        );
      }
      return false;
    }
    for (let offset = 0; offset < hours; offset += 1) {
      const targetSlot = rescheduleSchedule.slots.find((s) => s.hour === startHour + offset);
      if (!targetSlot || targetSlot.status !== 'AVAILABLE') {
        return false;
      }
    }
    return true;
  }

  function computeRescheduleQuote(startHour: number | null, hours: number): number | null {
    if (startHour === null || !rescheduleSchedule) return null;
    if (!canSelectRescheduleBlock(startHour, hours)) return null;
    if (startHour === 22 && hours >= 2) {
      const slot22 = rescheduleSchedule.slots.find((s) => s.hour === 22);
      const ext = rescheduleSchedule.lateNightExtension;
      if (!slot22?.pricePerHour || !ext?.pricePerHour) return null;
      if (hours === 2) return slot22.pricePerHour + ext.pricePerHour;
      if (hours === 3 && ext.thirdHourPricePerHour != null) {
        return slot22.pricePerHour + ext.pricePerHour + ext.thirdHourPricePerHour;
      }
      return null;
    }
    let total = 0;
    for (let offset = 0; offset < hours; offset += 1) {
      const s = rescheduleSchedule.slots.find((item) => item.hour === startHour + offset);
      if (!s || s.pricePerHour === null) return null;
      total += s.pricePerHour;
    }
    return total;
  }

  const rescheduleQuotedAmount = computeRescheduleQuote(rescheduleStartHour, rescheduleHours);
  const isRescheduleSameAsCurrent =
    rescheduleStartHour !== null &&
    rescheduleDate === currentBookingDate &&
    rescheduleStartHour === currentBookingStartHour &&
    rescheduleHours === currentBookingHours;

  const customerWaUrl = buildWhatsAppUrl(
    booking.customerPhone || whatsappNumber,
    `Halo ${booking.customerName}, kami dari Admin SOB.7 Mini Soccer terkait booking kode ${booking.code}.`,
  );

  const isTerminalState = !canRecordCash && !canCheckIn && !canComplete && !canNoShow && !canCancel;
  const editablePayments =
    booking.status !== 'CANCELLED' && booking.status !== 'EXPIRED'
      ? payments.filter((p) => p.status === 'PAID' || p.status === 'PENDING')
      : [];
  const canChangePaymentMethod = editablePayments.length > 0;
  const pendingProofPayments = payments.filter(
    (p) => p.status === 'PENDING' && Boolean(p.proofSubmittedAt),
  );
  const confirmedProofPayments = payments.filter(
    (p) => p.status === 'PAID' && Boolean(p.proofViewUrl),
  );
  const hasAnyProofSection = pendingProofPayments.length > 0 || confirmedProofPayments.length > 0;

  return (
    <div className="space-y-6">
      {hasAnyProofSection ? (
        <section
          aria-label="Konfirmasi dan Bukti Pembayaran Pelanggan"
          className={cn(
            'space-y-3 rounded-2xl border-2 p-4 shadow-sm sm:p-5 print:hidden',
            pendingProofPayments.length > 0
              ? 'border-amber-300 bg-amber-50/75 dark:border-amber-500/40 dark:bg-amber-950/25'
              : 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/35 dark:bg-emerald-950/20',
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              {pendingProofPayments.length > 0 ? (
                <Clock className="size-5 shrink-0 text-amber-700 dark:text-amber-400" />
              ) : (
                <CheckCircle2 className="size-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              )}
              <div>
                <h2
                  className={cn(
                    'font-display text-sm font-extrabold sm:text-base',
                    pendingProofPayments.length > 0
                      ? 'text-amber-950 dark:text-amber-200'
                      : 'text-emerald-950 dark:text-emerald-200',
                  )}
                >
                  {pendingProofPayments.length > 0
                    ? 'Konfirmasi Pembayaran & Bukti Transfer Pelanggan'
                    : 'Bukti Pembayaran Pelanggan (Terkonfirmasi)'}
                </h2>
                <p
                  className={cn(
                    'text-xs',
                    pendingProofPayments.length > 0
                      ? 'text-amber-900 dark:text-amber-300/90'
                      : 'text-emerald-900 dark:text-emerald-300/90',
                  )}
                >
                  {pendingProofPayments.length > 0
                    ? 'Periksa mutasi rekening Owner terlebih dahulu sebelum menyetujui atau menolak bukti transfer.'
                    : 'Arsip bukti pembayaran pelanggan tetap tersimpan agar mudah dilihat kembali kapan saja.'}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {[...pendingProofPayments, ...confirmedProofPayments].map((p) => {
              const isPendingProof = p.status === 'PENDING';
              const isImageProof = Boolean(p.proofMimeType?.startsWith('image/'));
              return (
                <div
                  key={p.id}
                  className={cn(
                    'rounded-xl border bg-white p-3.5 shadow-xs dark:bg-slate-900',
                    isPendingProof
                      ? 'border-amber-200 dark:border-amber-500/40'
                      : 'border-emerald-200 dark:border-emerald-500/35',
                  )}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-start">
                      {p.proofViewUrl ? (
                        isImageProof ? (
                          <button
                            type="button"
                            onClick={() =>
                              setZoomProof({
                                url: p.proofViewUrl!,
                                title: `Bukti Transfer ${getPaymentTypeLabel(p.type)} (${booking.code})`,
                                fileName: p.proofFileName,
                                isImage: true,
                              })
                            }
                            aria-label={`Perbesar bukti transfer ${p.proofFileName ?? booking.code}`}
                            className="group relative h-24 w-32 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-1 transition hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 sm:h-24 sm:w-32"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={p.proofViewUrl}
                              alt={`Bukti transfer ${booking.code}`}
                              className="h-full w-full rounded-lg object-contain"
                            />
                            <span className="absolute inset-x-1 bottom-1 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-semibold text-white opacity-90 transition group-hover:opacity-100">
                              Perbesar
                            </span>
                          </button>
                        ) : (
                          <div className="flex h-20 w-28 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 text-center text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            <FileText className="size-5 text-blue-600 dark:text-sky-400" />
                            <span className="line-clamp-2 break-all">
                              {p.proofFileName ?? 'PDF'}
                            </span>
                          </div>
                        )
                      ) : null}

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-sky-400">
                            {getPaymentTypeLabel(p.type)} ·{' '}
                            {p.method === 'cash'
                              ? 'Tunai di Kasir'
                              : p.provider === 'manual_qris' || p.provider === 'qris_kasir'
                                ? 'QRIS (Nominal Otomatis)'
                                : 'Transfer Bank Manual'}
                          </span>
                          <PaymentRecordStatusBadge status={p.status} />
                        </div>
                        <p className="font-display text-lg font-black text-slate-900 dark:text-slate-100">
                          {formatIdr(p.amount)}
                        </p>
                        <div className="space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                          {p.proofSubmittedAt ? (
                            <p>Diunggah: {formatJakartaDateTime(p.proofSubmittedAt)} WIB</p>
                          ) : null}
                          {p.proofSenderName ? (
                            <p>
                              Pengirim:{' '}
                              <strong className="text-slate-900 dark:text-slate-100">
                                {p.proofSenderName}
                              </strong>
                            </p>
                          ) : null}
                          {p.proofNotes ? <p>Catatan pelanggan: {p.proofNotes}</p> : null}
                          {p.receivedBy ? (
                            <p>
                              Dikonfirmasi oleh:{' '}
                              <strong className="text-slate-900 dark:text-slate-100">
                                {p.receivedByName ?? p.receivedBy}
                              </strong>
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {p.proofViewUrl ? (
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <a
                          href={p.proofViewUrl}
                          target="_blank"
                          rel="noreferrer"
                          className={cn(
                            buttonVariants({ variant: 'outline', size: 'sm' }),
                            'h-8 rounded-lg px-2.5 text-xs',
                          )}
                        >
                          <ExternalLink className="mr-1.5 size-3.5" />
                          Buka File ({p.proofFileName ?? 'Bukti'})
                        </a>
                      </div>
                    ) : null}
                  </div>

                  {isPendingProof ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-amber-100 pt-3 dark:border-amber-500/20">
                      <form action={confirmAction}>
                        <input type="hidden" name="bookingCode" value={booking.code} />
                        <input type="hidden" name="paymentId" value={p.id} />
                        <Button
                          type="submit"
                          disabled={isConfirmPending || isRejectPending}
                          className="h-9 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 sm:text-sm"
                        >
                          <CheckCircle2 className="mr-1.5 size-4" />
                          {isConfirmPending ? 'Mengonfirmasi...' : 'Konfirmasi Pembayaran Diterima'}
                        </Button>
                      </form>

                      <Button
                        type="button"
                        variant="destructive"
                        disabled={isConfirmPending || isRejectPending}
                        onClick={() => {
                          setRejectTargetPaymentId(p.id);
                          setRejectReason('');
                        }}
                        className="h-9 rounded-xl px-4 text-xs font-bold sm:text-sm"
                      >
                        <XCircle className="mr-1.5 size-4" />
                        Tolak Bukti
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 2. Detail Tiket Pelanggan (Ringkas — Tombol Unduh E-Ticket & WhatsApp Pelanggan berdampingan, Tanpa QR) */}
      <div data-testid="admin-booking-ticket-section">
        <BookingReceiptCard
          overview={overviewForReceipt}
          extraNotes={cashierNoteEntries}
          showImagePreview={false}
          showCustomerInfoBanners={false}
          showPrintAndShare={false}
          compact
          extraHeaderActions={
            <a
              href={customerWaUrl}
              target="_blank"
              rel="noreferrer"
              className={cn(
                buttonVariants({ size: 'sm' }),
                'h-8.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-600',
              )}
            >
              <MessageCircle className="mr-1.5 size-3.5" />
              WhatsApp Pelanggan
            </a>
          }
        />
      </div>

      {/* 3. Inputan Nama Wasit Ringkas (Di bawah Detail Tiket Pelanggan) */}
      {booking.status === 'PENDING_PAYMENT' ||
      booking.status === 'CONFIRMED' ||
      booking.status === 'CHECKED_IN' ||
      booking.status === 'COMPLETED' ? (
        <section
          data-testid="admin-booking-referee-section"
          className="rounded-2xl border border-blue-200/90 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900 print:hidden"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                <Shield className="size-3.5" />
              </span>
              <div>
                <h2 className="font-display text-xs font-extrabold text-slate-900 dark:text-slate-100 sm:text-sm">
                  Wasit Pertandingan
                </h2>
              </div>
            </div>
            {booking.refereeName ? (
              <span
                className={cn(
                  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
                  isNoRefereeValue(booking.refereeName)
                    ? 'border-slate-300 bg-slate-100 text-slate-700'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800',
                )}
              >
                {formatRefereeDisplayLabel(booking.refereeName)}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                Belum Diisi Wasit
              </span>
            )}
          </div>

          <form action={refereeAction}>
            <input type="hidden" name="bookingCode" value={booking.code} />
            <RefereeNameField
              id="bookingDetailReferee"
              value={refereeInput}
              savedValue={booking.refereeName ?? null}
              compact
              hideHeader
              onChange={setRefereeInput}
              suggestions={refereeSuggestions}
              helperText=""
              actionSlot={
                <Button
                  type="submit"
                  disabled={isRefereePending}
                  className="h-9 w-full rounded-lg bg-blue-600 px-4 text-xs font-bold text-white shadow-xs hover:bg-blue-700 sm:w-auto"
                >
                  {isRefereePending ? 'Menyimpan...' : 'Simpan Wasit'}
                </Button>
              }
            />
          </form>
        </section>
      ) : null}

      {/* 4. Panel Aksi & Kontrol Kasir (Di bawah Inputan Nama Wasit) */}
      <div
        data-testid="admin-booking-actions-section"
        className="overflow-hidden rounded-2xl border border-blue-200/80 bg-white shadow-md shadow-blue-950/[0.04] dark:border-slate-800 dark:bg-slate-900 print:hidden"
      >
        <div
          style={{ backgroundColor: '#020817' }}
          className="relative overflow-hidden bg-gradient-to-r from-[#020817] via-[#0a1d56] to-[#1d4ed8] px-4 py-3.5 text-white sm:px-5"
        >
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex size-8 items-center justify-center rounded-xl bg-white/15 text-sky-200">
                <ShieldCheck className="size-4" />
              </span>
              <div>
                <h2 className="font-display text-sm font-black tracking-tight sm:text-base">
                  Panel Aksi &amp; Kontrol Kasir ({booking.code})
                </h2>
                <p className="text-[11px] text-blue-100/85">
                  Pelanggan: <strong>{booking.customerName}</strong> ({booking.customerPhone})
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <BookingStatusBadge status={booking.status} />
              <PaymentStatusBadge status={booking.paymentStatus} />
              <span
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-extrabold',
                  booking.remainingAmount > 0
                    ? 'border border-amber-300/60 bg-amber-400/20 text-amber-200'
                    : 'border border-emerald-300/60 bg-emerald-500/20 text-emerald-200',
                )}
              >
                {booking.remainingAmount > 0
                  ? `Sisa ${formatIdr(booking.remainingAmount)}`
                  : 'Lunas'}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          {cashierNoteEntries.length > 0 ? (
            <div
              data-testid="admin-booking-cashier-notes"
              className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950"
            >
              <StickyNote className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">Catatan Booking / Kasir</p>
                <p className="mt-0.5 text-amber-900">{cashierNoteEntries.join(' · ')}</p>
              </div>
            </div>
          ) : null}

          <div>
            <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Aksi Pembayaran &amp; Operasional Lapangan
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
              {canRecordCash ? (
                <Button
                  type="button"
                  onClick={() => {
                    setCashAmount(String(booking.remainingAmount));
                    setCashOpen(true);
                  }}
                  className="h-11 rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 px-5 text-sm font-bold text-white shadow-md shadow-blue-600/20 hover:from-blue-700 hover:to-blue-800"
                >
                  <Wallet className="mr-2 size-4" />
                  Catat Pembayaran (Tunai / Transfer)
                </Button>
              ) : null}

              {canCheckIn ? (
                <form action={checkInAction} className="w-full sm:w-auto">
                  <input type="hidden" name="bookingCode" value={booking.code} />
                  <input type="hidden" name="refereeName" value={refereeInput} />
                  <Button
                    type="submit"
                    disabled={isCheckInPending}
                    className="h-11 w-full rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-md shadow-emerald-600/20 hover:bg-emerald-700 lg:w-auto"
                  >
                    <CheckCircle2 className="mr-2 size-4" />
                    {isCheckInPending ? 'Memproses...' : 'Check-in'}
                  </Button>
                </form>
              ) : null}

              {canComplete ? (
                <form action={completeAction} className="w-full sm:w-auto">
                  <input type="hidden" name="bookingCode" value={booking.code} />
                  <Button
                    type="submit"
                    disabled={isCompletePending}
                    className="h-11 w-full rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white shadow-md shadow-indigo-600/20 hover:bg-indigo-700 lg:w-auto"
                  >
                    <Flag className="mr-2 size-4" />
                    {isCompletePending ? 'Menyimpan...' : 'Tandai Selesai'}
                  </Button>
                </form>
              ) : null}

              {canReschedule ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setRescheduleDate(
                      currentBookingDate >= todayJakarta ? currentBookingDate : todayJakarta,
                    );
                    setRescheduleHours(currentBookingHours);
                    setRescheduleStartHour(null);
                    setRescheduleReason('');
                    setRescheduleFetchState(null);
                    setRescheduleOpen(true);
                  }}
                  className="h-11 rounded-xl border-2 border-sky-300 bg-sky-50 px-5 text-sm font-bold text-sky-900 hover:border-sky-400 hover:bg-sky-100"
                >
                  <CalendarClock className="mr-2 size-4 text-sky-700" />
                  Pindah Jam / Jadwal
                </Button>
              ) : null}

              {canChangePaymentMethod ? (
                <Button
                  type="button"
                  variant="outline"
                  data-testid="actions-change-payment-method-btn"
                  onClick={() => {
                    const initialTarget = editablePayments[0]!;
                    setEditMethodTarget(initialTarget);
                    setEditMethodChannel(resolvePaymentChannel(initialTarget));
                    setEditMethodReason('');
                  }}
                  className="h-11 rounded-xl border-2 border-indigo-300 bg-indigo-50 px-5 text-sm font-bold text-indigo-900 shadow-xs hover:border-indigo-400 hover:bg-indigo-100"
                >
                  <ArrowLeftRight className="mr-2 size-4 text-indigo-700" />
                  Ubah Metode Bayar
                </Button>
              ) : null}

              {booking.paidAmount > 0 || booking.paymentStatus === 'PAID' ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setReceiptTarget({ booking })}
                  className="h-11 rounded-xl border-2 border-slate-300 bg-white px-5 text-sm font-bold text-slate-800 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-800"
                >
                  <Printer className="mr-2 size-4 text-blue-600" />
                  Cetak Struk Thermal
                </Button>
              ) : null}
            </div>
          </div>

          {canNoShow || canCancel ? (
            <div className="border-t border-slate-100 pt-3.5">
              <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-rose-700/80">
                Penanganan Khusus &amp; Pembatalan
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
                {canNoShow ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setNoShowOpen(true)}
                    className="h-11 rounded-xl border-2 border-amber-300 bg-amber-50 px-5 text-sm font-bold text-amber-900 hover:border-amber-400 hover:bg-amber-100"
                  >
                    <UserX className="mr-2 size-4 text-amber-700" />
                    Tandai Tidak Hadir
                  </Button>
                ) : null}

                {canCancel ? (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => setCancelOpen(true)}
                    className="h-11 rounded-xl bg-rose-600 px-5 text-sm font-bold text-white shadow-md shadow-rose-600/20 hover:bg-rose-700"
                  >
                    <Ban className="mr-2 size-4" />
                    Batalkan Booking
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {isTerminalState ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-600">
              Booking berada pada status{' '}
              <strong>{getBookingStatusMeta(booking.status).label}</strong>. Seluruh aksi
              operasional check-in/pelunasan telah selesai atau ditutup.
            </div>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 print:hidden">
        <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-emerald-500 to-blue-600" />
          <div className="p-5">
            <h2 className="font-display text-base font-extrabold text-slate-900">
              Detail Pembayaran &amp; Penerima
            </h2>
            {payments.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">Belum ada catatan pembayaran.</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {payments.map((p) => (
                  <div key={p.id} className="rounded-lg border border-slate-100 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {getPaymentTypeLabel(p.type)} ·{' '}
                        {p.method === 'cash'
                          ? 'Tunai di Kasir'
                          : p.provider === 'manual_transfer'
                            ? 'Transfer Bank (Owner)'
                            : p.provider === 'manual_qris'
                              ? 'QRIS (Konfirmasi Admin)'
                              : p.provider === 'manual_transfer_kasir'
                                ? 'Transfer Bank (Kasir)'
                                : p.provider === 'qris_kasir'
                                  ? 'QRIS di Kasir'
                                  : (p.provider ?? 'Transfer Bank')}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{formatIdr(p.amount)}</span>
                        <PaymentRecordStatusBadge status={p.status} />
                      </div>
                    </div>
                    <p className="mt-1 text-slate-500">
                      Waktu: {formatJakartaDateTime(p.paidAt ?? p.createdAt)}
                    </p>
                    {p.proofSenderName ? (
                      <p className="mt-0.5 text-slate-600">
                        Pengirim transfer: <strong>{p.proofSenderName}</strong>
                      </p>
                    ) : null}
                    {p.proofRejectedReason ? (
                      <p className="mt-0.5 text-rose-700">Ditolak: {p.proofRejectedReason}</p>
                    ) : null}
                    {p.proofViewUrl ? (
                      <div className="mt-2 flex items-center gap-2.5 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-700 dark:bg-slate-800/60">
                        {p.proofMimeType?.startsWith('image/') ? (
                          <button
                            type="button"
                            onClick={() =>
                              setZoomProof({
                                url: p.proofViewUrl!,
                                title: `Bukti Transfer ${getPaymentTypeLabel(p.type)} (${booking.code})`,
                                fileName: p.proofFileName,
                                isImage: true,
                              })
                            }
                            aria-label={`Pratinjau bukti ${p.proofFileName ?? p.id}`}
                            className="h-12 w-16 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-white p-0.5 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={p.proofViewUrl}
                              alt={`Bukti ${p.proofFileName ?? booking.code}`}
                              className="h-full w-full rounded object-contain"
                            />
                          </button>
                        ) : (
                          <FileText className="size-4 shrink-0 text-blue-600 dark:text-sky-400" />
                        )}
                        <div className="min-w-0 flex-1">
                          <a
                            href={p.proofViewUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline dark:text-sky-400"
                          >
                            <ExternalLink className="size-3 shrink-0" />
                            <span>Lihat Bukti Transfer</span>
                          </a>
                          {p.proofFileName ? (
                            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {p.proofFileName}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                    {p.receivedBy ? (
                      <p className="mt-0.5 text-slate-600">
                        Diterima/Dikonfirmasi oleh:{' '}
                        <strong>{p.receivedByName ?? p.receivedBy}</strong>
                      </p>
                    ) : null}
                    {p.cashierNotes ? (
                      <p className="mt-0.5 text-slate-700">
                        Catatan kasir: <strong>{p.cashierNotes}</strong>
                      </p>
                    ) : null}
                    {(p.status === 'PAID' || p.status === 'PENDING') &&
                    booking.status !== 'CANCELLED' &&
                    booking.status !== 'EXPIRED' ? (
                      <div className="mt-3 flex flex-col gap-2 rounded-lg border border-indigo-100 bg-indigo-50/55 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-[11px] font-medium text-indigo-900/85">
                          Salah pilih Tunai, Transfer, atau QRIS?
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Ubah metode pembayaran ${getPaymentTypeLabel(p.type)} ${formatIdr(p.amount)}`}
                          onClick={() => {
                            const currentChannel = resolvePaymentChannel(p);
                            setEditMethodTarget(p);
                            setEditMethodChannel(currentChannel);
                            setEditMethodReason('');
                          }}
                          className="h-8.5 w-full rounded-lg border-2 border-indigo-300 bg-white px-3 text-xs font-extrabold text-indigo-800 shadow-2xs hover:border-indigo-400 hover:bg-indigo-100 sm:w-auto"
                        >
                          <ArrowLeftRight className="mr-1.5 size-3.5 text-indigo-700" />
                          Ubah Metode Bayar
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}

            {booking.remainingAmount > 0 && !isTerminalState ? (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <QrisDynamicCard
                  amount={
                    booking.status === 'PENDING_PAYMENT'
                      ? (overviewForReceipt.activePendingPayment?.amount ??
                        booking.plannedPayAmount ??
                        booking.remainingAmount)
                      : booking.remainingAmount
                  }
                  bookingCode={booking.code}
                  customerName={booking.customerName}
                  paymentLabel={
                    booking.status === 'PENDING_PAYMENT'
                      ? 'QRIS Tagihan Awal / DP'
                      : 'QRIS Sisa Tagihan Pelunasan'
                  }
                  showDownload
                  compact
                  helperText="QRIS ini otomatis memuat nominal tagihan pelanggan di atas dan siap diunduh (PNG) atau dipindai langsung."
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-blue-600 to-sky-400" />
          <div className="p-5">
            <h2 className="font-display text-base font-extrabold text-slate-900">
              Riwayat Perubahan Status
            </h2>
            {statusHistory.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">Belum ada riwayat perubahan status.</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {statusHistory.map((h) => (
                  <div key={h.id} className="rounded-lg border border-slate-100 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {h.fromStatus ? `${getBookingStatusMeta(h.fromStatus).label} -> ` : ''}
                        {getBookingStatusMeta(h.toStatus).label}
                      </span>
                      <span className="text-slate-400">{formatJakartaDateTime(h.createdAt)}</span>
                    </div>
                    {h.reason ? <p className="mt-1 text-slate-600">Alasan: {h.reason}</p> : null}
                    {h.changedByName ? (
                      <p className="mt-0.5 text-slate-500">Oleh: {h.changedByName}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dialog Pembayaran Tunai / Transfer / QRIS */}
      <Dialog open={cashOpen} onOpenChange={setCashOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Catat Pembayaran Kasir ({booking.code})</DialogTitle>
            <DialogDescription>
              Sisa tagihan saat ini: {formatIdr(booking.remainingAmount)}. Pilih metode pembayaran
              Tunai, Transfer Manual, atau QRIS (nominal otomatis).
            </DialogDescription>
          </DialogHeader>
          <form action={cashAction} className="space-y-4">
            <input type="hidden" name="bookingCode" value={booking.code} />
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
            {cashMethod === 'transfer' ? (
              <div
                data-testid="cash-dialog-owner-bank"
                className="rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 text-xs text-slate-800"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="flex items-center gap-1.5 font-bold text-blue-950">
                      <Landmark className="size-3.5 text-blue-600" />
                      Rekening Owner (Transfer Bank)
                    </p>
                    <p className="font-semibold text-slate-700">{ownerBankAccount.bankName}</p>
                    <p className="font-mono text-base font-black tracking-wide text-slate-950">
                      {ownerBankAccount.accountNumber}
                    </p>
                    <p className="text-slate-600">
                      a.n. <strong className="text-slate-900">{ownerBankAccount.accountHolder}</strong>
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="shrink-0 border-blue-300 bg-white text-blue-700 hover:bg-blue-100"
                    onClick={async () => {
                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                        await navigator.clipboard.writeText(ownerBankAccount.accountNumber);
                        setCopiedBankNo(true);
                        toast.success('Nomor rekening Owner disalin.');
                        setTimeout(() => setCopiedBankNo(false), 2000);
                      }
                    }}
                  >
                    {copiedBankNo ? (
                      <>
                        <Check className="mr-1 size-3 text-emerald-600" />
                        Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="mr-1 size-3" />
                        Salin No. Rek
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ) : cashMethod === 'qris' ? (
              <QrisDynamicCard
                amount={Number(cashAmount) || booking.remainingAmount}
                bookingCode={booking.code}
                customerName={booking.customerName}
                paymentLabel={
                  booking.paidAmount > 0 ? 'QRIS Pelunasan Tagihan' : 'QRIS Pembayaran Booking'
                }
                showDownload
                stacked
                helperText="Pelanggan dapat scan QRIS ini di tempat atau Admin dapat mengunduh file PNG untuk dikirim ke pelanggan."
              />
            ) : null}
            <Field>
              <FieldLabel htmlFor="detailCashAmount">
                Nominal Diterima (
                {cashMethod === 'transfer'
                  ? 'Transfer Bank'
                  : cashMethod === 'qris'
                    ? 'QRIS'
                    : 'Tunai'}
                ) (Rp)
              </FieldLabel>
              <Input
                id="detailCashAmount"
                name="amount"
                type="number"
                min={1}
                max={booking.remainingAmount}
                required
                value={cashAmount}
                onChange={(e) => setCashAmount(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="detailCashNotes">Catatan (opsional)</FieldLabel>
              <Input id="detailCashNotes" name="notes" placeholder="Catatan pembayaran kasir" />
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
              <Button type="button" variant="outline" onClick={() => setCashOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={isCashPending}>
                {isCashPending ? 'Menyimpan...' : 'Simpan Pembayaran'}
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
        initialPayments={payments}
        venueName={detail.venueName}
        venueAddress={detail.venueAddress}
        whatsappNumber={whatsappNumber}
        justPaidMessage={receiptTarget?.justPaidMessage}
      />

      {/* Dialog Tidak Hadir */}
      <Dialog open={noShowOpen} onOpenChange={setNoShowOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tandai Pelanggan Tidak Hadir</DialogTitle>
            <DialogDescription>
              Pelanggan tidak datang hingga melewati jadwal main. Pembayaran/DP tidak dikembalikan.
            </DialogDescription>
          </DialogHeader>
          <form action={noShowAction} className="space-y-4">
            <input type="hidden" name="bookingCode" value={booking.code} />
            <Field>
              <FieldLabel htmlFor="noShowReason">Catatan</FieldLabel>
              <Input
                id="noShowReason"
                name="reason"
                defaultValue="Pelanggan tidak hadir tanpa konfirmasi"
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setNoShowOpen(false)}>
                Batal
              </Button>
              <Button type="submit" variant="destructive" disabled={isNoShowPending}>
                {isNoShowPending ? 'Menyimpan...' : 'Konfirmasi Tidak Hadir'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Pembatalan Admin Tanpa Refund */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batalkan Booking ({booking.code})</DialogTitle>
            <DialogDescription>
              Pembatalan oleh admin melepaskan slot kembali untuk pemesanan baru.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" />
              <p>
                <strong>Kebijakan Tanpa Refund:</strong> DP atau pembayaran yang sudah masuk sebesar{' '}
                <strong>{formatIdr(booking.paidAmount)}</strong> tidak dikembalikan (hangus sesuai
                kebijakan venue).
              </p>
            </div>
          </div>
          <form action={cancelAction} className="space-y-4">
            <input type="hidden" name="bookingCode" value={booking.code} />
            <Field>
              <FieldLabel htmlFor="cancelReason">Alasan Pembatalan *</FieldLabel>
              <Input
                id="cancelReason"
                name="reason"
                required
                minLength={5}
                placeholder="Minimal 5 karakter (misal: Permintaan pelanggan via WA)"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </Field>
            <label className="flex items-start gap-2 text-xs text-slate-700">
              <input type="checkbox" name="confirmNoRefund" required className="mt-0.5" />
              <span>
                Saya memahami dan mengonfirmasi bahwa <strong>DP tidak dikembalikan</strong>.
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCancelOpen(false)}>
                Kembali
              </Button>
              <Button type="submit" variant="destructive" disabled={isCancelPending}>
                {isCancelPending ? 'Membatalkan...' : 'Konfirmasi Batalkan Booking'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Penolakan Bukti Transfer */}
      <Dialog
        open={rejectTargetPaymentId !== null}
        onOpenChange={(open) => !open && setRejectTargetPaymentId(null)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Tolak Bukti Transfer ({booking.code})</DialogTitle>
            <DialogDescription>
              Pilih alasan cepat atau tulis alasan penolakan khusus. Alasan ini akan langsung tampil
              di halaman pelanggan agar mereka dapat mengunggah ulang bukti yang benar.
            </DialogDescription>
          </DialogHeader>
          <form action={rejectAction} className="space-y-4">
            <input type="hidden" name="bookingCode" value={booking.code} />
            <input type="hidden" name="paymentId" value={rejectTargetPaymentId ?? ''} />

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">Pilih Alasan Cepat:</p>
              <div className="flex flex-wrap gap-1.5">
                {REJECT_PROOF_REASON_PRESETS.map((preset) => {
                  const isActive = rejectReason.trim() === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRejectReason(preset)}
                      className={cn(
                        'rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition-colors',
                        isActive
                          ? 'border-rose-500 bg-rose-600 text-white shadow-xs'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-900',
                      )}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            <Field>
              <FieldLabel htmlFor="rejectTransferReason">Alasan Penolakan *</FieldLabel>
              <textarea
                id="rejectTransferReason"
                name="reason"
                required
                minLength={3}
                maxLength={240}
                rows={3}
                placeholder="Pilih alasan di atas atau tulis penjelasan singkat (contoh: Dana belum masuk mutasi / nominal transfer kurang Rp50.000)"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRejectTargetPaymentId(null)}
              >
                Batal
              </Button>
              <Button type="submit" variant="destructive" disabled={isRejectPending}>
                {isRejectPending ? 'Menolak...' : 'Tolak Bukti Transfer'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Pindah Jam / Jadwal Booking (Khusus Admin) */}
      <Dialog open={rescheduleOpen} onOpenChange={setRescheduleOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarClock className="size-5 text-sky-600" />
              <span>Pindah Jam Booking ({booking.code})</span>
            </DialogTitle>
            <DialogDescription>
              Pindahkan jadwal booking ke jam kosong lain di hari yang sama, hari besok, atau hari
              ke depannya.
            </DialogDescription>
          </DialogHeader>

          <form action={rescheduleAction} className="space-y-4">
            <input type="hidden" name="bookingCode" value={booking.code} />
            <input type="hidden" name="date" value={rescheduleDate} />
            <input type="hidden" name="startHour" value={rescheduleStartHour ?? ''} />
            <input type="hidden" name="hours" value={rescheduleHours} />

            {/* Jadwal Saat Ini */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
              <div>
                <p className="font-semibold text-slate-500">Jadwal Saat Ini</p>
                <p className="font-bold text-slate-900">
                  {formatJakartaSchedule(booking.startAt, booking.endAt)} ({currentBookingHours}{' '}
                  jam)
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold text-slate-500">Harga Saat Ini</p>
                <p className="font-mono font-extrabold text-slate-900">
                  {formatIdr(booking.totalAmount)}
                </p>
              </div>
            </div>

            {/* Pilih Tanggal Tujuan + Durasi */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <FieldLabel htmlFor="rescheduleTargetDate">Tanggal Tujuan *</FieldLabel>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Hari Ini', value: todayJakarta },
                    { label: 'Besok', value: tomorrowJakarta },
                    { label: 'Lusa', value: dayAfterTomorrowJakarta },
                  ].map((quick) => (
                    <button
                      key={quick.value}
                      type="button"
                      onClick={() => {
                        setRescheduleDate(quick.value);
                        setRescheduleStartHour(null);
                      }}
                      className={cn(
                        'rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors',
                        rescheduleDate === quick.value
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50',
                      )}
                    >
                      {quick.label}
                    </button>
                  ))}
                </div>
                <Input
                  id="rescheduleTargetDate"
                  type="date"
                  min={todayJakarta}
                  value={rescheduleDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      setRescheduleDate(e.target.value);
                      setRescheduleStartHour(null);
                    }
                  }}
                />
              </div>

              <div className="space-y-2">
                <FieldLabel>Durasi Bermain</FieldLabel>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from({ length: Math.max(1, Math.min(3, rescheduleMaxHours)) }, (_, i) => i + 1).map(
                    (dur) => (
                      <button
                        key={dur}
                        type="button"
                        onClick={() => {
                          setRescheduleHours(dur);
                          setRescheduleStartHour(null);
                        }}
                        className={cn(
                          'rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors',
                          rescheduleHours === dur
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50',
                        )}
                      >
                        {dur} Jam
                      </button>
                    ),
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Klik jam mulai yang kosong di bawah; sistem otomatis memilih blok{' '}
                  <strong>{rescheduleHours} jam</strong> berurutan.
                </p>
              </div>
            </div>

            {/* Daftar Jam Kosong */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700">
                  Pilih Jam Kosong · {formatJakartaDate(`${rescheduleDate}T12:00:00+07:00`)}
                </span>
                {rescheduleSchedule?.isOpen ? (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
                    {rescheduleSchedule.slots.filter((s) => s.status === 'AVAILABLE').length} slot
                    kosong
                  </span>
                ) : null}
              </div>

              {rescheduleLoading ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-14 animate-pulse rounded-xl border border-slate-200 bg-slate-100"
                    />
                  ))}
                </div>
              ) : rescheduleFetchError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {rescheduleFetchError}
                </div>
              ) : !rescheduleSchedule?.isOpen ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                  Lapangan tutup pada tanggal yang dipilih.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                  {rescheduleSchedule.slots.map((slot) => {
                    const isStartSelectable = canSelectRescheduleBlock(slot.hour, rescheduleHours);
                    const isPartOfSelected =
                      rescheduleStartHour !== null &&
                      slot.hour >= rescheduleStartHour &&
                      slot.hour < rescheduleStartHour + rescheduleHours;
                    const isCurrentHour =
                      rescheduleDate === currentBookingDate &&
                      slot.hour >= currentBookingStartHour &&
                      slot.hour < currentBookingStartHour + currentBookingHours;

                    return (
                      <button
                        key={slot.hour}
                        type="button"
                        disabled={!isStartSelectable}
                        onClick={() => setRescheduleStartHour(slot.hour)}
                        className={cn(
                          'flex flex-col justify-between rounded-xl border border-l-4 p-2.5 text-left transition-all',
                          isPartOfSelected
                            ? 'border-blue-600 border-l-blue-900 bg-blue-600 text-white shadow-sm'
                            : isStartSelectable
                              ? 'border-emerald-200 border-l-emerald-500 bg-white text-slate-900 hover:border-blue-400 hover:bg-blue-50/60'
                              : 'cursor-not-allowed border-slate-200 border-l-slate-300 bg-slate-100/80 text-slate-400',
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-xs font-extrabold">{slot.label}</span>
                          {isPartOfSelected ? (
                            <Check className="size-3.5 text-white" />
                          ) : !isStartSelectable ? (
                            <Lock className="size-3 text-slate-400" />
                          ) : null}
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-1 text-[10px]">
                          <span
                            className={cn(
                              'font-bold',
                              isPartOfSelected
                                ? 'text-blue-100'
                                : isStartSelectable
                                  ? 'text-emerald-700'
                                  : 'text-slate-400',
                            )}
                          >
                            {slot.status === 'AVAILABLE'
                              ? slot.pricePerHour
                                ? formatIdr(slot.pricePerHour)
                                : 'Kosong'
                              : (slot.reason ?? 'Terisi')}
                          </span>
                          {isCurrentHour ? (
                            <span
                              className={cn(
                                'rounded px-1 py-0.5 text-[9px] font-bold',
                                isPartOfSelected
                                  ? 'bg-white/20 text-white'
                                  : 'bg-sky-100 text-sky-800',
                              )}
                            >
                              Lama
                            </span>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Ringkasan Jadwal Baru & Perbandingan Harga */}
            {rescheduleStartHour !== null ? (
              <div
                data-testid="reschedule-preview-box"
                className="space-y-1.5 rounded-xl border border-blue-200 bg-blue-50/75 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-1.5 font-extrabold text-blue-950">
                  <span>Jadwal Baru:</span>
                  <span>{formatJakartaDate(`${rescheduleDate}T12:00:00+07:00`)}</span>
                  <ArrowRight className="size-3.5 text-blue-600" />
                  <span className="font-mono">
                    {formatClockRange(rescheduleStartHour, rescheduleHours, '–')} WIB (
                    {rescheduleHours} jam)
                  </span>
                </div>
                {rescheduleQuotedAmount !== null ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700">
                    <span>
                      Tarif Baru:{' '}
                      <strong className="font-mono text-slate-900">
                        {formatIdr(rescheduleQuotedAmount)}
                      </strong>
                      {rescheduleQuotedAmount !== booking.totalAmount ? (
                        <span
                          className={cn(
                            'ml-1.5 font-bold',
                            rescheduleQuotedAmount > booking.totalAmount
                              ? 'text-amber-700'
                              : 'text-emerald-700',
                          )}
                        >
                          (
                          {rescheduleQuotedAmount > booking.totalAmount ? '+' : '-'}
                          {formatIdr(Math.abs(rescheduleQuotedAmount - booking.totalAmount))} dari
                          tarif lama)
                        </span>
                      ) : (
                        <span className="ml-1.5 text-emerald-700">(Tarif sama)</span>
                      )}
                    </span>
                    <span className="font-semibold">
                      Sudah dibayar: {formatIdr(booking.paidAmount)} · Sisa baru:{' '}
                      <strong>
                        {formatIdr(Math.max(0, rescheduleQuotedAmount - booking.paidAmount))}
                      </strong>
                    </span>
                  </div>
                ) : null}
                {isRescheduleSameAsCurrent ? (
                  <p className="font-bold text-amber-800">
                    Jadwal yang dipilih sama persis dengan jadwal saat ini. Pilih jam atau tanggal
                    lain.
                  </p>
                ) : null}
              </div>
            ) : null}

            <Field>
              <FieldLabel htmlFor="rescheduleReason">Alasan Pindah Jam (opsional)</FieldLabel>
              <Input
                id="rescheduleReason"
                name="reason"
                maxLength={240}
                placeholder="Contoh: Permintaan pelanggan ganti ke jam malam / hujan deras"
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
              />
            </Field>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setRescheduleOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={
                  isReschedulePending ||
                  rescheduleStartHour === null ||
                  isRescheduleSameAsCurrent ||
                  rescheduleQuotedAmount === null
                }
                className="bg-blue-600 font-bold text-white hover:bg-blue-700"
              >
                {isReschedulePending ? 'Memindahkan...' : 'Simpan Pindah Jam'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Ubah Metode Pembayaran */}
      <Dialog
        open={editMethodTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditMethodTarget(null);
            setEditMethodReason('');
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="inline-flex size-8 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                <ArrowLeftRight className="size-4" />
              </span>
              <span>Ubah Metode Pembayaran ({booking.code})</span>
            </DialogTitle>
            <DialogDescription>
              Pindahkan metode pembayaran jika pelanggan beralih antara Tunai, Transfer Bank, atau
              QRIS. Nominal dan status lunas tetap sama.
            </DialogDescription>
          </DialogHeader>
          {editMethodTarget ? (
            <form action={editMethodAction} className="space-y-4">
              <input type="hidden" name="bookingCode" value={booking.code} />
              <input type="hidden" name="paymentId" value={editMethodTarget.id} />
              <input type="hidden" name="paymentMethod" value={editMethodChannel} />

              {editablePayments.length > 1 ? (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700">Pilih Transaksi Pembayaran</p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {editablePayments.map((payItem) => {
                      const isActiveItem = payItem.id === editMethodTarget.id;
                      return (
                        <button
                          key={payItem.id}
                          type="button"
                          onClick={() => {
                            setEditMethodTarget(payItem);
                            setEditMethodChannel(resolvePaymentChannel(payItem));
                            setEditMethodReason('');
                          }}
                          className={cn(
                            'rounded-xl border px-3 py-2 text-left text-xs transition-all',
                            isActiveItem
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-950 ring-2 ring-indigo-100'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300',
                          )}
                        >
                          <p className="font-bold">{getPaymentTypeLabel(payItem.type)}</p>
                          <p className="mt-0.5 font-mono font-semibold text-slate-900">
                            {formatIdr(payItem.amount)}{' '}
                            <span className="font-sans font-normal text-slate-500">
                              · {getChannelDisplayLabel(resolvePaymentChannel(payItem))}
                            </span>
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div
                data-testid="edit-payment-method-summary"
                className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800">
                    {getPaymentTypeLabel(editMethodTarget.type)}
                  </span>
                  <span className="font-mono text-base font-black text-slate-950">
                    {formatIdr(editMethodTarget.amount)}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-slate-600">
                  <span>Metode saat ini:</span>
                  <strong className="rounded-md bg-white px-2 py-0.5 text-slate-900 shadow-2xs ring-1 ring-slate-200">
                    {getChannelDisplayLabel(resolvePaymentChannel(editMethodTarget))}
                  </strong>
                  {editMethodChannel !== resolvePaymentChannel(editMethodTarget) ? (
                    <>
                      <ArrowRight className="size-3.5 text-indigo-600" />
                      <strong
                        data-testid="edit-payment-method-preview"
                        className="rounded-md bg-indigo-600 px-2 py-0.5 text-white shadow-2xs"
                      >
                        {getChannelDisplayLabel(editMethodChannel)}
                      </strong>
                    </>
                  ) : null}
                </div>
              </div>

              <Field>
                <FieldLabel>Pilih Metode Pembayaran Baru</FieldLabel>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { channel: 'cash', Icon: Wallet },
                      { channel: 'transfer', Icon: Landmark },
                      { channel: 'qris', Icon: QrCode },
                    ] as const
                  ).map(({ channel, Icon }) => {
                    const isCurrent = resolvePaymentChannel(editMethodTarget) === channel;
                    const isSelected = editMethodChannel === channel;
                    return (
                      <button
                        key={channel}
                        type="button"
                        onClick={() => setEditMethodChannel(channel)}
                        className={cn(
                          'flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl border-2 px-2 py-2.5 text-center text-xs font-bold transition-all',
                          isSelected
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60',
                        )}
                      >
                        <Icon
                          className={cn(
                            'size-4',
                            isSelected ? 'text-white' : 'text-indigo-600',
                          )}
                        />
                        <span>{getChannelDisplayLabel(channel)}</span>
                        {isCurrent ? (
                          <span
                            className={cn(
                              'rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider',
                              isSelected
                                ? 'bg-white/20 text-white'
                                : 'bg-slate-100 text-slate-500',
                            )}
                          >
                            Saat ini
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </Field>

              {editMethodChannel === 'transfer' ? (
                <div
                  data-testid="edit-method-owner-bank"
                  className="rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 text-xs text-slate-800"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="flex items-center gap-1.5 font-bold text-blue-950">
                        <Landmark className="size-3.5 text-blue-600" />
                        Rekening Owner (Transfer Bank)
                      </p>
                      <p className="font-semibold text-slate-700">{ownerBankAccount.bankName}</p>
                      <p className="font-mono text-base font-black tracking-wide text-slate-950">
                        {ownerBankAccount.accountNumber}
                      </p>
                      <p className="text-slate-600">
                        a.n.{' '}
                        <strong className="text-slate-900">{ownerBankAccount.accountHolder}</strong>
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      className="shrink-0 border-blue-300 bg-white text-blue-700 hover:bg-blue-100"
                      onClick={async () => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          await navigator.clipboard.writeText(ownerBankAccount.accountNumber);
                          setCopiedBankNo(true);
                          toast.success('Nomor rekening Owner disalin.');
                          setTimeout(() => setCopiedBankNo(false), 2000);
                        }
                      }}
                    >
                      {copiedBankNo ? (
                        <>
                          <Check className="mr-1 size-3 text-emerald-600" />
                          Tersalin
                        </>
                      ) : (
                        <>
                          <Copy className="mr-1 size-3" />
                          Salin No. Rek
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              ) : editMethodChannel === 'qris' ? (
                <QrisDynamicCard
                  amount={editMethodTarget.amount}
                  bookingCode={booking.code}
                  customerName={booking.customerName}
                  paymentLabel={`QRIS ${getPaymentTypeLabel(editMethodTarget.type)}`}
                  showDownload
                  stacked
                  helperText="Pelanggan dapat memindai QRIS nominal otomatis ini di tempat atau Admin dapat mengunduhnya."
                />
              ) : null}

              <Field>
                <FieldLabel htmlFor="editPaymentMethodReason">
                  Alasan Perubahan (opsional)
                </FieldLabel>
                <Input
                  id="editPaymentMethodReason"
                  name="reason"
                  maxLength={240}
                  placeholder="Contoh: Pelanggan jadi membayar menggunakan QRIS"
                  value={editMethodReason}
                  onChange={(e) => setEditMethodReason(e.target.value)}
                />
              </Field>

              <p className="rounded-lg border border-sky-200 bg-sky-50/80 px-3 py-2 text-[11px] font-medium text-sky-900">
                Perubahan metode pembayaran otomatis disinkronkan ke riwayat transaksi, struk
                thermal, serta laporan Admin &amp; Owner (termasuk ekspor PDF/Excel/CSV).
              </p>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditMethodTarget(null);
                    setEditMethodReason('');
                  }}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={
                    isEditMethodPending ||
                    editMethodChannel === resolvePaymentChannel(editMethodTarget)
                  }
                  className="bg-indigo-600 font-bold text-white hover:bg-indigo-700"
                >
                  {isEditMethodPending ? 'Menyimpan...' : 'Simpan Perubahan Metode'}
                </Button>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Dialog Perbesar Bukti Transfer */}
      <Dialog open={zoomProof !== null} onOpenChange={(open) => !open && setZoomProof(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{zoomProof?.title ?? 'Bukti Pembayaran'}</DialogTitle>
            {zoomProof?.fileName ? (
              <DialogDescription>{zoomProof.fileName}</DialogDescription>
            ) : null}
          </DialogHeader>
          {zoomProof?.isImage ? (
            <div className="max-h-[70vh] overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-900">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomProof.url}
                alt={zoomProof.fileName ?? zoomProof.title}
                className="mx-auto max-h-[64vh] w-auto rounded-lg object-contain"
              />
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            {zoomProof ? (
              <a
                href={zoomProof.url}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                <ExternalLink className="mr-1.5 size-3.5" />
                Buka di Tab Baru
              </a>
            ) : null}
            <Button type="button" size="sm" onClick={() => setZoomProof(null)}>
              Tutup
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
