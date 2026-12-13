import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ScheduleExplorer } from '@/components/booking/schedule-explorer';
import type { DayScheduleResponse, ScheduleSlotItem } from '@/modules/booking/schedule';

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

function renderSchedule(options: { isAuthenticated?: boolean; maxBookingHours?: number } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const initialSchedule: DayScheduleResponse = {
    date: '2026-12-01',
    isOpen: true,
    minBookingHours: 1,
    maxBookingHours: options.maxBookingHours ?? 3,
    maxAdvanceDays: 14,
    dpMode: 'FIXED',
    dpMinPercent: 30,
    dpMinAmount: 100_000,
    dpNightMinAmount: 150_000,
    holdMinutes: 5,
    slots: [
      makeSlot(8, 'AVAILABLE', 325_000, false),
      makeSlot(14, 'BOOKED', 425_000, false),
      {
        ...makeSlot(15, 'UNAVAILABLE', 425_000, false),
        reason: 'Slot sedang diblokir: Perawatan Rumput',
        blackoutReason: 'Perawatan Rumput',
      },
      makeSlot(19, 'AVAILABLE', 525_000, true),
      makeSlot(20, 'AVAILABLE', 525_000, true),
      makeSlot(21, 'AVAILABLE', 525_000, true),
      makeSlot(22, 'AVAILABLE', 525_000, true),
    ],
    lateNightExtension: {
      available: true,
      pricePerHour: 525_000,
      thirdHourAvailable: true,
      thirdHourPricePerHour: 525_000,
    },
  };

  return render(
    <QueryClientProvider client={queryClient}>
      <ScheduleExplorer
        initialDate="2026-12-01"
        todayIso="2026-12-01"
        initialSchedule={initialSchedule}
        isAuthenticated={options.isAuthenticated ?? true}
      />
    </QueryClientProvider>,
  );
}

describe('ScheduleExplorer component', () => {
  it('groups slots by time of day with redesigned date picker and without filter bar below dates', () => {
    renderSchedule();

    expect(screen.getByText(/Pilih Hari & Tanggal Main/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pilih Kalender/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hari sebelumnya' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Hari berikutnya' })).not.toBeDisabled();

    // Filter bar di bawah pemilih tanggal telah dihilangkan
    expect(screen.queryByRole('button', { name: 'Semua Jam' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Semua Sesi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tarif Malam' })).not.toBeInTheDocument();

    expect(screen.getByText('Sesi Pagi')).toBeInTheDocument();
    expect(screen.getByText('Sesi Siang & Sore')).toBeInTheDocument();
    expect(screen.getByText('Sesi Malam (Lampu Stadion)')).toBeInTheDocument();
    expect(screen.getByText('19:00 - 20:00')).toBeInTheDocument();
  });

  it('supports extending last slot 22:00 to 24:00 (2 hours) with unified total', () => {
    renderSchedule({ isAuthenticated: true, maxBookingHours: 2 });

    fireEvent.click(screen.getByRole('button', { name: /22:00 - 23:00/i }));
    const extendBtn = screen.getByRole('button', { name: /2 Jam \(22:00 – 24:00\)/i });
    fireEvent.click(extendBtn);

    expect(screen.getByRole('link', { name: 'Lanjutkan' })).toHaveAttribute(
      'href',
      '/booking/baru?date=2026-12-01&startHour=22&hours=2',
    );
  });

  it('supports close-order 22:00 start for 3 hours up to 01:00 WIB when maxBookingHours is 3', () => {
    renderSchedule({ isAuthenticated: true, maxBookingHours: 3 });

    fireEvent.click(screen.getByRole('button', { name: /22:00 - 23:00/i }));
    const extend3Btn = screen.getByRole('button', { name: /3 Jam \(22:00 – 01:00\)/i });
    fireEvent.click(extend3Btn);

    expect(screen.getByText(/22:00 – 01:00 WIB \(3 jam\)/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lanjutkan' })).toHaveAttribute(
      'href',
      '/booking/baru?date=2026-12-01&startHour=22&hours=3',
    );
  });

  it('selects contiguous slots, computes booking link, and resets cleanly', () => {
    renderSchedule({ isAuthenticated: false, maxBookingHours: 1 });

    const slot19 = screen.getByRole('button', { name: /19:00 - 20:00/i });
    expect(slot19).toHaveAttribute('data-slot-status', 'AVAILABLE');
    fireEvent.click(slot19);

    const continueLink = screen.getByRole('link', { name: 'Lanjutkan' });
    expect(continueLink).toHaveAttribute(
      'href',
      '/masuk?next=%2Fbooking%2Fbaru%3Fdate%3D2026-12-01%26startHour%3D19%26hours%3D1',
    );

    const slot20 = screen.getByRole('button', { name: /20:00 - 21:00/i });
    fireEvent.click(slot20);
    expect(screen.getByRole('alert')).toHaveTextContent('Maksimal pemesanan 1 jam berurutan.');

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.queryByRole('link', { name: 'Lanjutkan' })).not.toBeInTheDocument();
  });

  it('supports up to 3 consecutive hours and calculates per-hour DP (Rp100rb/jam daytime vs Rp150rb/jam night)', () => {
    renderSchedule({ isAuthenticated: true, maxBookingHours: 3 });

    fireEvent.click(screen.getByRole('button', { name: /08:00 - 09:00/i }));
    expect(screen.getByText(/DP Min:/).closest('p')).toHaveTextContent(/Rp\s*100\.000/);

    fireEvent.click(screen.getByRole('button', { name: /19:00 - 20:00/i }));
    fireEvent.click(screen.getByRole('button', { name: /20:00 - 21:00/i }));
    fireEvent.click(screen.getByRole('button', { name: /21:00 - 22:00/i }));

    expect(screen.getByText(/DP Min:/).closest('p')).toHaveTextContent(/Rp\s*450\.000/);
    expect(screen.getByRole('link', { name: 'Lanjutkan' })).toHaveAttribute(
      'href',
      '/booking/baru?date=2026-12-01&startHour=19&hours=3',
    );
  });

  it('displays admin blackout reason clearly on blocked schedule slots for customers', () => {
    renderSchedule({ isAuthenticated: true, maxBookingHours: 3 });

    const blockedBtn = screen.getByRole('button', { name: /15:00 - 16:00/i });
    expect(blockedBtn).toBeDisabled();
    expect(blockedBtn).toHaveTextContent('Diblokir');
    expect(blockedBtn).toHaveTextContent('Alasan: Perawatan Rumput');
  });

  it('shows compact dismissible floating pill when idle and collapsible summary bar when slots are selected', () => {
    renderSchedule({ isAuthenticated: true, maxBookingHours: 3 });

    const hud = screen.getByTestId('schedule-floating-hud');
    expect(hud).toHaveTextContent(/Pilih 1–3 slot jam berurutan/i);
    expect(screen.queryByRole('button', { name: 'Lanjutkan' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tutup petunjuk jadwal' }));
    expect(screen.queryByTestId('schedule-floating-hud')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /19:00 - 20:00/i }));
    expect(screen.getByTestId('schedule-floating-hud')).toBeInTheDocument();
    expect(screen.getByTestId('schedule-hud-pricing').className).not.toContain('truncate');
    expect(screen.getByTestId('schedule-hud-pricing').className).toContain('flex-wrap');
    expect(screen.getByRole('link', { name: 'Lanjutkan' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Perkecil ringkasan' }));
    expect(screen.getByRole('button', { name: 'Tampilkan detail pilihan' })).toHaveTextContent(
      /1 jam.*DP Rp\s*150\.000/i,
    );
    expect(screen.getByRole('link', { name: 'Lanjutkan' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan detail pilihan' }));
    expect(screen.getByRole('button', { name: 'Perkecil ringkasan' })).toBeInTheDocument();
  });
});
