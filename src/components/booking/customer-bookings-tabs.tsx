'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  MessageCircle,
  Upload,
} from 'lucide-react';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import type { CustomerBookingItem } from '@/modules/booking/service';
import { Button } from '@/components/ui/button';
import { BookingStatusBadge, PaymentStatusBadge } from '@/components/ui/status-badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

function formatJakartaRange(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const dateFmt = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(start);
  const timeFmt = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${dateFmt} · ${timeFmt.format(start)}–${timeFmt.format(end)} WIB`;
}

function BookingList({
  items,
  whatsappNumber,
  emptyText,
}: {
  items: CustomerBookingItem[];
  whatsappNumber: string;
  emptyText: string;
}) {
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {items.map((item, idx) => {
        const waUrl = buildWhatsAppUrl(
          whatsappNumber,
          `Halo Admin SOB.7, saya ingin menanyakan booking kode ${item.code}.`,
        );
        const remainingAmount = Math.max(0, item.totalAmount - item.paidAmount);
        const isClosedStatus = item.status === 'EXPIRED' || item.status === 'CANCELLED';
        const hasRejectedProof = Boolean(item.rejectedProofReason) && !isClosedStatus;
        const isWaitingVerification = Boolean(item.pendingProofSubmitted) && !isClosedStatus;
        const isPelunasanReupload =
          hasRejectedProof &&
          (item.rejectedPaymentType === 'PELUNASAN' ||
            (item.paidAmount > 0 && remainingAmount > 0));
        const reuploadHref = `/booking/${item.code}/bayar${
          isPelunasanReupload ? '?type=PELUNASAN' : ''
        }`;
        const showPayDpButton = item.status === 'PENDING_PAYMENT' && item.paidAmount === 0;
        const paidPct =
          item.totalAmount > 0
            ? Math.min(100, Math.round((item.paidAmount / item.totalAmount) * 100))
            : 0;
        const accentStripeClass = hasRejectedProof
          ? 'border-l-4 border-l-rose-500'
          : item.status === 'CONFIRMED' || item.status === 'CHECKED_IN'
            ? 'border-l-4 border-l-emerald-500'
            : item.status === 'PENDING_PAYMENT'
              ? 'border-l-4 border-l-amber-500'
              : item.status === 'COMPLETED'
                ? 'border-l-4 border-l-blue-600'
                : 'border-l-4 border-l-slate-300';

        return (
          <motion.div
            key={item.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: Math.min(idx * 0.04, 0.2) }}
            className={`group flex flex-col gap-3.5 rounded-2xl border border-blue-100/90 ${accentStripeClass} bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/95 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-5`}
          >
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-black tracking-wider text-white dark:bg-slate-800 sm:text-sm">
                  {item.code}
                </span>
                <BookingStatusBadge status={item.status} />
                <PaymentStatusBadge status={item.paymentStatus} />
                {hasRejectedProof ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300">
                    <AlertTriangle className="size-3 shrink-0" />
                    Bukti Ditolak — Upload Ulang
                  </span>
                ) : isWaitingVerification ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/50 dark:text-sky-300">
                    <Clock className="size-3 shrink-0" />
                    Bukti Diverifikasi Admin
                  </span>
                ) : null}
              </div>

              {hasRejectedProof ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50/90 px-3 py-2 text-xs text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200">
                  <p className="font-bold">Bukti Pembayaran Ditolak Admin</p>
                  <p className="mt-0.5 leading-relaxed">
                    Alasan: <strong>{item.rejectedProofReason}</strong>. Klik tombol{' '}
                    <strong>Upload Ulang Bukti</strong> untuk mengirim bukti yang benar.
                  </p>
                </div>
              ) : null}

              <p className="flex items-start gap-2 font-display text-sm font-extrabold leading-snug text-slate-900 dark:text-slate-100 sm:items-center sm:text-base">
                <CalendarDays className="mt-0.5 size-4 shrink-0 text-blue-600 dark:text-sky-400 sm:mt-0" />
                <span>{formatJakartaRange(item.startAt, item.endAt)}</span>
              </p>

              <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/50 sm:max-w-md sm:border-0 sm:bg-transparent sm:p-0 dark:sm:bg-transparent">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                  <span className="whitespace-nowrap">
                    Total:{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      Rp{item.totalAmount.toLocaleString('id-ID')}
                    </strong>
                  </span>
                  <span className="whitespace-nowrap">
                    Sudah Dibayar:{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      Rp{item.paidAmount.toLocaleString('id-ID')}
                    </strong>
                  </span>
                  {item.status === 'CONFIRMED' && remainingAmount > 0 ? (
                    <span className="whitespace-nowrap">
                      Sisa Pelunasan:{' '}
                      <strong className="text-amber-700 dark:text-amber-300">
                        Rp{remainingAmount.toLocaleString('id-ID')}
                      </strong>
                    </span>
                  ) : null}
                </div>

                <div className="max-w-sm">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-700">
                    <div
                      className={
                        paidPct >= 100
                          ? 'h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400'
                          : 'h-full rounded-full bg-gradient-to-r from-blue-600 to-sky-400'
                      }
                      style={{ width: `${paidPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
              {hasRejectedProof ? (
                <Link href={reuploadHref} className="w-full sm:w-auto">
                  <Button
                    size="sm"
                    className="h-10 w-full rounded-xl bg-rose-600 font-bold text-white shadow-sm shadow-rose-600/20 hover:bg-rose-700 sm:h-9 sm:w-auto"
                  >
                    <Upload className="mr-1.5 size-3.5 shrink-0" />
                    Upload Ulang Bukti
                  </Button>
                </Link>
              ) : isWaitingVerification ? (
                <Link
                  href={`/booking/${item.code}/bayar${item.paidAmount > 0 ? '?type=PELUNASAN' : ''}`}
                  className="w-full sm:w-auto"
                >
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-10 w-full rounded-xl border-blue-200 bg-blue-50 font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-500/40 dark:bg-blue-950/50 dark:text-sky-300 sm:h-9 sm:w-auto"
                  >
                    <Clock className="mr-1.5 size-3.5 shrink-0" />
                    Lihat Status Bukti
                  </Button>
                </Link>
              ) : showPayDpButton ? (
                <Link href={`/booking/${item.code}/bayar`} className="w-full sm:w-auto">
                  <Button
                    size="sm"
                    className="h-10 w-full rounded-xl bg-blue-600 font-bold shadow-sm shadow-blue-600/20 hover:bg-blue-700 sm:h-9 sm:w-auto"
                  >
                    <Upload className="mr-1.5 size-3.5 shrink-0" />
                    Bayar / Upload Bukti
                  </Button>
                </Link>
              ) : null}
              <div className="grid grid-cols-1 gap-2 sm:flex sm:gap-2">
                {item.status === 'CONFIRMED' ||
                item.status === 'CHECKED_IN' ||
                item.status === 'COMPLETED' ? (
                  <Link href={`/booking/${item.code}`} className="w-full sm:w-auto">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-10 w-full rounded-xl text-xs font-semibold sm:h-9 sm:w-auto"
                    >
                      Lihat Tiket
                      <ArrowRight className="ml-1.5 size-3.5 shrink-0" />
                    </Button>
                  </Link>
                ) : null}
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto"
                >
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-10 w-full rounded-xl text-xs font-semibold sm:h-9 sm:w-auto"
                  >
                    <MessageCircle className="mr-1.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>Hubungi Admin via WhatsApp</span>
                  </Button>
                </a>
              </div>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}

export function CustomerBookingsTabs({
  bookings,
  whatsappNumber,
}: {
  bookings: CustomerBookingItem[];
  whatsappNumber: string;
}) {
  // Halaman utama menampilkan semua jadwal yang sudah dibooking (lunas maupun sudah DP).
  const upcoming = bookings.filter((b) => b.status === 'CONFIRMED' || b.status === 'CHECKED_IN');
  // Hanya booking yang benar-benar belum membayar DP yang muncul di tab Menunggu Pembayaran DP.
  const awaitingPayment = bookings.filter(
    (b) => b.status === 'PENDING_PAYMENT' && b.paidAmount === 0 && b.paymentStatus === 'UNPAID',
  );
  const completed = bookings.filter((b) => b.status === 'COMPLETED' || b.status === 'NO_SHOW');
  const closed = bookings.filter((b) => b.status === 'CANCELLED' || b.status === 'EXPIRED');
  const rejectedBookings = bookings.filter(
    (b) => Boolean(b.rejectedProofReason) && b.status !== 'EXPIRED' && b.status !== 'CANCELLED',
  );

  return (
    <div className="space-y-6">
      {rejectedBookings.length > 0 ? (
        <div
          role="alert"
          className="space-y-3 rounded-2xl border-2 border-rose-300 bg-rose-50/90 p-4 text-sm text-rose-950 shadow-sm sm:p-5"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-rose-600" />
            <div>
              <p className="font-extrabold">
                Ada {rejectedBookings.length} Bukti Transfer yang Ditolak Admin &amp; Perlu Diunggah
                Ulang
              </p>
              <p className="mt-0.5 text-xs text-rose-900">
                Anda tidak perlu membuat booking baru. Klik tombol Upload Ulang Bukti di bawah ini
                lalu unggah foto/screenshot transfer yang sesuai.
              </p>
            </div>
          </div>
          <div className="space-y-2">
            {rejectedBookings.map((b) => {
              const remainingAmount = Math.max(0, b.totalAmount - b.paidAmount);
              const isPelunasan =
                b.rejectedPaymentType === 'PELUNASAN' || (b.paidAmount > 0 && remainingAmount > 0);
              const targetHref = `/booking/${b.code}/bayar${isPelunasan ? '?type=PELUNASAN' : ''}`;
              return (
                <div
                  key={b.id}
                  className="flex flex-col gap-2.5 rounded-xl border border-rose-200 bg-white px-3.5 py-3 text-xs dark:border-rose-500/35 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-bold text-slate-900 dark:text-slate-100">
                      Kode <span className="font-mono">{b.code}</span> &middot;{' '}
                      {formatJakartaRange(b.startAt, b.endAt)}
                    </p>
                    <p className="mt-0.5 text-rose-700 dark:text-rose-400">
                      Alasan ditolak: <strong>{b.rejectedProofReason}</strong>
                    </p>
                  </div>
                  <Link href={targetHref} className="w-full sm:w-auto">
                    <Button
                      size="sm"
                      className="h-9 w-full rounded-xl bg-rose-600 font-bold hover:bg-rose-700 sm:w-auto"
                    >
                      <Upload className="mr-1.5 size-3.5" />
                      Upload Ulang Bukti Sekarang
                    </Button>
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
      <div className="grid grid-cols-3 gap-2 sm:gap-3.5">
        <div className="rounded-2xl border border-blue-100 border-t-4 border-t-blue-600 bg-white px-3 py-2.5 shadow-sm dark:border-slate-800 dark:border-t-blue-500 dark:bg-slate-900 sm:px-5 sm:py-4">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-blue-700 dark:text-sky-400 sm:gap-1.5 sm:text-xs">
            <CalendarDays className="hidden size-3.5 shrink-0 sm:inline" />
            <span className="leading-tight">Sudah Dibooking</span>
          </p>
          <p className="mt-1 font-display text-xl font-black text-slate-900 dark:text-slate-100 sm:mt-1.5 sm:text-3xl">
            {upcoming.length}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200/80 border-t-4 border-t-amber-500 bg-gradient-to-b from-amber-50/60 to-white px-3 py-2.5 shadow-sm dark:border-amber-500/30 dark:from-amber-950/35 dark:to-slate-900 sm:px-5 sm:py-4">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300 sm:gap-1.5 sm:text-xs">
            <Clock className="hidden size-3.5 shrink-0 sm:inline" />
            <span className="leading-tight">Belum Bayar DP</span>
          </p>
          <p className="mt-1 font-display text-xl font-black text-amber-800 dark:text-amber-200 sm:mt-1.5 sm:text-3xl">
            {awaitingPayment.length}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200/80 border-t-4 border-t-emerald-500 bg-gradient-to-b from-emerald-50/60 to-white px-3 py-2.5 shadow-sm dark:border-emerald-500/30 dark:from-emerald-950/35 dark:to-slate-900 sm:px-5 sm:py-4">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 sm:gap-1.5 sm:text-xs">
            <CheckCircle2 className="hidden size-3.5 shrink-0 sm:inline" />
            <span className="leading-tight">Selesai</span>
          </p>
          <p className="mt-1 font-display text-xl font-black text-emerald-800 dark:text-emerald-200 sm:mt-1.5 sm:text-3xl">
            {completed.length}
          </p>
        </div>
      </div>

      <Tabs defaultValue="upcoming" className="gap-4 sm:gap-5">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1.5 rounded-2xl border border-slate-200/90 bg-slate-100/90 p-1.5 group-data-horizontal/tabs:h-auto dark:border-slate-800 dark:bg-slate-800/80 md:grid-cols-4">
          <TabsTrigger
            value="upcoming"
            className="flex h-auto min-h-11 w-full items-center justify-center gap-1.5 whitespace-normal rounded-xl px-2.5 py-2 text-center text-xs font-bold leading-snug text-slate-600 transition-all data-active:bg-blue-600 data-active:text-white data-active:shadow-sm sm:text-sm"
          >
            <span>Sudah Dibooking</span>
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums">
              {upcoming.length}
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="pending"
            className="flex h-auto min-h-11 w-full items-center justify-center gap-1.5 whitespace-normal rounded-xl px-2.5 py-2 text-center text-xs font-bold leading-snug text-slate-600 transition-all data-active:bg-blue-600 data-active:text-white data-active:shadow-sm sm:text-sm"
          >
            <span>Menunggu Pembayaran DP</span>
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums">
              {awaitingPayment.length}
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="completed"
            className="flex h-auto min-h-11 w-full items-center justify-center gap-1.5 whitespace-normal rounded-xl px-2.5 py-2 text-center text-xs font-bold leading-snug text-slate-600 transition-all data-active:bg-blue-600 data-active:text-white data-active:shadow-sm sm:text-sm"
          >
            <span>Selesai</span>
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums">
              {completed.length}
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="closed"
            className="flex h-auto min-h-11 w-full items-center justify-center gap-1.5 whitespace-normal rounded-xl px-2.5 py-2 text-center text-xs font-bold leading-snug text-slate-600 transition-all data-active:bg-blue-600 data-active:text-white data-active:shadow-sm sm:text-sm"
          >
            <span>Dibatalkan / Kedaluwarsa</span>
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums">
              {closed.length}
            </span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="upcoming">
          <BookingList
            items={upcoming}
            whatsappNumber={whatsappNumber}
            emptyText="Belum ada jadwal yang sudah dibooking. Pilih jadwal main di halaman Jadwal."
          />
        </TabsContent>

        <TabsContent value="pending">
          <BookingList
            items={awaitingPayment}
            whatsappNumber={whatsappNumber}
            emptyText="Tidak ada booking yang menunggu pembayaran DP."
          />
        </TabsContent>

        <TabsContent value="completed">
          <BookingList
            items={completed}
            whatsappNumber={whatsappNumber}
            emptyText="Belum ada booking yang selesai."
          />
        </TabsContent>

        <TabsContent value="closed">
          <BookingList
            items={closed}
            whatsappNumber={whatsappNumber}
            emptyText="Tidak ada booking yang dibatalkan atau kedaluwarsa."
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
