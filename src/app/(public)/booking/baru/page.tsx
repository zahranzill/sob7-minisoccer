import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { CalendarCheck2, ShieldCheck } from 'lucide-react';
import { requirePageAuth } from '@/modules/auth/guards';
import { calculateBookingPrice, calculateMinimumDp } from '@/modules/booking/pricing';
import { validateBookingRules } from '@/modules/booking/rules';
import { jakartaDateHourToDate } from '@/modules/booking/schedule';
import { getBookingQuoteInputs } from '@/modules/venue/service';
import { BookingCheckoutForm } from '@/components/booking/booking-checkout-form';
import { BookingFlowStepper } from '@/components/booking/booking-flow-stepper';
import { Button } from '@/components/ui/button';

async function BookingBaruContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const date = typeof params.date === 'string' ? params.date : '';
  const startHour = typeof params.startHour === 'string' ? Number(params.startHour) : NaN;
  const hours = typeof params.hours === 'string' ? Number(params.hours) : NaN;

  const currentQuery =
    date && !Number.isNaN(startHour) && !Number.isNaN(hours)
      ? `/booking/baru?date=${encodeURIComponent(date)}&startHour=${startHour}&hours=${hours}`
      : '/booking/baru';

  await requirePageAuth(currentQuery);

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isInteger(startHour) ||
    !Number.isInteger(hours) ||
    hours < 1
  ) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-4">
        <p className="text-slate-600">
          Pilih tanggal dan jam bermain terlebih dahulu pada halaman jadwal.
        </p>
        <Link href="/jadwal">
          <Button>Pilih Jadwal</Button>
        </Link>
      </div>
    );
  }

  const startAt = jakartaDateHourToDate(date, startHour);
  const endAt = new Date(startAt.getTime() + hours * 3_600_000);
  const { settings, operatingHours, pricingRules, holidays, blackouts } =
    await getBookingQuoteInputs();

  const ruleCheck = validateBookingRules({
    startAt,
    endAt,
    now: new Date(),
    settings: {
      minBookingHours: settings.minBookingHours,
      maxBookingHours: settings.maxBookingHours,
      maxAdvanceDays: settings.maxAdvanceDays,
    },
    operatingHours,
    blackouts: blackouts.map((b) => ({
      id: b.id,
      startAt: new Date(b.startAt),
      endAt: new Date(b.endAt),
      reason: b.reason,
    })),
  });

  if (!ruleCheck.valid) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 space-y-4">
        <p className="font-medium text-red-800">{ruleCheck.message}</p>
        <Link href={`/jadwal?tanggal=${encodeURIComponent(date)}`}>
          <Button variant="outline">Kembali ke Jadwal</Button>
        </Link>
      </div>
    );
  }

  const quote = calculateBookingPrice({
    startAt,
    endAt,
    rules: pricingRules,
    holidays,
  });

  const minDpAmount = calculateMinimumDp(
    quote.totalAmount,
    {
      mode: settings.dpMode,
      minPercent: settings.dpMinPercent,
      minAmount: settings.dpMinAmount,
      nightMinAmount: settings.dpNightMinAmount,
    },
    { startAt, endAt },
  );

  return (
    <BookingCheckoutForm
      date={date}
      startHour={startHour}
      hours={hours}
      totalAmount={quote.totalAmount}
      minDpAmount={minDpAmount}
      holdMinutes={settings.holdMinutes}
      policyVersion={settings.policyVersion}
      breakdown={quote.breakdown}
    />
  );
}

export default function BookingBaruPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <div className="min-h-screen bg-slate-50/60 pb-10 sm:pb-14">
      <section className="relative overflow-hidden bg-gradient-to-br from-[#020817] via-[#0a1d56] to-[#1d4ed8] text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-10 h-64 w-64 rounded-full bg-emerald-400/15 blur-3xl"
        />
        <div className="container relative z-10 mx-auto px-4 py-5 sm:py-9">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-100 backdrop-blur sm:px-3 sm:py-1 sm:text-xs">
            <CalendarCheck2 className="size-3.5 text-emerald-300" />
            SOB.7 Mini Soccer &middot; Konfirmasi Jadwal
          </span>
          <div className="mt-2 flex items-center gap-3 sm:mt-3 sm:gap-3.5">
            <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white p-1.5 shadow-md sm:flex">
              <Image
                src="/images/sob7-brand-icon.png"
                alt="SOB.7"
                width={32}
                height={32}
                className="h-full w-full object-contain"
              />
            </div>
            <h1 className="font-display text-2xl font-black tracking-tight sm:text-3xl">
              Ringkasan &amp; Pembayaran
            </h1>
          </div>
          <p className="mt-1 max-w-2xl text-xs text-blue-100/90 sm:mt-1.5 sm:text-sm">
            Cek jadwal main, pilih DP atau Lunas, lalu buat booking untuk transfer bank.
          </p>
        </div>
      </section>

      <div className="container relative z-20 mx-auto -mt-4 space-y-4 px-3 sm:-mt-5 sm:space-y-5 sm:px-4">
        <BookingFlowStepper currentStep={2} />

        <Suspense
          fallback={
            <div className="flex items-center gap-2 rounded-2xl border border-blue-100 bg-white p-8 text-sm text-slate-500 shadow-sm">
              <ShieldCheck className="size-4 text-blue-600" />
              Memuat ringkasan pesanan &amp; tarif lapangan...
            </div>
          }
        >
          <BookingBaruContent searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
