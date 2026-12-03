import { Suspense } from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, MessageCircle, TicketCheck, Upload } from 'lucide-react';
import { resolveBookingProofState } from '@/lib/payment-proof-status';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import { requirePageAuth } from '@/modules/auth/guards';
import { getBookingPaymentOverview } from '@/modules/payment/service';
import { BookingFlowStepper } from '@/components/booking/booking-flow-stepper';
import { BookingReceiptCard } from '@/components/booking/booking-receipt-card';
import { buttonVariants } from '@/components/ui/button';

async function BookingDetailContent({
  paramsPromise,
  searchParamsPromise,
}: {
  paramsPromise: Promise<{ kode: string }>;
  searchParamsPromise: Promise<{ payError?: string }>;
}) {
  const { kode } = await paramsPromise;
  const sp = await searchParamsPromise;

  const user = await requirePageAuth(`/booking/${encodeURIComponent(kode)}`);
  const overview = await getBookingPaymentOverview(user, kode);

  if (!overview) {
    notFound();
  }

  if (overview.booking.status === 'PENDING_PAYMENT') {
    redirect(`/booking/${encodeURIComponent(overview.booking.code)}/bayar`);
  }

  const { booking, payments, activePendingPayment, whatsappNumber } = overview;
  const { unresolvedRejectedProof } = resolveBookingProofState(
    booking,
    payments,
    activePendingPayment,
  );
  const canSettleRemaining =
    booking.remainingAmount > 0 &&
    (booking.status === 'CONFIRMED' || booking.status === 'CHECKED_IN');
  const reuploadHref = `/booking/${encodeURIComponent(booking.code)}/bayar${
    unresolvedRejectedProof?.type === 'PELUNASAN' ||
    (booking.paidAmount > 0 && booking.remainingAmount > 0)
      ? '?type=PELUNASAN'
      : ''
  }`;

  const waUrl = buildWhatsAppUrl(
    whatsappNumber,
    `Halo Admin SOB.7, saya ingin menanyakan booking dengan kode ${booking.code}.`,
  );

  return (
    <div className="space-y-6">
      <BookingReceiptCard overview={overview} payError={sp.payError ?? null} />

      <div className="flex flex-wrap items-center gap-3 print:hidden">
        {unresolvedRejectedProof && canSettleRemaining ? (
          <Link
            href={reuploadHref}
            className={buttonVariants({
              size: 'lg',
              className: 'bg-rose-600 font-bold text-white hover:bg-rose-700',
            })}
          >
            <Upload className="mr-2 size-4" />
            Upload Ulang Bukti Pembayaran
          </Link>
        ) : null}

        <a
          href={waUrl}
          target="_blank"
          rel="noreferrer"
          className={buttonVariants({ variant: 'outline' })}
        >
          <MessageCircle className="mr-1.5 size-4" />
          Hubungi Admin via WhatsApp
        </a>

        <Link href="/akun/booking" className={buttonVariants({ variant: 'ghost' })}>
          Daftar Booking Saya
        </Link>
      </div>
    </div>
  );
}

export default function BookingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ kode: string }>;
  searchParams: Promise<{ payError?: string }>;
}) {
  return (
    <div className="min-h-screen bg-slate-50/60 pb-14 print:bg-white print:pb-0">
      <section className="relative overflow-hidden bg-gradient-to-br from-[#020817] via-[#0a1d56] to-[#1d4ed8] text-white print:hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-emerald-400/20 blur-3xl"
        />
        <div className="container relative z-10 mx-auto max-w-4xl px-4 py-8 sm:py-10">
          <Link
            href="/akun/booking"
            className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-200 hover:text-white hover:underline"
          >
            <ArrowLeft className="size-3.5" />
            Daftar Booking Saya
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-white/10 text-emerald-300">
              <TicketCheck className="size-4" />
            </span>
            <h1 className="font-display text-2xl font-black tracking-tight sm:text-3xl">
              Detail &amp; Bukti Booking
            </h1>
          </div>
          <p className="mt-2 max-w-xl text-xs text-blue-100/90 sm:text-sm">
            Simpan atau tunjukkan kode booking di bawah ini kepada petugas lapangan saat check-in.
          </p>
        </div>
      </section>

      <div className="container relative z-20 mx-auto -mt-5 max-w-4xl space-y-6 px-4 print:mt-0 print:max-w-none print:px-0">
        <BookingFlowStepper currentStep={4} />

        <Suspense
          fallback={
            <div className="rounded-2xl border border-blue-100 bg-white p-6 text-sm text-slate-500 shadow-sm">
              Memuat bukti booking...
            </div>
          }
        >
          <BookingDetailContent paramsPromise={params} searchParamsPromise={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
