'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  ImageIcon,
  Printer,
  Share2,
  Ticket,
} from 'lucide-react';
import { toast } from 'sonner';
import { exportEticketPng, renderEticketCanvas } from '@/lib/eticket-export';
import { getBookingStatusMeta, getPaymentStatusMeta, getPaymentTypeLabel } from '@/lib/labels';
import { resolveBookingProofState } from '@/lib/payment-proof-status';
import type { BookingPaymentOverview } from '@/modules/payment/service';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  BookingStatusBadge,
  PaymentRecordStatusBadge,
  PaymentStatusBadge,
} from '@/components/ui/status-badge';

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

function formatDateTime(iso: string | null): string {
  if (!iso) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

export function BookingReceiptCard({
  overview,
  payError,
  showImagePreview = true,
  showCustomerInfoBanners = true,
  showPrintAndShare = true,
  compact = false,
  extraHeaderActions,
  extraNotes,
}: {
  overview: BookingPaymentOverview;
  payError?: string | null;
  showImagePreview?: boolean;
  showCustomerInfoBanners?: boolean;
  showPrintAndShare?: boolean;
  compact?: boolean;
  extraHeaderActions?: ReactNode;
  extraNotes?: string[];
}) {
  const [exporting, setExporting] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [eticketPreviewUrl, setEticketPreviewUrl] = useState<string | null>(null);
  const { booking, payments, activePendingPayment } = overview;
  const ticketNotes = useMemo(
    () =>
      [...payments.map((p) => p.cashierNotes?.trim()), ...(extraNotes ?? []).map((n) => n.trim())]
        .filter((v, idx, arr): v is string => Boolean(v) && arr.indexOf(v) === idx),
    [payments, extraNotes],
  );
  const { unresolvedRejectedProof } = resolveBookingProofState(
    booking,
    payments,
    activePendingPayment,
  );

  useEffect(() => {
    if (!showImagePreview) return;
    let cancelled = false;
    void renderEticketCanvas(booking, { notes: ticketNotes }).then((canvas) => {
      if (cancelled || !canvas) return;
      try {
        const dataUrl = canvas.toDataURL('image/png');
        if (dataUrl && dataUrl.startsWith('data:image/png')) {
          setEticketPreviewUrl(dataUrl);
        }
      } catch {
        // Biarkan pratinjau tersembunyi bila lingkungan tidak mendukung toDataURL
      }
    });
    return () => {
      cancelled = true;
    };
  }, [booking, showImagePreview, ticketNotes]);

  const statusText = `${getBookingStatusMeta(booking.status).label} (${
    getPaymentStatusMeta(booking.paymentStatus).label
  })`;

  async function handleCopyCode() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    await navigator.clipboard.writeText(booking.code);
    setCopiedCode(true);
    toast.success('Kode booking disalin ke clipboard!');
    setTimeout(() => setCopiedCode(false), 2000);
  }

  function handleSavePdf() {
    window.print();
  }

  async function handleSaveImage() {
    setExporting(true);
    try {
      const ok = await exportEticketPng(booking, { notes: ticketNotes });
      if (!ok) {
        toast.error('Browser tidak mendukung pembuatan gambar E-Ticket.');
        return;
      }
      toast.success('Gambar E-Ticket berhasil diunduh.');
    } catch {
      toast.error('Gagal mengunduh gambar E-Ticket. Silakan coba lagi.');
    } finally {
      setExporting(false);
    }
  }

  async function handleShare() {
    const summary = `Bukti Booking SOB.7 Mini Soccer\nKode: ${booking.code}\nJadwal: ${formatJakartaSchedule(
      booking.startAt,
      booking.endAt,
    )}\nStatus: ${statusText}`;
    const shareUrl = window.location.href;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Bukti Booking ${booking.code} - SOB.7 Mini Soccer`,
          text: summary,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback ke clipboard bila dialog dibatalkan atau tidak didukung
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(`${summary}\n${shareUrl}`);
      toast.success('Tautan dan ringkasan bukti booking disalin ke clipboard.');
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-6"
    >
      {payError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700 print:hidden">
          {payError}
        </div>
      ) : null}

      {unresolvedRejectedProof ? (
        <div
          role="alert"
          className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 text-sm text-rose-950 print:hidden"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-rose-600" />
            <div>
              <p className="font-bold">Bukti Pembayaran Sebelumnya Ditolak Admin</p>
              <p className="mt-1 text-rose-900">
                Alasan: <strong>{unresolvedRejectedProof.proofRejectedReason}</strong>. Silakan
                perbaiki dan unggah ulang bukti transfer yang valid di halaman pembayaran.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {booking.needsAdminReview ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">Memerlukan Pengecekan Admin</p>
              <p className="mt-1">
                {booking.reviewNote ??
                  'Terdapat pembayaran yang sedang diverifikasi oleh petugas SOB.7.'}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div
        id="booking-receipt"
        data-compact={compact ? 'true' : 'false'}
        className={cn(
          'overflow-hidden border border-blue-100 bg-white print:rounded-xl print:border-slate-300 print:shadow-none',
          compact
            ? 'rounded-2xl shadow-sm'
            : 'rounded-3xl shadow-xl shadow-blue-950/5',
        )}
      >
        <div
          className={cn(
            'relative overflow-hidden bg-gradient-to-br from-[#020817] via-[#0a1d56] to-[#1d4ed8] text-white print:border-b print:border-slate-300 print:bg-white print:bg-none print:text-slate-900',
            compact ? 'px-4 py-3.5 sm:px-5' : 'px-6 py-6',
          )}
        >
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <div className={cn('flex items-center', compact ? 'gap-2.5' : 'items-start gap-3.5')}>
              <div
                className={cn(
                  'sob7-keep-light flex shrink-0 items-center justify-center border border-white/20 bg-white shadow-lg print:border-slate-200 print:shadow-none',
                  compact
                    ? 'h-9 w-9 rounded-xl p-1'
                    : 'h-11 w-11 rounded-2xl p-1.5 sm:h-12 sm:w-12',
                )}
              >
                <Image
                  src="/images/sob7-brand-icon.png"
                  alt="SOB.7"
                  width={40}
                  height={40}
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-200 print:text-blue-700">
                  <Ticket className="size-3" />
                  SOB.7 Mini Soccer &middot; E-Ticket Resmi
                </p>
                <div className={cn('flex flex-wrap items-center gap-2', compact ? 'mt-0.5' : 'mt-2 gap-2.5')}>
                  <p
                    className={cn(
                      'font-mono font-black tracking-wider',
                      compact ? 'text-xl sm:text-2xl' : 'text-3xl sm:text-4xl',
                    )}
                  >
                    {booking.code}
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    aria-label="Salin kode booking"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white transition hover:bg-white/20 print:hidden"
                  >
                    {copiedCode ? (
                      <Check className="size-3 text-emerald-300" />
                    ) : (
                      <Copy className="size-3" />
                    )}
                    {copiedCode ? 'Tersalin' : 'Salin Kode'}
                  </button>
                </div>
                {!compact ? (
                  <p className="mt-1 text-xs text-blue-100/90 print:text-slate-600">
                    Sebutkan kode booking ini kepada petugas lapangan saat tiba di lokasi.
                  </p>
                ) : null}
              </div>
            </div>
            <div
              className={cn(
                'flex flex-col items-start sm:items-end print:text-slate-900',
                compact ? 'gap-2' : 'gap-2.5',
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <BookingStatusBadge status={booking.status} />
                <PaymentStatusBadge status={booking.paymentStatus} />
              </div>
              <div
                data-testid="eticket-header-actions"
                className="flex flex-wrap items-center gap-2 print:hidden"
              >
                <Button
                  type="button"
                  size="sm"
                  className={cn(
                    'rounded-xl bg-white text-xs font-extrabold text-blue-900 shadow-sm hover:bg-sky-50',
                    compact ? 'h-8.5 px-3.5' : 'h-9 px-3.5',
                  )}
                  onClick={() => {
                    void handleSaveImage();
                  }}
                  disabled={exporting}
                >
                  <Download className="mr-1.5 size-3.5 text-blue-700" />
                  {exporting ? 'Menyiapkan E-Ticket...' : 'Unduh Gambar E-Ticket (PNG)'}
                </Button>
                {extraHeaderActions}
                {showPrintAndShare ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className={cn(
                        'rounded-xl border-white/25 bg-white/10 text-xs font-semibold text-white hover:bg-white/20 hover:text-white',
                        compact ? 'h-8.5 px-3' : 'h-9 px-3',
                      )}
                      onClick={handleSavePdf}
                    >
                      <Printer className="mr-1.5 size-3.5" />
                      Cetak / PDF
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className={cn(
                        'rounded-xl border-white/25 bg-white/10 text-xs font-semibold text-white hover:bg-white/20 hover:text-white',
                        compact ? 'h-8.5 px-3' : 'h-9 px-3',
                      )}
                      onClick={handleShare}
                    >
                      <Share2 className="mr-1.5 size-3.5" />
                      Bagikan
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        <div
          className={cn(
            'relative border-t border-dashed border-slate-200',
            compact ? 'px-4 py-3.5 sm:px-5' : 'px-6 py-6',
          )}
        >
          <div
            aria-hidden="true"
            className="absolute -left-3 -top-3 h-6 w-6 rounded-full border border-blue-100 bg-slate-50 dark:border-slate-700 dark:bg-[#060d1c] print:hidden"
          />
          <div
            aria-hidden="true"
            className="absolute -right-3 -top-3 h-6 w-6 rounded-full border border-blue-100 bg-slate-50 dark:border-slate-700 dark:bg-[#060d1c] print:hidden"
          />
          {showCustomerInfoBanners ? (
            <div className="mb-5 space-y-3">
              <div className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50/75 p-3.5 text-xs text-sky-950">
                <Clock className="mt-0.5 size-4 shrink-0 text-sky-600" />
                <p className="leading-relaxed">
                  <strong>Pengingat Kedatangan:</strong> Mohon hadir{' '}
                  <strong>30 menit sebelum jam main dimulai</strong> untuk daftar ulang di meja
                  kasir dan persiapan tim di pinggir lapangan.
                </p>
              </div>

              <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs text-emerald-950">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                <p className="leading-relaxed">
                  <strong>Fasilitas Gratis Termasuk:</strong> 1 booking <strong>free wasit</strong>{' '}
                  &amp; <strong>free minuman per karton</strong> saat bermain di venue.
                </p>
              </div>
            </div>
          ) : null}

          <div className={compact ? 'space-y-3.5' : 'space-y-6'}>
            <div>
              <dl
                className={cn(
                  'grid',
                  compact
                    ? 'grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-6'
                    : 'gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3',
                )}
              >
                <div
                  className={cn(
                    'rounded-xl border border-slate-100 bg-slate-50/80',
                    compact ? 'px-3 py-2' : 'p-3.5',
                  )}
                >
                  <dt className="text-[11px] text-slate-500">Pemesan</dt>
                  <dd className="mt-0.5 truncate font-bold text-slate-900">
                    {booking.customerName}
                  </dd>
                  <dd className="truncate font-mono text-[11px] text-slate-600">
                    {booking.customerPhone}
                  </dd>
                </div>
                <div
                  className={cn(
                    'rounded-xl border border-slate-100 bg-slate-50/80',
                    compact ? 'col-span-2 px-3 py-2 sm:col-span-2 lg:col-span-2' : 'p-3.5',
                  )}
                >
                  <dt className="text-[11px] text-slate-500">Jadwal Bermain</dt>
                  <dd className="mt-0.5 font-bold text-slate-900">
                    {formatJakartaSchedule(booking.startAt, booking.endAt)}
                  </dd>
                  {compact ? (
                    <dd className="text-[11px] text-slate-500">
                      Ketentuan: Versi {booking.policyVersion}
                    </dd>
                  ) : null}
                </div>
                {!compact ? (
                  <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5">
                    <dt className="text-xs text-slate-500">Ketentuan yang Disetujui</dt>
                    <dd className="mt-0.5 font-semibold text-slate-800">
                      Versi {booking.policyVersion}
                    </dd>
                  </div>
                ) : null}
                <div
                  className={cn(
                    'rounded-xl border border-slate-100 bg-slate-50/80',
                    compact ? 'px-3 py-2' : 'p-3.5',
                  )}
                >
                  <dt className="text-[11px] text-slate-500">Total Tagihan</dt>
                  <dd
                    className={cn(
                      'mt-0.5 font-bold text-slate-900',
                      compact ? 'text-sm' : 'text-base',
                    )}
                  >
                    {formatIdr(booking.totalAmount)}
                  </dd>
                </div>
                <div
                  className={cn(
                    'rounded-xl border border-emerald-100 bg-emerald-50/70',
                    compact ? 'px-3 py-2' : 'p-3.5',
                  )}
                >
                  <dt className="text-[11px] text-emerald-700">DP / Sudah Dibayar</dt>
                  <dd
                    className={cn(
                      'mt-0.5 font-bold text-emerald-800',
                      compact ? 'text-sm' : 'text-base',
                    )}
                  >
                    {formatIdr(booking.paidAmount)}
                  </dd>
                </div>
                <div
                  className={cn(
                    'rounded-xl border border-blue-100 bg-blue-50/70',
                    compact ? 'px-3 py-2' : 'p-3.5',
                  )}
                >
                  <dt className="text-[11px] font-medium text-blue-700">Sisa Tagihan</dt>
                  <dd
                    className={cn(
                      'mt-0.5 font-black text-blue-950',
                      compact ? 'text-sm' : 'text-lg',
                    )}
                  >
                    {formatIdr(booking.remainingAmount)}
                  </dd>
                  {!compact &&
                  booking.remainingAmount > 0 &&
                  (booking.status === 'CONFIRMED' || booking.status === 'CHECKED_IN') ? (
                    <dd className="mt-1 text-[11px] font-medium text-blue-800">
                      Dilunasi langsung di tempat (meja kasir) saat tiba.
                    </dd>
                  ) : null}
                </div>
                {ticketNotes.length > 0 ? (
                  <div
                    data-testid="eticket-cashier-notes"
                    className={cn(
                      'rounded-xl border border-amber-200 bg-amber-50/75',
                      compact
                        ? 'col-span-full px-3 py-2'
                        : 'p-3.5 sm:col-span-2 lg:col-span-3',
                    )}
                  >
                    <dt className="text-[11px] font-bold text-amber-900">
                      Catatan Booking / Kasir
                    </dt>
                    <dd
                      className={cn(
                        'mt-0.5 font-medium text-amber-950',
                        compact ? 'text-xs' : 'text-sm',
                      )}
                    >
                      {ticketNotes.join(' · ')}
                    </dd>
                  </div>
                ) : null}
              </dl>

              <div
                className={cn(
                  'border-t border-slate-100',
                  compact ? 'mt-3.5 pt-3' : 'mt-6 pt-5',
                )}
              >
                <h2 className={cn('font-bold text-slate-900', compact ? 'text-xs' : 'text-sm')}>
                  Riwayat Transaksi Pembayaran
                </h2>
                {payments.length === 0 ? (
                  <p className="mt-1.5 text-xs text-slate-500">
                    Belum ada transaksi pembayaran tercatat.
                  </p>
                ) : (
                  <div className={cn(compact ? 'mt-2 space-y-1.5' : 'mt-3 space-y-2.5')}>
                    {payments.map((payment) => (
                      <div
                        key={payment.id}
                        className={cn(
                          'rounded-xl border border-slate-100 bg-slate-50/60 text-xs dark:border-slate-800 dark:bg-slate-800/50',
                          compact ? 'space-y-1.5 px-3 py-2' : 'space-y-2 px-3.5 py-3 sm:px-4',
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {getPaymentTypeLabel(payment.type)} &middot;{' '}
                              {payment.method === 'cash'
                                ? 'Tunai di Kasir'
                                : payment.provider === 'manual_transfer'
                                  ? 'Transfer Bank (Rekening Owner)'
                                  : payment.provider === 'manual_qris'
                                    ? 'QRIS (Konfirmasi Admin)'
                                    : payment.provider === 'manual_transfer_kasir'
                                      ? 'Transfer Bank (Konfirmasi Kasir)'
                                      : payment.provider === 'qris_kasir'
                                        ? 'QRIS di Kasir'
                                        : payment.provider === 'mock'
                                          ? 'QRIS (Simulator Uji Coba)'
                                          : 'Transfer Bank'}
                            </span>
                            <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                              {payment.paidAt
                                ? `Dibayar: ${formatDateTime(payment.paidAt)} WIB`
                                : `Dibuat: ${formatDateTime(payment.createdAt)} WIB`}
                            </p>
                            {payment.proofRejectedReason ? (
                              <p className="mt-1 font-medium text-rose-700 dark:text-rose-400">
                                Alasan penolakan: {payment.proofRejectedReason}
                              </p>
                            ) : null}
                            {payment.cashierNotes ? (
                              <p className="mt-1 text-slate-700 dark:text-slate-300">
                                Catatan kasir: <strong>{payment.cashierNotes}</strong>
                              </p>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {formatIdr(payment.amount)}
                            </span>
                            <PaymentRecordStatusBadge status={payment.status} />
                          </div>
                        </div>

                        {payment.proofViewUrl ? (
                          <div className="flex items-center gap-2.5 rounded-lg border border-slate-200/80 bg-white/80 p-2 dark:border-slate-700 dark:bg-slate-900/80 print:hidden">
                            {payment.proofMimeType?.startsWith('image/') ? (
                              <a
                                href={payment.proofViewUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="h-11 w-14 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-50 p-0.5 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={payment.proofViewUrl}
                                  alt={`Bukti pembayaran ${booking.code}`}
                                  className="h-full w-full rounded object-contain"
                                />
                              </a>
                            ) : (
                              <FileText className="size-4 shrink-0 text-blue-600 dark:text-sky-400" />
                            )}
                            <div className="min-w-0 flex-1">
                              <a
                                href={payment.proofViewUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline dark:text-sky-400"
                              >
                                <ExternalLink className="size-3 shrink-0" />
                                <span>Lihat Bukti Pembayaran</span>
                              </a>
                              {payment.proofFileName ? (
                                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                  {payment.proofFileName}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {showImagePreview && eticketPreviewUrl ? (
        <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white p-4 shadow-sm sm:p-5 print:hidden">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex size-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <ImageIcon className="size-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Pratinjau Gambar E-Ticket Siap Unduh
                </h2>
                <p className="text-xs text-slate-500">
                  Ini adalah tampilan gambar E-Ticket PNG yang akan tersimpan di perangkat Anda.
                </p>
              </div>
            </div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
              Format PNG 1200×740
            </span>
          </div>
          <div className="overflow-hidden rounded-xl border border-blue-100 bg-blue-50/40">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={eticketPreviewUrl}
              alt={`Gambar E-Ticket Resmi SOB.7 kode ${booking.code}`}
              className="h-auto w-full object-contain"
            />
          </div>
        </div>
      ) : null}
    </motion.div>
  );
}
