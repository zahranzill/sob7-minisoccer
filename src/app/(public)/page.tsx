import { Suspense } from 'react';
import Link from 'next/link';
import { connection } from 'next/server';
import { Calendar } from 'lucide-react';
import { formatIdr, formatJakartaDate, getOperatingHoursRangeInfo } from '@/lib/format';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import { getHomeOverviewFromDb } from '@/modules/booking/schedule';
import {
  AthleticTicker,
  FacilitiesSection,
  HowItWorksSection,
} from '@/components/home/how-it-works-and-facilities';
import { ClosingCtaSection } from '@/components/home/closing-cta-section';
import { HeroShowcase } from '@/components/home/hero-showcase';
import { LiveAvailabilityTabs } from '@/components/home/live-availability-tabs';
import { PricingAndHoursSection } from '@/components/home/pricing-and-hours-section';
import { Button } from '@/components/ui/button';

async function HomeContent() {
  await connection();
  const overview = await getHomeOverviewFromDb().catch(() => null);

  if (!overview) {
    const fallbackWa = buildWhatsAppUrl(
      '6285284661686',
      'Halo Admin SOB.7 Mini Soccer, saya ingin bertanya mengenai jadwal lapangan.',
    );

    return (
      <div className="space-y-14 pb-20">
        <HeroShowcase
          venueName="SOB.7 Mini Soccer"
          description="Lapangan mini soccer fleksibel (minimal 8v8) dengan rumput sintetis, pencahayaan malam stadion, dan pemesanan jadwal real-time anti bentrok."
          address="Lihat jadwal dan hubungi admin untuk detail lokasi terkini"
          timezone="Asia/Jakarta"
          startingPrice={null}
          sampleMinDp={null}
          dpSummaryLabel="DP Rp100rb / Rp150rb per jam"
          dpDayAmount={100_000}
          dpNightAmount={150_000}
          minBookingHours={1}
          maxBookingHours={3}
          holdMinutes={5}
          todayHoursLabel="07:00 – 22:00"
          todayHoursCaption="Close Order 22:00 WIB"
          todayIsOpen={null}
          todayAvailableCount={null}
          tomorrowAvailableCount={null}
          todayDate={null}
          tomorrowDate={null}
          waHref={fallbackWa}
          mapHref={null}
          hasLiveDb={false}
        />

        <AthleticTicker
          items={[
            '1 Booking Free Wasit & Minuman 1 Karton',
            'Jam Operasional 07:00–22:00 WIB (Close Order)',
            'Tarif Weekday Mulai Rp325rb • Weekend Mulai Rp350rb',
            'DP Rp100rb/jam (07–17) & Rp150rb/jam (17–22+)',
            'Maksimal Booking 3 Jam',
            'Booking Real-Time',
            'Anti Bentrok Jadwal',
          ]}
        />

        <section className="container mx-auto px-4">
          <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50/90 p-6 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-amber-950">
                Jadwal Langsung Menunggu Koneksi Database
              </h2>
              <p className="mt-1 text-sm text-amber-800">
                Data slot dan tarif akan tampil otomatis setelah layanan PostgreSQL aktif serta
                migrasi dan seed dijalankan.
              </p>
            </div>
            <Link href="/jadwal" className="shrink-0">
              <Button className="bg-blue-600 text-white hover:bg-blue-700">
                <Calendar className="mr-2 h-4 w-4" />
                Buka Halaman Jadwal
              </Button>
            </Link>
          </div>
        </section>

        <HowItWorksSection holdMinutes={5} />
      </div>
    );
  }

  const {
    settings,
    operatingHours,
    pricingRules,
    startingPrice,
    sampleMinDp,
    todayDayOfWeek,
    today,
    tomorrow,
  } = overview;

  const mapHref =
    settings.mapUrl ||
    (settings.lat !== null && settings.lng !== null
      ? `https://maps.google.com/?q=${settings.lat},${settings.lng}`
      : `https://maps.google.com/?q=${encodeURIComponent(settings.address)}`);

  const waHref = buildWhatsAppUrl(
    settings.whatsappNumber,
    `Halo Admin ${settings.name}, saya ingin bertanya mengenai jadwal lapangan.`,
  );

  const todayAvailable = today.slots.filter((s) => s.status === 'AVAILABLE');
  const tomorrowAvailable = tomorrow.slots.filter((s) => s.status === 'AVAILABLE');

  const todayOperating = operatingHours.find((oh) => oh.dayOfWeek === todayDayOfWeek);
  const todayHoursInfo =
    todayOperating && todayOperating.isOpen
      ? getOperatingHoursRangeInfo(todayOperating.openTime, todayOperating.closeTime)
      : null;
  const todayHoursLabel = todayHoursInfo ? todayHoursInfo.compactRange : 'Tutup';
  const todayHoursCaption = todayHoursInfo
    ? `Close Order ${todayHoursInfo.closeOrderLabel} WIB`
    : 'Hari ini tidak beroperasi';

  const dayDp = settings.dpMinAmount;
  const nightDp = settings.dpNightMinAmount ?? settings.dpMinAmount;
  const dpSummaryLabel =
    settings.dpMode === 'FIXED'
      ? nightDp > dayDp
        ? `DP ${formatIdr(dayDp)} / ${formatIdr(nightDp)} per jam`
        : `Min ${formatIdr(dayDp)}/jam`
      : `Min ${settings.dpMinPercent}%`;

  const tickerItems = [
    ...settings.facilities,
    '1 Booking Free Wasit & Minuman 1 Karton',
    'Tarif Khusus Weekday & Weekend / Libur',
    settings.dpMode === 'FIXED' && nightDp > dayDp
      ? `DP Per Jam ${formatIdr(dayDp)} (07–17) & ${formatIdr(nightDp)} (17–22+)`
      : `DP Per Jam ${formatIdr(dayDp)}`,
    'Jam Operasional 07:00–22:00 WIB (Close Order)',
    `Maksimal Booking ${settings.maxBookingHours} Jam`,
    'Booking Slot Real-Time',
    'Anti Bentrok Jadwal',
    `Hold Pembayaran ${settings.holdMinutes} Menit`,
    `Booking s.d. ${settings.maxAdvanceDays} Hari ke Depan`,
  ];

  return (
    <div className="space-y-14 pb-20">
      <HeroShowcase
        venueName={settings.name}
        description={
          settings.description ||
          'Lapangan mini soccer standar terbaik dengan pemesanan jadwal per jam secara real-time.'
        }
        address={settings.address}
        timezone={settings.timezone}
        startingPrice={startingPrice}
        sampleMinDp={sampleMinDp}
        dpSummaryLabel={dpSummaryLabel}
        dpDayAmount={settings.dpMode === 'FIXED' ? dayDp : null}
        dpNightAmount={settings.dpMode === 'FIXED' ? nightDp : null}
        minBookingHours={settings.minBookingHours}
        maxBookingHours={settings.maxBookingHours}
        holdMinutes={settings.holdMinutes}
        todayHoursLabel={todayHoursLabel}
        todayHoursCaption={todayHoursCaption}
        todayIsOpen={today.isOpen}
        todayAvailableCount={todayAvailable.length}
        tomorrowAvailableCount={tomorrowAvailable.length}
        todayDate={today.date}
        tomorrowDate={tomorrow.date}
        waHref={waHref}
        mapHref={mapHref}
        hasLiveDb={true}
      />

      <AthleticTicker items={tickerItems} />

      <LiveAvailabilityTabs
        days={[
          {
            key: 'today',
            title: 'Hari Ini',
            date: today.date,
            dateLabel: formatJakartaDate(`${today.date}T12:00:00+07:00`),
            isOpen: today.isOpen,
            slots: today.slots,
          },
          {
            key: 'tomorrow',
            title: 'Besok',
            date: tomorrow.date,
            dateLabel: formatJakartaDate(`${tomorrow.date}T12:00:00+07:00`),
            isOpen: tomorrow.isOpen,
            slots: tomorrow.slots,
          },
        ]}
      />

      <HowItWorksSection holdMinutes={settings.holdMinutes} />

      <PricingAndHoursSection
        pricingRules={pricingRules}
        operatingHours={operatingHours}
        todayDayOfWeek={todayDayOfWeek}
        dpMode={settings.dpMode}
        dpMinPercent={settings.dpMinPercent}
        dpMinAmount={settings.dpMinAmount}
        dpNightMinAmount={settings.dpNightMinAmount}
      />

      <FacilitiesSection facilities={settings.facilities} />

      <ClosingCtaSection
        venueName={settings.name}
        address={settings.address}
        mapHref={mapHref}
        waHref={waHref}
        dpMode={settings.dpMode}
        dpMinPercent={settings.dpMinPercent}
        dpMinAmount={settings.dpMinAmount}
        dpNightMinAmount={settings.dpNightMinAmount}
        settlementDeadlineHours={settings.settlementDeadlineHours}
        holdMinutes={settings.holdMinutes}
      />
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="bg-gradient-to-br from-[#040b1f] via-[#0b2369] to-[#1d4ed8] text-white">
          <div className="container mx-auto px-4 py-20 space-y-4">
            <div className="h-6 w-48 animate-pulse rounded-full bg-white/15" />
            <h1 className="text-4xl font-black tracking-tight sm:text-5xl">SOB.7 Mini Soccer</h1>
            <p className="max-w-lg text-sm text-blue-100/80">
              Memuat jadwal ketersediaan dan informasi venue...
            </p>
          </div>
        </div>
      }
    >
      <HomeContent />
    </Suspense>
  );
}
