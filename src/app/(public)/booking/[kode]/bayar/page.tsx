import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, Landmark } from 'lucide-react';
import { resolveCheckoutFlowState } from '@/lib/payment-proof-status';
import { requirePageAuth } from '@/modules/auth/guards';
import { createOrGetPaymentCharge, getBookingPaymentOverview } from '@/modules/payment/service';
import { BookingFlowStepper } from '@/components/booking/booking-flow-stepper';
import { PaymentCheckoutPanel } from '@/components/booking/payment-checkout-panel';

async function PayBookingContent({
  paramsPromise,
  searchParamsPromise,
}: {
  paramsPromise: Promise<{ kode: string }>;
  searchParamsPromise: Promise<{ type?: string }>;
}) {
  const { kode } = await paramsPromise;
  const sp = await searchParamsPromise;
  const requestedType = sp.type === 'PELUNASAN' ? 'PELUNASAN' : undefined;

  const returnPath = `/booking/${encodeURIComponent(kode)}/bayar${
    requestedType ? `?type=${requestedType}` : ''
  }`;
  const user = await requirePageAuth(returnPath);

  let overview = await getBookingPaymentOverview(user, kode);
  if (!overview) {
    notFound();
  }

  const flowState = resolveCheckoutFlowState(
    overview.booking,
    overview.payments,
    overview.activePendingPayment,
    requestedType,
  );

  if (flowState.isPaymentComplete) {
    redirect(`/booking/${encodeURIComponent(overview.booking.code)}`);
  }

  const effectiveRequestedType =
    requestedType ?? (flowState.isPelunasanFlow ? 'PELUNASAN' : undefined);

  let chargeError: string | null = null;
  const shouldEnsureCharge =
    !overview.activePendingPayment &&
    (overview.booking.status === 'PENDING_PAYMENT' ||
      (effectiveRequestedType === 'PELUNASAN' &&
        overview.booking.remainingAmount > 0 &&
        (overview.booking.status === 'CONFIRMED' || overview.booking.status === 'CHECKED_IN')));

  if (shouldEnsureCharge) {
    const chargeResult = await createOrGetPaymentCharge(user, kode, {
      requestedType: effectiveRequestedType,
    });
    if (!chargeResult.ok) {
      chargeError = chargeResult.error;
    } else {
      overview = (await getBookingPaymentOverview(user, kode)) ?? overview;
    }
  }

  return (
    <PaymentCheckoutPanel
      initialOverview={overview}
      chargeError={chargeError}
      requestedType={effectiveRequestedType}
    />
  );
}

export default function PayBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ kode: string }>;
  searchParams: Promise<{ type?: string }>;
}) {
  return (
    <div className="min-h-screen bg-slate-50/60 pb-14">
      <section className="relative overflow-hidden bg-gradient-to-br from-[#020817] via-[#0a1d56] to-[#1d4ed8] text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-sky-400/20 blur-3xl"
        />
        <div className="container relative z-10 mx-auto max-w-4xl px-4 py-8 sm:py-10">
          <Link
            href="/akun/booking"
            className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-200 hover:text-white hover:underline"
          >
            <ArrowLeft className="size-3.5" />
            Daftar Booking Saya
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex size-10 items-center justify-center rounded-xl border border-white/20 bg-white p-1.5 shadow-md">
              <Image
                src="/images/sob7-brand-icon.png"
                alt="SOB.7"
                width={32}
                height={32}
                className="h-full w-full object-contain"
              />
            </span>
            <h1 className="font-display text-2xl font-black tracking-tight sm:text-3xl">
              Pembayaran Transfer Bank Manual
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
              <Landmark className="size-3" />
              Rekening Owner
            </span>
          </div>
          <p className="mt-2 max-w-xl text-xs text-blue-100/90 sm:text-sm">
            Transfer ke rekening Owner SOB.7 lalu unggah bukti transfer sebelum batas waktu habis
            agar segera dikonfirmasi Admin.
          </p>
        </div>
      </section>

      <div className="container relative z-20 mx-auto -mt-5 max-w-4xl space-y-6 px-4">
        <BookingFlowStepper currentStep={3} />

        <Suspense
          fallback={
            <div className="rounded-2xl border border-blue-100 bg-white p-6 text-sm text-slate-500 shadow-sm">
              Memuat rincian pembayaran...
            </div>
          }
        >
          <PayBookingContent paramsPromise={params} searchParamsPromise={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
