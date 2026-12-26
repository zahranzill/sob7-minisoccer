import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HeroShowcase } from '@/components/home/hero-showcase';
import { LiveAvailabilityTabs } from '@/components/home/live-availability-tabs';
import { PricingAndHoursSection } from '@/components/home/pricing-and-hours-section';
import {
  FacilitiesSection,
  HowItWorksSection,
} from '@/components/home/how-it-works-and-facilities';
import type { ScheduleSlotItem } from '@/modules/booking/schedule';
import type { OperatingHourRecord, PricingRuleRecord } from '@/modules/venue/types';

afterEach(() => {
  cleanup();
});

function makeSlot(
  hour: number,
  status: ScheduleSlotItem['status'],
  pricePerHour: number,
  isPeak: boolean,
): ScheduleSlotItem {
  return {
    hour,
    startIso: `2026-12-01T${String(hour).padStart(2, '0')}:00:00+07:00`,
    endIso: `2026-12-01T${String(hour + 1).padStart(2, '0')}:00:00+07:00`,
    label: `${String(hour).padStart(2, '0')}:00 - ${String(hour + 1).padStart(2, '0')}:00`,
    status,
    pricePerHour,
    isPeak,
  };
}

describe('Homepage UI components', () => {
  it('renders HeroShowcase heading, starting price, booking link, real field backdrop, and black vignette', () => {
    const { container } = render(
      <HeroShowcase
        venueName="SOB.7 Mini Soccer"
        description="Lapangan mini soccer standar terbaik."
        address="Jl. Contoh No. 7"
        timezone="Asia/Jakarta"
        startingPrice={450_000}
        sampleMinDp={135_000}
        dpSummaryLabel="Min 30%"
        minBookingHours={1}
        maxBookingHours={2}
        holdMinutes={5}
        todayHoursLabel="07:00 – 23:00"
        todayIsOpen={true}
        todayAvailableCount={8}
        tomorrowAvailableCount={12}
        todayDate="2026-12-01"
        tomorrowDate="2026-12-02"
        waHref="https://wa.me/6281100000002"
        mapHref="https://maps.google.com/?q=-6.2,106.8"
        hasLiveDb={true}
      />,
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('SOB.7 Mini Soccer');
    expect(screen.getByRole('link', { name: /Booking Sekarang/i })).toHaveAttribute(
      'href',
      '/jadwal',
    );
    expect(screen.getByText(/8 Slot Kosong Hari Ini/i)).toBeInTheDocument();
    expect(screen.getByText(/Free Wasit & Minuman 1 Karton/i)).toBeInTheDocument();
    expect(screen.getByText(/Fleksibel \/ Min\. 8v8/i)).toBeInTheDocument();
    expect(screen.queryByText(/Durasi 1–2 Jam/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Hold Slot 5 Menit/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Konfirmasi Otomatis/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/7v7/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Format Arena/i)).not.toBeInTheDocument();

    const heroSection = screen.getByTestId('hero-showcase-section');
    expect(heroSection).toHaveClass('bg-black');
    expect(heroSection.className).not.toContain('#0a1d56');
    expect(screen.getByTestId('hero-vignette-overlay')).toBeInTheDocument();

    const imgs = Array.from(container.querySelectorAll('img'));
    expect(
      imgs.some((img) =>
        decodeURIComponent(img.getAttribute('src') ?? '').includes('lapangan-panorama-gawang.jpg'),
      ),
    ).toBe(true);
    expect(
      imgs.some((img) =>
        decodeURIComponent(img.getAttribute('src') ?? '').includes('lapangan-sob7-arena2.jpeg'),
      ),
    ).toBe(true);
    expect(screen.getByText('Min 30%')).toBeInTheDocument();
    expect(screen.getByText('Metode Bayar')).toBeInTheDocument();
    expect(screen.getByText('QRIS')).toBeInTheDocument();
    expect(screen.queryByText('Transfer Bank')).not.toBeInTheDocument();
  });

  it('renders tiered fixed DP cleanly inside the HeroShowcase scoreboard strip without wrapping', () => {
    render(
      <HeroShowcase
        venueName="SOB.7 Mini Soccer"
        description="Lapangan mini soccer standar terbaik."
        address="Jl. Contoh No. 7"
        timezone="Asia/Jakarta"
        startingPrice={325_000}
        sampleMinDp={100_000}
        dpSummaryLabel="DP Rp 100.000 / Rp 150.000 per jam"
        dpDayAmount={100_000}
        dpNightAmount={150_000}
        minBookingHours={1}
        maxBookingHours={3}
        holdMinutes={5}
        todayHoursLabel="07:00 – 22:00"
        todayIsOpen={true}
        todayAvailableCount={10}
        tomorrowAvailableCount={16}
        todayDate="2026-12-06"
        tomorrowDate="2026-12-07"
        waHref="https://wa.me/6281100000002"
        mapHref="https://maps.google.com/?q=-6.2,106.8"
        hasLiveDb={true}
      />,
    );

    const tieredBox = screen.getByTestId('hero-dp-tiered');
    expect(tieredBox).toBeInTheDocument();
    expect(tieredBox).toHaveTextContent('Jam 07–17');
    expect(tieredBox).toHaveTextContent('Rp100rb/jam');
    expect(tieredBox).toHaveTextContent('Jam 17–22+');
    expect(tieredBox).toHaveTextContent('Rp150rb/jam');
    expect(screen.queryByText(/DP Rp 100\.000 \/ Rp 150\.000/)).not.toBeInTheDocument();
  });

  it('switches day tabs and filters peak slots in LiveAvailabilityTabs', () => {
    const todaySlots = [
      makeSlot(9, 'AVAILABLE', 450_000, false),
      makeSlot(17, 'BOOKED', 650_000, true),
      {
        ...makeSlot(18, 'UNAVAILABLE', 650_000, true),
        reason: 'Slot sedang diblokir: Turnamen Lokal',
        blackoutReason: 'Turnamen Lokal',
      },
    ];
    const tomorrowSlots = [
      makeSlot(10, 'AVAILABLE', 450_000, false),
      makeSlot(19, 'AVAILABLE', 650_000, true),
    ];

    render(
      <LiveAvailabilityTabs
        days={[
          {
            key: 'today',
            title: 'Hari Ini',
            date: '2026-12-01',
            dateLabel: 'Sel, 01 Des 2026',
            isOpen: true,
            slots: todaySlots,
          },
          {
            key: 'tomorrow',
            title: 'Besok',
            date: '2026-12-02',
            dateLabel: 'Rab, 02 Des 2026',
            isOpen: true,
            slots: tomorrowSlots,
          },
        ]}
      />,
    );

    expect(screen.getByText('09:00')).toBeInTheDocument();
    expect(screen.getAllByText('Diblokir').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Turnamen Lokal')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Besok/i }));
    expect(screen.getByText('19:00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tarif Malam' }));
    expect(screen.getByText('19:00')).toBeInTheDocument();
    expect(screen.queryByText('10:00')).not.toBeInTheDocument();
  });

  it('displays Weekday (325/425/525) & Weekend (350/450/550) pricing with fixed DP tiers and highlights today operating hour', () => {
    const rules: PricingRuleRecord[] = [
      {
        id: '1',
        fieldId: 1,
        dayType: 'WEEKDAY',
        label: 'Pagi',
        isPeak: false,
        startTime: '07:00:00',
        endTime: '14:00:00',
        pricePerHour: 325_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        id: '2',
        fieldId: 1,
        dayType: 'WEEKDAY',
        label: 'Sore',
        isPeak: false,
        startTime: '14:00:00',
        endTime: '17:00:00',
        pricePerHour: 425_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        id: '3',
        fieldId: 1,
        dayType: 'WEEKDAY',
        label: 'Malam',
        isPeak: true,
        startTime: '17:00:00',
        endTime: '24:00:00',
        pricePerHour: 525_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        id: '4',
        fieldId: 1,
        dayType: 'WEEKEND',
        label: 'Pagi',
        isPeak: false,
        startTime: '07:00:00',
        endTime: '14:00:00',
        pricePerHour: 350_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        id: '5',
        fieldId: 1,
        dayType: 'WEEKEND',
        label: 'Sore',
        isPeak: false,
        startTime: '14:00:00',
        endTime: '17:00:00',
        pricePerHour: 450_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        id: '6',
        fieldId: 1,
        dayType: 'WEEKEND',
        label: 'Malam',
        isPeak: true,
        startTime: '17:00:00',
        endTime: '24:00:00',
        pricePerHour: 550_000,
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
    ];

    const hours: OperatingHourRecord[] = [
      { dayOfWeek: 0, openTime: '07:00:00', closeTime: '24:00:00', isOpen: true },
      { dayOfWeek: 1, openTime: '07:00:00', closeTime: '24:00:00', isOpen: true },
    ];

    const { container } = render(
      <PricingAndHoursSection
        pricingRules={rules}
        operatingHours={hours}
        todayDayOfWeek={1}
        dpMode="FIXED"
        dpMinPercent={30}
        dpMinAmount={100_000}
        dpNightMinAmount={150_000}
      />,
    );

    expect(screen.getByText('Weekday & Weekend')).toBeInTheDocument();
    expect(screen.getByText('Sesi Pagi')).toBeInTheDocument();
    expect(screen.getByText('Sesi Sore')).toBeInTheDocument();
    expect(screen.getByText(/Rp\s*325\.000/)).toBeInTheDocument();
    expect(screen.getByText(/Rp\s*425\.000/)).toBeInTheDocument();
    expect(screen.getByText(/Rp\s*525\.000/)).toBeInTheDocument();
    expect(screen.getByText(/Rp\s*350\.000/)).toBeInTheDocument();
    expect(screen.getByText(/Rp\s*450\.000/)).toBeInTheDocument();
    expect(screen.getByText(/Rp\s*550\.000/)).toBeInTheDocument();
    expect(screen.getAllByText(/Rp\s*100\.000\/jam/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/Rp\s*150\.000\/jam/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Hari Ini')).toBeInTheDocument();
    expect(screen.getAllByText('07:00 – 23:00 WIB (Close Order)').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/23:00 – 00:00 WIB/i)).toBeInTheDocument();

    const peakLabel = screen.getByText('Sesi Malam · Hingga Tutup');
    expect(peakLabel).toBeInTheDocument();

    expect(container.querySelector('.sob7-stripe-pattern')).toBeNull();
    expect(container.querySelector('.sob7-diagonal-amber')).toBeNull();
    const peakCard = peakLabel.closest('div.bg-gradient-to-br');
    expect(peakCard).toBeInTheDocument();
    expect(peakCard).toHaveStyle({ backgroundColor: 'rgb(10, 36, 114)' });
    expect(peakCard).toHaveClass('from-[#0a2472]');
  });

  it('renders booking steps and facility cards cleanly including free referee & drink banner', () => {
    render(
      <>
        <HowItWorksSection holdMinutes={5} />
        <FacilitiesSection
          facilities={['Rumput Sintetis', 'Lampu Malam', 'Toilet / Kamar Mandi Bersih']}
        />
      </>,
    );

    expect(screen.getByText('Booking Lapangan Hanya 4 Langkah')).toBeInTheDocument();
    expect(screen.getByText(/1 Booking Free Wasit & Free Minuman per Karton/i)).toBeInTheDocument();
    expect(screen.getByText('Rumput Sintetis')).toBeInTheDocument();
    expect(screen.getByText('Lampu Malam')).toBeInTheDocument();
    expect(screen.getByText('Toilet / Kamar Mandi Bersih')).toBeInTheDocument();
  });

  it('renders only Daftar Harga without Jam Operasional weekly list when showOperatingHours is false', () => {
    render(
      <PricingAndHoursSection
        pricingRules={[
          {
            id: 'rule-1',
            fieldId: 1,
            dayType: 'WEEKDAY',
            startTime: '07:00:00',
            endTime: '14:00:00',
            pricePerHour: 325_000,
            isPeak: false,
            label: 'Pagi',
            validFrom: '2026-01-01',
            validTo: null,
            isActive: true,
          },
        ]}
        operatingHours={[{ dayOfWeek: 1, openTime: '07:00:00', closeTime: '23:00:00', isOpen: true }]}
        todayDayOfWeek={1}
        dpMode="FIXED"
        dpMinPercent={30}
        dpMinAmount={100_000}
        dpNightMinAmount={150_000}
        showOperatingHours={false}
      />,
    );

    expect(screen.getByText('Daftar Harga Sewa Lapangan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Cek Jadwal & Booking/i })).toBeInTheDocument();
    expect(screen.queryByText('Jam Operasional')).not.toBeInTheDocument();
  });
});
