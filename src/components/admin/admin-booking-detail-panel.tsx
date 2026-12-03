'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Flag,
  MessageCircle,
  Printer,
  ShieldCheck,
  UserX,
  Wallet,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { formatIdr, formatJakartaDateTime } from '@/lib/format';
import { getBookingStatusMeta, getPaymentTypeLabel } from '@/lib/labels';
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
  type AdminActionState,
} from '@/modules/admin/actions';
import type { AdminBookingDetail, AdminBookingItem } from '@/modules/admin/booking-service';
import type { BookingPaymentOverview } from '@/modules/payment/service';
import { ThermalReceiptDialog } from '@/components/admin/thermal-receipt-dialog';
import { BookingReceiptCard } from '@/components/booking/booking-receipt-card';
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

export function AdminBookingDetailPanel({
  detail,
  overviewForReceipt,
}: {
  detail: AdminBookingDetail;
  overviewForReceipt: BookingPaymentOverview;
}) {
  const router = useRouter();
  const { booking, payments, statusHistory, whatsappNumber } = detail;

  const [cashOpen, setCashOpen] = useState(false);
  const [cashAmount, setCashAmount] = useState(String(booking.remainingAmount));
  const [cashMethod, setCashMethod] = useState<'cash' | 'transfer'>('cash');
  const [autoPrintAfterCash, setAutoPrintAfterCash] = useState(true);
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
        setCashOpen(false);
        setCancelOpen(false);
        setNoShowOpen(false);
        setRejectTargetPaymentId(null);
        setRejectReason('');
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
    router,
  ]);

  const canRecordCash =
    booking.remainingAmount > 0 &&
    (booking.status === 'PENDING_PAYMENT' ||
      booking.status === 'CONFIRMED' ||
      booking.status === 'CHECKED_IN');
  const canCheckIn = booking.status === 'CONFIRMED';
  const canComplete = booking.status === 'CONFIRMED' || booking.status === 'CHECKED_IN';
  const canNoShow = booking.status === 'CONFIRMED';
  const canCancel = booking.status === 'PENDING_PAYMENT' || booking.status === 'CONFIRMED';

  const customerWaUrl = buildWhatsAppUrl(
    booking.customerPhone || whatsappNumber,
    `Halo ${booking.customerName}, kami dari Admin SOB.7 Mini Soccer terkait booking kode ${booking.code}.`,
  );

  const isTerminalState = !canRecordCash && !canCheckIn && !canComplete && !canNoShow && !canCancel;

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-2xl border border-blue-200/80 bg-white shadow-md shadow-blue-950/[0.04] print:hidden">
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

              <a
                href={customerWaUrl}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  buttonVariants({ variant: 'outline' }),
                  'h-11 w-full rounded-xl border-2 border-emerald-300 bg-emerald-50 px-5 text-sm font-bold text-emerald-800 hover:border-emerald-400 hover:bg-emerald-100 hover:text-emerald-900 sm:w-auto',
                )}
              >
                <MessageCircle className="mr-2 size-4 text-emerald-600" />
                WhatsApp Pelanggan
              </a>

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

      <BookingReceiptCard overview={overviewForReceipt} showImagePreview={false} />

      {payments.some((p) => p.status === 'PENDING' && Boolean(p.proofSubmittedAt)) ? (
        <div className="space-y-4 rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-5 shadow-sm print:hidden">
          <div className="flex flex-wrap items-center gap-2.5">
            <Clock className="size-5 text-amber-700" />
            <div>
              <h2 className="font-display text-base font-extrabold text-amber-950">
                Bukti Transfer Pelanggan Menunggu Konfirmasi Admin
              </h2>
              <p className="text-xs text-amber-900">
                Periksa mutasi rekening Owner sebelum menyetujui atau menolak bukti transfer di
                bawah ini.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            {payments
              .filter((p) => p.status === 'PENDING' && Boolean(p.proofSubmittedAt))
              .map((p) => (
                <div
                  key={p.id}
                  className="space-y-4 rounded-xl border border-amber-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                        {getPaymentTypeLabel(p.type)} · Transfer Bank Manual
                      </p>
                      <p className="font-display text-xl font-black text-slate-900">
                        {formatIdr(p.amount)}
                      </p>
                      <div className="mt-1 space-y-0.5 text-xs text-slate-600">
                        {p.proofSubmittedAt ? (
                          <p>Diunggah: {formatJakartaDateTime(p.proofSubmittedAt)} WIB</p>
                        ) : null}
                        {p.proofSenderName ? (
                          <p>
                            Pengirim:{' '}
                            <strong className="text-slate-900">{p.proofSenderName}</strong>
                          </p>
                        ) : null}
                        {p.proofNotes ? <p>Catatan pelanggan: {p.proofNotes}</p> : null}
                      </div>
                    </div>

                    {p.proofViewUrl ? (
                      <a
                        href={p.proofViewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      >
                        <ExternalLink className="mr-1.5 size-3.5" />
                        Buka File Bukti ({p.proofFileName ?? 'Lampiran'})
                      </a>
                    ) : null}
                  </div>

                  {p.proofViewUrl && p.proofMimeType?.startsWith('image/') ? (
                    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.proofViewUrl}
                        alt={`Bukti transfer ${booking.code}`}
                        className="mx-auto max-h-80 rounded-lg object-contain"
                      />
                    </div>
                  ) : p.proofViewUrl ? (
                    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                      <FileText className="size-4 text-blue-600" />
                      <span>Dokumen PDF: {p.proofFileName}</span>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <form action={confirmAction}>
                      <input type="hidden" name="bookingCode" value={booking.code} />
                      <input type="hidden" name="paymentId" value={p.id} />
                      <Button
                        type="submit"
                        disabled={isConfirmPending || isRejectPending}
                        className="rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-700"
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
                      className="rounded-xl"
                    >
                      <XCircle className="mr-1.5 size-4" />
                      Tolak Bukti
                    </Button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      ) : null}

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
                      <a
                        href={p.proofViewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                      >
                        <ExternalLink className="size-3" />
                        Lihat Bukti Transfer
                      </a>
                    ) : null}
                    {p.receivedBy ? (
                      <p className="mt-0.5 text-slate-600">
                        Diterima/Dikonfirmasi oleh:{' '}
                        <strong>{p.receivedByName ?? p.receivedBy}</strong>
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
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

      {/* Dialog Pembayaran Tunai */}
      <Dialog open={cashOpen} onOpenChange={setCashOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Catat Pembayaran Kasir ({booking.code})</DialogTitle>
            <DialogDescription>
              Sisa tagihan saat ini: {formatIdr(booking.remainingAmount)}. Pilih metode pembayaran
              Tunai atau Transfer Manual ke rekening Owner.
            </DialogDescription>
          </DialogHeader>
          <form action={cashAction} className="space-y-4">
            <input type="hidden" name="bookingCode" value={booking.code} />
            <input type="hidden" name="paymentMethod" value={cashMethod} />
            <Field>
              <FieldLabel>Metode Pembayaran</FieldLabel>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={cashMethod === 'cash' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setCashMethod('cash')}
                >
                  Tunai di Kasir
                </Button>
                <Button
                  type="button"
                  variant={cashMethod === 'transfer' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setCashMethod('transfer')}
                >
                  Transfer Bank
                </Button>
              </div>
            </Field>
            <Field>
              <FieldLabel htmlFor="detailCashAmount">
                Nominal Diterima ({cashMethod === 'transfer' ? 'Transfer Bank' : 'Tunai'}) (Rp)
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
    </div>
  );
}
