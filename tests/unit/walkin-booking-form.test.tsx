import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WalkinBookingForm } from '@/components/admin/walkin-booking-form';
import type { DayScheduleResponse } from '@/modules/booking/schedule';

function buildSchedule(date: string): DayScheduleResponse {
  return {
    date,
    isOpen: true,
    minBookingHours: 1,
    maxBookingHours: 3,
    maxAdvanceDays: 30,
    dpMode: 'FIXED',
    dpMinPercent: 30,
    dpMinAmount: 100_000,
    dpNightMinAmount: 150_000,
    holdMinutes: 15,
    slots: [
      {
        hour: 18,
        startIso: `${date}T11:00:00Z`,
        endIso: `${date}T12:00:00Z`,
        label: '18:00–19:00',
        status: 'BOOKED',
        pricePerHour: null,
        isPeak: true,
        reason: 'Terbooking',
      },
      {
        hour: 19,
        startIso: `${date}T12:00:00Z`,
        endIso: `${date}T13:00:00Z`,
        label: '19:00–20:00',
        status: 'AVAILABLE',
        pricePerHour: 525_000,
        isPeak: true,
      },
      {
        hour: 20,
        startIso: `${date}T13:00:00Z`,
        endIso: `${date}T14:00:00Z`,
        label: '20:00–21:00',
        status: 'AVAILABLE',
        pricePerHour: 525_000,
        isPeak: true,
      },
      {
        hour: 21,
        startIso: `${date}T14:00:00Z`,
        endIso: `${date}T15:00:00Z`,
        label: '21:00–22:00',
        status: 'AVAILABLE',
        pricePerHour: 525_000,
        isPeak: true,
      },
    ],
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('WalkinBookingForm (Booking di Tempat Kasir)', () => {
  it('menampilkan indikator progres, legenda ketersediaan slot, info rekening Owner saat transfer, preset DP, dan checklist transaksi', async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: string | URL) => {
        const url = String(input);
        if (url.includes('/api/admin/customers/lookup')) {
          return {
            ok: true,
            json: async () => ({
              customer: {
                id: 'cust-1',
                name: 'Garuda Muda FC',
                phone: '081234567890',
              },
            }),
          };
        }
        return {
          ok: true,
          json: async () => buildSchedule('2026-12-07'),
        };
      }),
    );

    render(
      <QueryClientProvider client={qc}>
        <WalkinBookingForm
          initialDate="2026-12-06"
          initialHour={null}
          initialSchedule={buildSchedule('2026-12-06')}
          todayDate="2026-12-06"
          ownerBankAccount={{
            bankName: 'BCA',
            bankAccountNumber: '1484817777',
            bankAccountHolder: 'Indra Achdiat',
          }}
        />
      </QueryClientProvider>,
    );

    // Indikator & status slot awal
    expect(screen.getByText('3 Slot Kosong')).toBeInTheDocument();
    expect(screen.getByText('1 Terisi / Tutup')).toBeInTheDocument();
    expect(screen.getByText('Ringkasan Kasir')).toBeInTheDocument();

    const submitBtn = screen.getByRole('button', {
      name: /Simpan & Konfirmasi Booking di Tempat/i,
    });
    expect(submitBtn).toBeDisabled();

    // Cari pelanggan terdaftar
    const phoneInput = document.querySelector('#walkinPhone') as HTMLInputElement;
    fireEvent.change(phoneInput, { target: { value: '081234567890' } });
    fireEvent.click(screen.getByRole('button', { name: /^Cari$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Akun terdaftar ditemukan/i)).toBeInTheDocument();
    });
    expect((document.querySelector('#walkinName') as HTMLInputElement).value).toBe(
      'Garuda Muda FC',
    );

    // Pilih 3 jam berurutan (19:00–22:00)
    fireEvent.click(screen.getByRole('button', { name: /19:00–20:00/i }));
    fireEvent.click(screen.getByRole('button', { name: /20:00–21:00/i }));
    fireEvent.click(screen.getByRole('button', { name: /21:00–22:00/i }));
    expect(screen.getByText('Rincian Tarif')).toBeInTheDocument();
    expect(screen.getByText(/19:00–22:00 \(3j\)/)).toBeInTheDocument();

    // Pilih metode Transfer Bank Manual -> tampil info rekening Owner
    fireEvent.click(screen.getByRole('button', { name: /Transfer Bank Manual/i }));
    expect(screen.getByText('Rekening Tujuan Transfer Owner')).toBeInTheDocument();
    expect(screen.getByText('1484817777')).toBeInTheDocument();
    expect(screen.getByText('Indra Achdiat')).toBeInTheDocument();
    expect(submitBtn).not.toBeDisabled();

    // Pilih skema Bayar DP -> DP per jam malam 3 jam = 3 x Rp150.000 = Rp450.000, lalu klik preset 50%
    fireEvent.click(screen.getByRole('button', { name: /Bayar DP/i }));
    const cashInput = document.querySelector('#walkinCashAmount') as HTMLInputElement;
    expect(cashInput).toBeInTheDocument();
    expect(cashInput.value).toBe('450000');

    fireEvent.click(screen.getByRole('button', { name: /50%/i }));
    expect(cashInput.value).toBe('788000');
    expect(screen.getByText('Sisa Pelunasan Nanti')).toBeInTheDocument();

    // Uji tombol cepat Besok
    fireEvent.click(screen.getByRole('button', { name: /^Besok$/i }));
    await waitFor(() => {
      expect(submitBtn).toBeDisabled(); // jam di-reset ketika tanggal berubah
    });
  });
});
