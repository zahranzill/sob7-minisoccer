'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import confetti from 'canvas-confetti';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  ImagePlus,
  Landmark,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { resolveCheckoutFlowState } from '@/lib/payment-proof-status';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import type { BookingPaymentOverview } from '@/modules/payment/service';
import { DEFAULT_OWNER_BANK_ACCOUNT } from '@/modules/venue/types';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { BookingStatusBadge, PaymentStatusBadge } from '@/components/ui/status-badge';
import { QrisDynamicCard } from '@/components/payment/qris-dynamic-card';

function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatJakartaSchedule(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const datePart = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(start);
  const timeFmt = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${datePart} · ${timeFmt.format(start)}–${timeFmt.format(end)} WIB`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatCountdown(remainingMs: number): string {
  if (remainingMs <= 0) {
    return '00:00';
  }
  const totalSeconds = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function PaymentCheckoutPanel({
  initialOverview,
  chargeError,
  requestedType,
}: {
  initialOverview: BookingPaymentOverview;
  chargeError: string | null;
  requestedType?: 'DP' | 'PELUNASAN';
}) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedBank, setCopiedBank] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [senderName, setSenderName] = useState('');
  const [notes, setNotes] = useState('');
  const [uploading, setUploading] = useState(false);
  const [showReuploadForm, setShowReuploadForm] = useState(false);
  const [selectedChannel, setSelectedChannel] = useState<'manual_transfer' | 'qris'>(() =>
    initialOverview.activePendingPayment?.provider === 'manual_qris' ? 'qris' : 'manual_transfer',
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const initialTick = setTimeout(() => setNowMs(Date.now()), 0);
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearTimeout(initialTick);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const {
    data: overview,
    isFetching,
    refetch,
  } = useQuery<BookingPaymentOverview>({
    queryKey: ['booking-payment-status', initialOverview.booking.code],
    queryFn: async () => {
      const res = await fetch(
        `/api/bookings/${encodeURIComponent(initialOverview.booking.code)}/status`,
        { cache: 'no-store' },
      );
      if (!res.ok) {
        throw new Error('Gagal memperbarui status pembayaran.');
      }
      const json = (await res.json()) as { overview: BookingPaymentOverview };
      return json.overview;
    },
    initialData: initialOverview,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: (query) => {
      const current = query.state.data;
      if (!current) return 3000;
      if (current.booking.status === 'EXPIRED' || current.booking.status === 'CANCELLED') {
        return false;
      }
      const currentFlow = resolveCheckoutFlowState(
        current.booking,
        current.payments,
        current.activePendingPayment,
        requestedType,
      );
      if (currentFlow.isPaymentComplete) {
        return false;
      }
      return 3000;
    },
  });

  const { booking, activePendingPayment, payments, whatsappNumber, bankTransferAccount } = overview;
  const latestPayment = payments[0] ?? null;
  const { submittedPendingProof, unresolvedRejectedProof, isPelunasanFlow, isPaymentComplete } =
    resolveCheckoutFlowState(booking, payments, activePendingPayment, requestedType);
  const rejectedProofPayment = unresolvedRejectedProof;
  const effectivePendingPayment = activePendingPayment ?? submittedPendingProof;

  const hasSubmittedPendingProof = Boolean(effectivePendingPayment?.proofSubmittedAt);
  const targetExpiryIso = hasSubmittedPendingProof
    ? null
    : (effectivePendingPayment?.expiresAt ?? booking.expiresAt);
  const remainingMs =
    targetExpiryIso && nowMs !== null ? new Date(targetExpiryIso).getTime() - nowMs : null;

  const isBookingFailedReleased =
    booking.status === 'CANCELLED' && latestPayment?.status === 'FAILED';

  const isBookingExpired =
    booking.status === 'EXPIRED' ||
    (booking.status === 'CANCELLED' && latestPayment?.status !== 'FAILED') ||
    (booking.status === 'PENDING_PAYMENT' &&
      !hasSubmittedPendingProof &&
      remainingMs !== null &&
      remainingMs <= 0);

  const canPayOrReupload =
    !isPaymentComplete &&
    !isBookingFailedReleased &&
    !isBookingExpired &&
    (Boolean(effectivePendingPayment) ||
      Boolean(rejectedProofPayment) ||
      booking.status === 'PENDING_PAYMENT' ||
      (isPelunasanFlow &&
        booking.remainingAmount > 0 &&
        (booking.status === 'CONFIRMED' || booking.status === 'CHECKED_IN')));

  const displayPayType =
    effectivePendingPayment?.type ??
    rejectedProofPayment?.type ??
    (booking.status === 'PENDING_PAYMENT' ? 'DP' : 'PELUNASAN');
  const displayPayAmount =
    effectivePendingPayment?.amount ??
    rejectedProofPayment?.amount ??
    (displayPayType === 'DP'
      ? Math.min(booking.remainingAmount, booking.plannedPayAmount ?? booking.minDpAmount)
      : booking.remainingAmount);

  const hadIncompleteStateRef = useRef(
    Boolean(initialOverview.activePendingPayment) || !isPaymentComplete,
  );
  const confettiFiredRef = useRef(false);

  useEffect(() => {
    if (!isPaymentComplete) {
      hadIncompleteStateRef.current = true;
      return;
    }

    if (hadIncompleteStateRef.current && !confettiFiredRef.current) {
      confettiFiredRef.current = true;
      toast.success('Pembayaran dikonfirmasi Admin! Membuka halaman Detail Tiket...');
      try {
        void confetti({
          particleCount: 70,
          spread: 65,
          origin: { y: 0.65 },
          colors: ['#2563eb', '#10b981', '#38bdf8', '#fbbf24'],
        });
      } catch {
        // Abaikan bila canvas tidak tersedia di lingkungan headless/test
      }
    }

    const redirectTimer = setTimeout(() => {
      router.replace(`/booking/${encodeURIComponent(booking.code)}`);
    }, 900);

    return () => {
      clearTimeout(redirectTimer);
    };
  }, [isPaymentComplete, booking.code, router]);

  const waUrl = buildWhatsAppUrl(
    whatsappNumber,
    `Halo Admin SOB.7, saya ingin konfirmasi transfer manual untuk kode booking ${booking.code}.`,
  );

  const bankName = bankTransferAccount?.bankName?.trim() || DEFAULT_OWNER_BANK_ACCOUNT.bankName;
  const bankAccountNumber =
    bankTransferAccount?.accountNumber?.trim() || DEFAULT_OWNER_BANK_ACCOUNT.accountNumber;
  const bankAccountHolder =
    bankTransferAccount?.accountHolder?.trim() || DEFAULT_OWNER_BANK_ACCOUNT.accountHolder;

  async function handleCopyText(
    value: string,
    onDone: (state: boolean) => void,
    toastLabel: string,
  ) {
    if (typeof navigator === 'undefined' || !navigator.clipboard || !value) return;
    await navigator.clipboard.writeText(value);
    onDone(true);
    toast.success(toastLabel);
    setTimeout(() => onDone(false), 2000);
  }

  function clearSelectedFile() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setFileError(null);
  }

  function processProofFile(file: File | null, inputEl?: HTMLInputElement | null) {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setFileError(null);

    if (!file) {
      setSelectedFile(null);
      setPreviewUrl(null);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      const msg = `Ukuran file (${formatFileSize(file.size)}) melebihi batas maksimal 5 MB.`;
      setFileError(msg);
      toast.error('Ukuran file bukti transfer maksimal 5 MB.');
      if (inputEl) inputEl.value = '';
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSelectedFile(null);
      setPreviewUrl(null);
      return;
    }

    const mime = file.type.toLowerCase();
    const isAllowedMime = mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/jpg';
    const hasAllowedExt = /\.(png|jpe?g)$/i.test(file.name);
    if ((mime && !isAllowedMime) || (!mime && !hasAllowedExt)) {
      const msg = `Format file "${file.name}" tidak didukung. Pilih gambar JPG atau PNG.`;
      setFileError(msg);
      toast.error('Format bukti transfer hanya mendukung gambar JPG, PNG, atau screenshot.');
      if (inputEl) inputEl.value = '';
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSelectedFile(null);
      setPreviewUrl(null);
      return;
    }

    setSelectedFile(file);
    if (isAllowedMime || hasAllowedExt) {
      const objectUrl = URL.createObjectURL(file);
      previewUrlRef.current = objectUrl;
      setPreviewUrl(objectUrl);
    } else {
      setPreviewUrl(null);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    processProofFile(e.target.files?.[0] ?? null, e.target);
  }

  function handleDropFile(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    processProofFile(dropped);
  }

  async function handleSubmitProof(e: React.FormEvent) {
    e.preventDefault();
    if (!canPayOrReupload) return;
    if (!selectedFile) {
      toast.error('Pilih gambar atau screenshot bukti transfer (JPG/PNG) terlebih dahulu.');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('bookingCode', booking.code);
      formData.append('paymentChannel', selectedChannel);
      if (effectivePendingPayment?.id) {
        formData.append('paymentId', effectivePendingPayment.id);
      }
      if (selectedChannel !== 'qris') {
        if (senderName.trim()) {
          formData.append('senderName', senderName.trim());
        }
        if (notes.trim()) {
          formData.append('notes', notes.trim());
        }
      }
      formData.append('proofFile', selectedFile);

      const res = await fetch('/api/payments/transfer-proof', {
        method: 'POST',
        body: formData,
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        toast.error(json.error ?? 'Gagal mengunggah bukti pembayaran.');
        return;
      }

      toast.success(
        selectedChannel === 'qris'
          ? 'Bukti pembayaran QRIS terkirim! Menunggu konfirmasi Admin.'
          : 'Bukti transfer terkirim! Menunggu konfirmasi Admin.',
      );
      setSelectedFile(null);
      setShowReuploadForm(false);
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
      setPreviewUrl(null);

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['booking-payment-status', booking.code] }),
        queryClient.invalidateQueries({ queryKey: ['public-schedule'] }),
      ]);
      await refetch();
      router.refresh();
    } catch {
      toast.error('Terjadi kesalahan jaringan saat mengunggah bukti transfer.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      {booking.needsAdminReview ? (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/90 p-4 text-sm text-blue-950">
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 size-5 shrink-0 text-blue-600" />
            <div>
              <p className="font-bold">Bukti Transfer Sedang Diverifikasi Admin</p>
              <p className="mt-1 text-blue-900">
                {booking.reviewNote ??
                  'Bukti transfer Anda sudah diterima dan sedang diperiksa oleh Admin SOB.7.'}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {rejectedProofPayment ? (
        <div
          role="alert"
          className="space-y-3 rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 text-sm text-rose-950 shadow-sm sm:p-5"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-rose-600" />
            <div className="space-y-2 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-extrabold text-rose-950">
                  Bukti Transfer Sebelumnya Ditolak Admin
                </p>
                {!isBookingExpired && !isBookingFailedReleased ? (
                  <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                    Perlu Upload Ulang
                  </span>
                ) : null}
              </div>

              <div className="rounded-xl border border-rose-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm">
                <p className="font-semibold text-rose-700">Alasan Penolakan dari Admin:</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  {rejectedProofPayment.proofRejectedReason}
                </p>
                {rejectedProofPayment.proofFileName ? (
                  <p className="mt-1 text-[11px] text-slate-500">
                    File sebelumnya:{' '}
                    <span className="font-mono">{rejectedProofPayment.proofFileName}</span>
                  </p>
                ) : null}
              </div>

              {!isBookingExpired && !isBookingFailedReleased ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <p className="text-xs leading-relaxed text-rose-900">
                    Nominal dan rekening tujuan tetap sama — Anda{' '}
                    <strong>tidak perlu booking baru</strong>. Silakan perbaiki dan unggah ulang
                    bukti transfer yang valid pada formulir di bawah ini.
                  </p>
                  <a
                    href="#form-upload-bukti"
                    className={buttonVariants({
                      size: 'sm',
                      className:
                        'shrink-0 rounded-xl bg-rose-600 font-bold text-white hover:bg-rose-700',
                    })}
                  >
                    <Upload className="mr-1.5 size-3.5" />
                    Unggah Ulang Bukti di Bawah
                  </a>
                </div>
              ) : (
                <p className="text-xs text-rose-900">
                  Jika Anda sudah melakukan transfer ke rekening Owner, segera hubungi Admin via
                  WhatsApp dengan menyertakan kode booking <strong>{booking.code}</strong>.
                </p>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {chargeError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
          {chargeError}
        </div>
      ) : null}

      {/* Header Ringkasan Booking */}
      <div className="overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-md shadow-blue-950/5">
        <div className="relative overflow-hidden bg-gradient-to-br from-[#020817] via-[#0a1d56] to-[#1d4ed8] px-6 py-5 text-white">
          <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-sky-200">
                Kode Booking Anda
              </p>
              <div className="mt-1 flex items-center gap-2.5">
                <h2 className="font-mono text-2xl font-black tracking-wider text-white sm:text-3xl">
                  {booking.code}
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(booking.code, setCopiedCode, 'Kode booking disalin!')
                  }
                  aria-label="Salin kode booking"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-white/20"
                >
                  {copiedCode ? (
                    <Check className="size-3.5 text-emerald-300" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  {copiedCode ? 'Tersalin' : 'Salin'}
                </button>
              </div>
              <p className="mt-1.5 text-sm font-medium text-blue-100/90">
                {formatJakartaSchedule(booking.startAt, booking.endAt)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <BookingStatusBadge status={booking.status} />
              <PaymentStatusBadge status={booking.paymentStatus} />
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-6">
          <div className="grid grid-cols-2 gap-2.5 text-sm sm:grid-cols-3 sm:gap-3">
            <div className="rounded-xl border border-slate-100 bg-slate-50/90 p-3 sm:p-3.5">
              <p className="text-[11px] text-slate-500 sm:text-xs">Total Biaya Sewa</p>
              <p className="mt-0.5 font-display text-base font-extrabold text-slate-900 sm:text-lg">
                {formatIdr(booking.totalAmount)}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/80 p-3 sm:p-3.5">
              <p className="text-[11px] text-emerald-700 sm:text-xs">Sudah Dikonfirmasi</p>
              <p className="mt-0.5 font-display text-base font-extrabold text-emerald-800 sm:text-lg">
                {formatIdr(booking.paidAmount)}
              </p>
            </div>
            <div className="col-span-2 rounded-xl border border-blue-100 bg-blue-50/80 p-3 sm:col-span-1 sm:p-3.5">
              <p className="text-[11px] text-blue-700 sm:text-xs">Sisa Tagihan</p>
              <p className="mt-0.5 font-display text-base font-extrabold text-blue-900 sm:text-lg">
                {formatIdr(booking.remainingAmount)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {isPaymentComplete ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-6 text-emerald-950 shadow-sm dark:border-emerald-500/35 dark:from-emerald-950/45 dark:to-slate-900 dark:text-emerald-100"
        >
          <div className="flex items-start gap-3.5">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm">
              <CheckCircle2 className="size-6" />
            </span>
            <div className="space-y-3">
              <div>
                <h3 className="text-xl font-black text-emerald-950">Pembayaran Dikonfirmasi</h3>
                <p className="mt-1 text-sm text-emerald-800">
                  {booking.paymentStatus === 'PAID'
                    ? 'Pembayaran Anda sudah dikonfirmasi lunas. Mengarahkan otomatis ke halaman Detail Tiket...'
                    : `Transfer DP Anda telah dikonfirmasi Admin. Booking ${booking.code} siap digunakan — mengarahkan otomatis ke halaman Detail Tiket...`}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link
                  href={`/booking/${encodeURIComponent(booking.code)}`}
                  className={buttonVariants({
                    size: 'lg',
                    className:
                      'rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-700',
                  })}
                >
                  Lihat Bukti Booking (E-Ticket)
                </Link>
                <Link
                  href="/akun/booking"
                  className={buttonVariants({
                    variant: 'outline',
                    size: 'lg',
                    className: 'rounded-xl',
                  })}
                >
                  Daftar Booking Saya
                </Link>
              </div>
            </div>
          </div>
        </motion.div>
      ) : isBookingFailedReleased || isBookingExpired ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-950 shadow-sm">
          <div className="flex items-start gap-3">
            <XCircle className="mt-0.5 size-6 shrink-0 text-red-600" />
            <div className="space-y-3">
              <div>
                <h3 className="text-lg font-bold">
                  Waktu Pembayaran Habis — Jadwal Dibuka Kembali
                </h3>
                <p className="mt-1 text-sm text-red-800">
                  Batas waktu upload bukti transfer untuk kode booking {booking.code} telah
                  berakhir. Jika jam main yang dipilih belum lewat, slot dikembalikan ke status
                  tersedia. Bila sudah terlanjur transfer, segera hubungi Admin via WhatsApp.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link href="/jadwal" className={buttonVariants({ className: 'rounded-xl' })}>
                  Pilih &amp; Booking Jadwal Lagi
                </Link>
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ variant: 'outline', className: 'rounded-xl' })}
                >
                  <MessageCircle className="mr-1.5 size-4" />
                  Hubungi Admin via WhatsApp
                </a>
              </div>
            </div>
          </div>
        </div>
      ) : canPayOrReupload ? (
        <div className="space-y-4 rounded-2xl border border-blue-200 bg-white p-3.5 shadow-sm sm:space-y-5 sm:p-6">
          {/* Pilihan Metode Pembayaran: 1. Transfer Bank Manual, 2. QRIS */}
          <div className="space-y-2.5">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Pilih Metode Pembayaran (Lalu Upload Bukti)
            </p>
            <div role="radiogroup" aria-label="Metode Pembayaran" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
              <button
                type="button"
                role="radio"
                aria-checked={selectedChannel === 'manual_transfer'}
                onClick={() => setSelectedChannel('manual_transfer')}
                className={
                  selectedChannel === 'manual_transfer'
                    ? 'flex items-start gap-3 rounded-2xl border-2 border-blue-600 bg-blue-50/70 p-3.5 text-left shadow-xs transition'
                    : 'flex items-start gap-3 rounded-2xl border-2 border-slate-200 bg-white p-3.5 text-left transition hover:border-blue-300'
                }
              >
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                  <Landmark className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-slate-900">
                      Transfer Bank Manual
                    </span>
                    {selectedChannel === 'manual_transfer' ? (
                      <CheckCircle2 className="size-4 shrink-0 text-blue-600" />
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Transfer ke rekening Owner ({bankName}) sesuai nominal tagihan.
                  </p>
                </div>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={selectedChannel === 'qris'}
                onClick={() => setSelectedChannel('qris')}
                className={
                  selectedChannel === 'qris'
                    ? 'flex items-start gap-3 rounded-2xl border-2 border-indigo-600 bg-indigo-50/70 p-3.5 text-left shadow-xs transition'
                    : 'flex items-start gap-3 rounded-2xl border-2 border-slate-200 bg-white p-3.5 text-left transition hover:border-indigo-300'
                }
              >
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                  <QrCode className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-slate-900">
                      QRIS (Nominal Otomatis)
                    </span>
                    {selectedChannel === 'qris' ? (
                      <CheckCircle2 className="size-4 shrink-0 text-indigo-600" />
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Scan QRIS SOB 7 — nominal otomatis terisi tanpa ketik manual.
                  </p>
                </div>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={
                  selectedChannel === 'qris'
                    ? 'inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600'
                    : 'inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600'
                }
              >
                {selectedChannel === 'qris' ? (
                  <QrCode className="size-5" />
                ) : (
                  <Landmark className="size-5" />
                )}
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                  {selectedChannel === 'qris' ? 'QRIS SOB 7 Mini Soccer' : 'Transfer Bank Manual'}{' '}
                  — {displayPayType === 'PELUNASAN' ? 'Pelunasan' : 'DP / Pembayaran Awal'}
                </h3>
                {effectivePendingPayment?.providerRef ? (
                  <p className="truncate text-xs text-slate-500">
                    Referensi Tagihan:{' '}
                    <span className="font-mono">{effectivePendingPayment.providerRef}</span>
                  </p>
                ) : (
                  <p className="truncate text-xs text-slate-500">
                    Unggah ulang bukti pembayaran untuk booking{' '}
                    <span className="font-mono font-semibold">{booking.code}</span>
                  </p>
                )}
              </div>
            </div>

            {!hasSubmittedPendingProof && remainingMs !== null ? (
              <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 sm:w-auto sm:rounded-full sm:py-1.5 sm:text-sm">
                <Clock className="size-4 text-amber-600" />
                <span>Sisa waktu upload: {formatCountdown(remainingMs)}</span>
              </div>
            ) : hasSubmittedPendingProof ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                <Clock className="size-3.5 text-emerald-600" />
                Menunggu Konfirmasi Admin
              </span>
            ) : null}
          </div>

          {selectedChannel === 'qris' ? (
            <QrisDynamicCard
              amount={displayPayAmount}
              bookingCode={booking.code}
              customerName={booking.customerName}
              paymentLabel={displayPayType === 'PELUNASAN' ? 'Tagihan Pelunasan' : 'Tagihan DP / Awal'}
              scheduleSummary={formatJakartaSchedule(booking.startAt, booking.endAt)}
              showDownload
              helperText="Pindai langsung atau klik Unduh QRIS (PNG) untuk diunggah dari galeri di m-banking / e-wallet, lalu unggah screenshot bukti bayar di bawah."
            />
          ) : (
            /* Card Nominal + Rekening Tujuan Owner */
            <div className="grid gap-4 lg:grid-cols-2">
            <div className="flex flex-col justify-between rounded-2xl border-2 border-blue-200 bg-gradient-to-br from-blue-50 via-sky-50/70 to-white p-4 shadow-sm dark:border-blue-500/35 dark:from-blue-950/55 dark:via-slate-900 dark:to-slate-900 sm:p-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-blue-800">
                    Nominal Transfer
                  </p>
                  <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-blue-800">
                    {displayPayType === 'PELUNASAN' ? 'Pelunasan' : 'DP / Awal'}
                  </span>
                </div>

                <div className="rounded-xl border border-blue-200/80 bg-white px-3.5 py-3 shadow-xs">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Jumlah yang Ditransfer
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    <p className="select-all font-display text-2xl font-black tracking-tight text-blue-950 sm:text-3xl">
                      {formatIdr(displayPayAmount)}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        handleCopyText(
                          String(displayPayAmount),
                          setCopiedAmount,
                          'Nominal transfer disalin!',
                        )
                      }
                      className="rounded-xl border-blue-200 font-bold text-blue-700 hover:bg-blue-50 text-xs"
                    >
                      {copiedAmount ? (
                        <Check className="mr-1.5 size-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="mr-1.5 size-3.5" />
                      )}
                      {copiedAmount ? 'Tersalin' : 'Salin Nominal'}
                    </Button>
                  </div>
                </div>
              </div>

              <p className="mt-3 flex items-start gap-1.5 text-xs text-blue-900">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-blue-600" />
                <span>
                  Transfer sesuai nominal tepat hingga digit terakhir agar verifikasi mutasi Admin
                  lebih cepat.
                </span>
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border-2 border-slate-300 bg-gradient-to-br from-white via-slate-50 to-blue-50/40 p-4 shadow-sm dark:border-slate-700 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/40 sm:p-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-800">
                    <Landmark className="size-4 text-blue-700" />
                    <span>Rekening Tujuan (Rekening Owner)</span>
                  </p>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Bank
                    </span>
                    <span className="rounded-lg bg-[#00529B] px-3 py-1 text-xs font-black tracking-wider text-white shadow-xs">
                      {bankName}
                    </span>
                  </div>
                </div>

                {bankAccountNumber ? (
                  <div className="space-y-2.5">
                    <div className="rounded-xl border-2 border-blue-200 bg-white px-3.5 py-3 shadow-xs">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                        Nomor Rekening Transfer
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2.5">
                        <p className="select-all font-mono text-2xl font-black tracking-[0.12em] text-slate-950 sm:text-[26px]">
                          {bankAccountNumber}
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            handleCopyText(
                              bankAccountNumber.replace(/\s+/g, ''),
                              setCopiedBank,
                              'Nomor rekening Owner disalin!',
                            )
                          }
                          className={
                            copiedBank
                              ? 'rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-700 text-xs'
                              : 'rounded-xl bg-blue-600 font-bold text-white hover:bg-blue-700 text-xs'
                          }
                        >
                          {copiedBank ? (
                            <Check className="mr-1.5 size-3.5" />
                          ) : (
                            <Copy className="mr-1.5 size-3.5" />
                          )}
                          {copiedBank ? 'Rekening Tersalin' : 'Salin Rekening'}
                        </Button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-100/80 px-3.5 py-2.5">
                      <span className="text-xs font-semibold text-slate-600">
                        Atas Nama (Pemilik Rekening)
                      </span>
                      <strong className="text-sm font-extrabold tracking-wide text-slate-950 sm:text-base">
                        {bankAccountHolder}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <p>
                      Nomor rekening belum tercantum pada tampilan. Silakan klik tombol WhatsApp di
                      bawah untuk meminta nomor rekening resmi Owner kepada Admin.
                    </p>
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={buttonVariants({ size: 'sm', variant: 'outline' })}
                    >
                      <MessageCircle className="mr-1.5 size-3.5 text-emerald-600" />
                      Minta Nomor Rekening via WhatsApp
                    </a>
                  </div>
                )}
              </div>

              <p className="mt-3 flex items-start gap-1.5 text-xs text-slate-600">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                <span>
                  Pastikan bank tujuan dan nama pemilik rekening penerima sudah sesuai sebelum
                  mengirim dana.
                </span>
              </p>
            </div>
          </div>
          )}

          {hasSubmittedPendingProof && !showReuploadForm ? (
            <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
                  <div className="space-y-1 text-sm">
                    <p className="font-bold text-emerald-950">
                      {effectivePendingPayment?.provider === 'manual_qris'
                        ? 'Bukti Pembayaran QRIS Berhasil Diunggah — Menunggu Konfirmasi Admin'
                        : 'Bukti Transfer Berhasil Diunggah — Menunggu Konfirmasi Admin'}
                    </p>
                    <p className="text-xs text-emerald-900">
                      {effectivePendingPayment?.provider === 'manual_qris'
                        ? 'Jadwal Anda ditahan sementara agar tidak diambil pemain lain sembari Admin memeriksa mutasi QRIS yang masuk.'
                        : 'Jadwal Anda ditahan sementara agar tidak diambil pemain lain sembari Admin memeriksa transfer masuk ke rekening Owner.'}
                    </p>
                    <div className="pt-1 text-xs text-slate-700 space-y-0.5">
                      {effectivePendingPayment?.proofSenderName ? (
                        <p>
                          Pengirim: <strong>{effectivePendingPayment.proofSenderName}</strong>
                        </p>
                      ) : null}
                      {effectivePendingPayment?.proofFileName ? (
                        <p>
                          File:{' '}
                          <span className="font-mono">{effectivePendingPayment.proofFileName}</span>
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
                {effectivePendingPayment?.proofViewUrl ? (
                  <a
                    href={effectivePendingPayment.proofViewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    <ExternalLink className="mr-1.5 size-3.5" />
                    Lihat Bukti
                  </a>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({
                    size: 'sm',
                    className: 'rounded-xl bg-emerald-600 text-white hover:bg-emerald-700',
                  })}
                >
                  <MessageCircle className="mr-1.5 size-3.5" />
                  Kabari Admin via WhatsApp
                </a>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowReuploadForm(true)}
                  className="rounded-xl text-xs"
                >
                  <Upload className="mr-1.5 size-3.5" />
                  Ganti / Upload Ulang Bukti
                </Button>
              </div>
            </div>
          ) : (
            <form
              id="form-upload-bukti"
              onSubmit={handleSubmitProof}
              className={
                rejectedProofPayment
                  ? 'space-y-4 rounded-2xl border-2 border-rose-300 bg-rose-50/40 p-4 sm:p-5'
                  : 'space-y-4 rounded-2xl border border-blue-200/80 bg-slate-50/80 p-4 sm:p-5'
              }
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <span
                    className={
                      rejectedProofPayment
                        ? 'inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800'
                        : 'inline-flex items-center rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-blue-800'
                    }
                  >
                    {rejectedProofPayment ? 'Langkah Perbaikan Bukti' : 'Langkah 2 · Upload Bukti'}
                  </span>
                  <h4 className="text-base font-extrabold text-slate-900">
                    {selectedChannel === 'qris'
                      ? rejectedProofPayment
                        ? 'Upload Ulang Bukti Pembayaran QRIS *'
                        : 'Upload Bukti Pembayaran QRIS *'
                      : rejectedProofPayment
                        ? 'Upload Ulang Bukti Transfer *'
                        : 'Upload Bukti Transfer *'}
                  </h4>
                  <p className="text-xs leading-relaxed text-slate-600">
                    {selectedChannel === 'qris'
                      ? 'Sudah bayar lewat QRIS di atas? Pilih foto struk atau screenshot bukti pembayaran QRIS Anda (hanya JPG atau PNG, maks 5 MB).'
                      : 'Sudah transfer ke rekening di atas? Pilih foto struk atau screenshot bukti transfer Anda (hanya JPG atau PNG, maks 5 MB).'}
                  </p>
                </div>
                {showReuploadForm ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowReuploadForm(false)}
                  >
                    Batal Ganti
                  </Button>
                ) : null}
              </div>

              <div className="grid gap-2 rounded-xl border border-blue-200/80 bg-white p-3 text-xs sm:grid-cols-2">
                <div>
                  <p className="font-semibold text-slate-500">
                    {selectedChannel === 'qris'
                      ? 'Nominal Dibayar (QRIS)'
                      : 'Nominal yang Ditransfer'}
                  </p>
                  <p className="mt-0.5 font-display text-sm font-black text-blue-900">
                    {formatIdr(displayPayAmount)}{' '}
                    <span className="font-sans text-[11px] font-semibold text-blue-700">
                      ({displayPayType === 'PELUNASAN' ? 'Pelunasan' : 'DP / Awal'})
                    </span>
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-500">
                    {selectedChannel === 'qris' ? 'Merchant QRIS Penerima' : 'Rekening Penerima'}
                  </p>
                  <p className="mt-0.5 font-bold text-slate-900">
                    {selectedChannel === 'qris'
                      ? 'SOB 7 MINI SOCCER* · NMID ID1026663423626 (BNI)'
                      : bankAccountNumber
                        ? `${bankName} ${bankAccountNumber} · a.n. ${bankAccountHolder}`
                        : `Hubungi Admin via WhatsApp`}
                  </p>
                </div>
              </div>

              {rejectedProofPayment ? (
                <div className="rounded-xl border border-rose-200 bg-white px-3.5 py-2.5 text-xs text-slate-700">
                  <p className="font-bold text-rose-800">Checklist Sebelum Mengirim Ulang:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    <li>Pastikan foto atau screenshot jelas (tidak buram/terpotong).</li>
                    <li>
                      Pastikan nominal transfer sesuai sebesar{' '}
                      <strong>{formatIdr(displayPayAmount)}</strong>.
                    </li>
                    <li>
                      Pastikan rekening tujuan benar ({bankName} a.n. {bankAccountHolder}).
                    </li>
                  </ul>
                </div>
              ) : null}

              <Field className="gap-2">
                <FieldLabel htmlFor="proofFile" className="text-xs font-bold text-slate-800">
                  {selectedChannel === 'qris'
                    ? 'File Bukti Pembayaran QRIS *'
                    : 'File Bukti Transfer *'}
                </FieldLabel>
                <input
                  ref={fileInputRef}
                  id="proofFile"
                  name="proofFile"
                  type="file"
                  accept="image/png,image/jpeg,.jpg,.jpeg,.png"
                  required
                  onChange={handleFileChange}
                  className="sr-only"
                />

                {!selectedFile ? (
                  <label
                    htmlFor="proofFile"
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingFile(true);
                    }}
                    onDragLeave={() => setIsDraggingFile(false)}
                    onDrop={handleDropFile}
                    className={
                      isDraggingFile
                        ? 'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-blue-600 bg-blue-50/80 px-4 py-6 text-center transition'
                        : 'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-blue-300 bg-white px-4 py-6 text-center transition hover:border-blue-500 hover:bg-blue-50/40'
                    }
                  >
                    <span className="inline-flex size-11 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                      <ImagePlus className="size-5" />
                    </span>
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-slate-900">
                        {selectedChannel === 'qris'
                          ? 'Ketuk untuk memilih screenshot atau foto bukti pembayaran QRIS'
                          : 'Ketuk untuk memilih foto atau screenshot bukti transfer'}
                      </p>
                      <p className="text-xs text-slate-500">
                        Atau seret file gambar ke kotak ini · Format JPG / PNG · Maks. 5 MB
                      </p>
                    </div>
                    <span className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs">
                      <Upload className="size-3.5" />
                      Pilih Gambar dari Perangkat
                    </span>
                  </label>
                ) : (
                  <div className="space-y-3 rounded-2xl border border-emerald-200 bg-white p-3.5 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                          <CheckCircle2 className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900">
                            {selectedFile.name}
                          </p>
                          <p className="text-[11px] font-medium text-emerald-700">
                            {formatFileSize(selectedFile.size)} · Siap dikirim ke Admin
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => fileInputRef.current?.click()}
                          className="h-8 rounded-lg text-xs font-semibold"
                        >
                          <Upload className="mr-1 size-3.5" />
                          Ganti Foto
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={clearSelectedFile}
                          className="h-8 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="mr-1 size-3.5" />
                          Hapus
                        </Button>
                      </div>
                    </div>

                    {previewUrl ? (
                      <div className="overflow-hidden rounded-xl border border-slate-100 bg-slate-50 p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={previewUrl}
                          alt="Pratinjau bukti transfer"
                          className="mx-auto max-h-60 rounded-lg object-contain"
                        />
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                        <FileText className="size-4 text-blue-600" />
                        <span className="truncate font-medium">{selectedFile.name}</span>
                      </div>
                    )}
                  </div>
                )}

                {fileError ? (
                  <p
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
                  >
                    {fileError}
                  </p>
                ) : null}
              </Field>

              {selectedChannel !== 'qris' ? (
                <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white/80 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Informasi Tambahan (Opsional — boleh dikosongkan)
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field>
                      <FieldLabel htmlFor="senderName">
                        Nama Pengirim / Bank Asal (opsional)
                      </FieldLabel>
                      <Input
                        id="senderName"
                        name="senderName"
                        placeholder="Contoh: Budi Santoso - BCA"
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                        className="bg-white"
                        maxLength={120}
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="proofNotes">Catatan Tambahan (opsional)</FieldLabel>
                      <Input
                        id="proofNotes"
                        name="notes"
                        placeholder="Contoh: Transfer via m-banking"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="bg-white"
                        maxLength={240}
                      />
                    </Field>
                  </div>
                </div>
              ) : null}

              {!selectedFile ? (
                <p className="text-xs font-medium text-amber-800">
                  {selectedChannel === 'qris'
                    ? 'Pilih foto atau screenshot bukti pembayaran QRIS di atas terlebih dahulu agar tombol '
                    : 'Pilih foto atau screenshot bukti transfer di atas terlebih dahulu agar tombol '}
                  <strong>
                    {selectedChannel === 'qris'
                      ? rejectedProofPayment
                        ? 'Kirim Ulang Bukti QRIS'
                        : 'Kirim Bukti QRIS'
                      : rejectedProofPayment
                        ? 'Kirim Ulang Bukti Transfer'
                        : 'Kirim Bukti Transfer'}
                  </strong>{' '}
                  bisa diklik.
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="submit"
                  size="lg"
                  disabled={uploading || !selectedFile}
                  className={
                    rejectedProofPayment
                      ? 'w-full rounded-xl bg-rose-600 font-bold text-white hover:bg-rose-700 sm:w-auto'
                      : 'w-full rounded-xl bg-blue-600 font-bold text-white hover:bg-blue-700 sm:w-auto'
                  }
                >
                  <Upload className="mr-2 size-4" />
                  {uploading
                    ? 'Mengunggah Bukti...'
                    : selectedChannel === 'qris'
                      ? rejectedProofPayment
                        ? 'Kirim Ulang Bukti QRIS'
                        : 'Kirim Bukti QRIS'
                      : rejectedProofPayment
                        ? 'Kirim Ulang Bukti Transfer'
                        : 'Kirim Bukti Transfer'}
                </Button>
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({
                    variant: 'outline',
                    className: 'w-full rounded-xl sm:w-auto',
                  })}
                >
                  <MessageCircle className="mr-1.5 size-4 text-emerald-600" />
                  Hubungi Admin via WhatsApp
                </a>
              </div>
            </form>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500">
            <span>Status konfirmasi diperbarui otomatis {isFetching ? '(memeriksa...)' : ''}</span>
            <Button type="button" variant="ghost" size="sm" onClick={() => refetch()}>
              <RefreshCw className="mr-1.5 size-3.5" />
              Cek Status Sekarang
            </Button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
          Tidak ada tagihan aktif yang menunggu pembayaran saat ini.
          <div className="mt-3">
            <Link
              href="/akun/booking"
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className: 'rounded-lg',
              })}
            >
              Daftar Booking Saya
            </Link>
          </div>
        </div>
      )}
    </motion.div>
  );
}
