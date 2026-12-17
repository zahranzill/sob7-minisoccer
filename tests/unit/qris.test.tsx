import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  buildDynamicQrisPayload,
  buildQrisDownloadFilename,
  buildQrisSvgModel,
  parseEmvTlv,
  SOB7_QRIS_MERCHANT,
  SOB7_STATIC_QRIS_PAYLOAD,
  verifyQrisCrc,
} from '@/lib/qris';
import {
  calculateBookingPrice,
  calculateMinimumDp,
  type PricingRuleInput,
} from '@/modules/booking/pricing';
import { PaymentCheckoutPanel } from '@/components/booking/payment-checkout-panel';
import { WalkinBookingForm } from '@/components/admin/walkin-booking-form';
import { AdminBookingDetailPanel } from '@/components/admin/admin-booking-detail-panel';
import type { DayScheduleResponse } from '@/modules/booking/schedule';
import type { AdminBookingDetail, AdminBookingItem } from '@/modules/admin/booking-service';
import type { BookingPaymentOverview } from '@/modules/payment/service';

vi.mock('canvas-confetti', () => ({
  default: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('EMVCo QRIS Statis SOB 7 -> Nominal Otomatis', () => {
  it('memvalidasi payload QRIS Statis BNI resmi (NMID ID1026663423626)', () => {
    expect(verifyQrisCrc(SOB7_STATIC_QRIS_PAYLOAD)).toBe(true);
    const entries = parseEmvTlv(SOB7_STATIC_QRIS_PAYLOAD);
    const map = new Map(entries.map((e) => [e.tag, e.value]));
    expect(map.get('01')).toBe('11');
    expect(map.get('54')).toBeUndefined();
    expect(map.get('59')).toBe(SOB7_QRIS_MERCHANT.name);
    expect(map.get('51')).toContain(SOB7_QRIS_MERCHANT.nmid);
    expect(map.get('26')).toContain('ID.CO.BNI.WWW');
  });

  it('mengisi nominal otomatis (tag 01=12, tag 54=nominal, CRC16 valid) sesuai harga Weekday vs Weekend/Libur dan durasi 1-3 jam', () => {
    const pricingRules: PricingRuleInput[] = [
      {
        id: 'r1',
        dayType: 'WEEKDAY',
        startTime: '07:00:00',
        endTime: '17:00:00',
        pricePerHour: 350_000,
        isPeak: false,
        label: 'Siang',
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        id: 'r2',
        dayType: 'WEEKDAY',
        startTime: '17:00:00',
        endTime: '23:00:00',
        pricePerHour: 525_000,
        isPeak: true,
        label: 'Malam',
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        id: 'r3',
        dayType: 'WEEKEND',
        startTime: '07:00:00',
        endTime: '17:00:00',
        pricePerHour: 450_000,
        isPeak: false,
        label: 'Weekend Siang',
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        id: 'r4',
        dayType: 'WEEKEND',
        startTime: '17:00:00',
        endTime: '23:00:00',
        pricePerHour: 600_000,
        isPeak: true,
        label: 'Weekend Malam',
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
      {
        id: 'r5',
        dayType: 'HOLIDAY',
        startTime: '17:00:00',
        endTime: '23:00:00',
        pricePerHour: 650_000,
        isPeak: true,
        label: 'Libur Malam',
        validFrom: '2026-01-01',
        validTo: null,
        isActive: true,
      },
    ];
    const dpConfig = {
      mode: 'FIXED' as const,
      minPercent: 30,
      minAmount: 100_000,
      nightMinAmount: 150_000,
    };

    // Weekday 2 jam malam (19:00-21:00)
    const weekdayQuote = calculateBookingPrice({
      startAt: new Date('2026-12-08T12:00:00Z'), // Selasa 19:00 WIB
      endAt: new Date('2026-12-08T14:00:00Z'), // Selasa 21:00 WIB
      rules: pricingRules,
      holidays: [],
    });
    const weekdayDp = calculateMinimumDp(weekdayQuote.totalAmount, dpConfig, {
      selectedHours: [19, 20],
    });
    expect(weekdayQuote.totalAmount).toBe(1_050_000);
    expect(weekdayDp).toBe(300_000);

    // Weekend 3 jam lintas siang->malam (16:00-19:00)
    const weekendQuote = calculateBookingPrice({
      startAt: new Date('2026-12-12T09:00:00Z'), // Sabtu 16:00 WIB
      endAt: new Date('2026-12-12T12:00:00Z'), // Sabtu 19:00 WIB
      rules: pricingRules,
      holidays: [],
    });
    const weekendDp = calculateMinimumDp(weekendQuote.totalAmount, dpConfig, {
      selectedHours: [16, 17, 18],
    });
    expect(weekendQuote.totalAmount).toBe(450_000 + 600_000 + 600_000);
    expect(weekendDp).toBe(100_000 + 150_000 + 150_000);

    // Hari Libur Nasional (Holiday) 2 jam malam
    const holidayQuote = calculateBookingPrice({
      startAt: new Date('2026-12-25T11:00:00Z'), // Jumat 18:00 WIB
      endAt: new Date('2026-12-25T13:00:00Z'), // Jumat 20:00 WIB
      rules: pricingRules,
      holidays: [{ holidayDate: '2026-12-25', name: 'Hari Raya Natal', isActive: true }],
    });
    expect(holidayQuote.totalAmount).toBe(1_300_000);

    for (const amount of [
      weekdayDp,
      weekdayQuote.totalAmount,
      weekendDp,
      weekendQuote.totalAmount,
      holidayQuote.totalAmount,
    ]) {
      const dynamicPayload = buildDynamicQrisPayload(amount);
      expect(verifyQrisCrc(dynamicPayload)).toBe(true);
      const tags = new Map(parseEmvTlv(dynamicPayload).map((e) => [e.tag, e.value]));
      expect(tags.get('01')).toBe('12');
      expect(tags.get('54')).toBe(String(amount));
      expect(tags.get('59')).toBe('SOB 7 MINI SOCCER*');

      const svgModel = buildQrisSvgModel(dynamicPayload);
      expect(svgModel.size).toBeGreaterThanOrEqual(21);
      expect(svgModel.pathData.length).toBeGreaterThan(100);
    }

    expect(buildQrisDownloadFilename({ bookingCode: 'SOB7-AB12', amount: weekendDp })).toBe(
      'qris-sob7-SOB7-AB12-400000.png',
    );
  });
});

describe('Customer PaymentCheckoutPanel — Opsi Transfer Manual & QRIS', () => {
  it('menyediakan opsi Transfer Bank Manual dan QRIS Nominal Otomatis serta tetap mengunggah bukti pembayaran QRIS', async () => {
    const initialOverview: BookingPaymentOverview = {
      whatsappNumber: '6285284661686',
      bankTransferAccount: {
        bankName: 'BCA',
        accountNumber: '1484817777',
        accountHolder: 'Indra Achdiat',
      },
      booking: {
        id: 'b-qrs-1',
        code: 'QRS01',
        status: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
        totalAmount: 1_050_000,
        paidAmount: 0,
        remainingAmount: 1_050_000,
        minDpAmount: 300_000,
        plannedPayAmount: 300_000,
        startAt: '2026-12-08T12:00:00Z',
        endAt: '2026-12-08T14:00:00Z',
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
        needsAdminReview: false,
        reviewNote: null,
        policyVersion: 'v1',
        customerName: 'Garuda FC',
        customerPhone: '6281111111111',
      },
      activePendingPayment: {
        id: 'pay-qris-1',
        bookingId: 'b-qrs-1',
        type: 'DP',
        method: 'online',
        provider: 'manual_transfer',
        providerRef: 'SOB7-QRS01-DP-XYZ',
        amount: 300_000,
        status: 'PENDING',
        paymentUrl: null,
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
        paidAt: null,
        createdAt: new Date().toISOString(),
      },
      payments: [],
    };

    const fetchMock = vi.fn().mockImplementation(async (input: string | URL) => {
      const url = String(input);
      if (url.includes('/api/bookings/')) {
        return {
          ok: true,
          json: async () => ({ overview: initialOverview }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          ok: true,
          paymentId: 'pay-qris-1',
          bookingCode: 'QRS01',
          proofViewUrl: '/api/payments/pay-qris-1/proof',
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:qris-proof-preview');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PaymentCheckoutPanel chargeError={null} initialOverview={initialOverview} />
      </QueryClientProvider>,
    );

    const transferRadio = screen.getByRole('radio', { name: /Transfer Bank Manual/i });
    const qrisRadio = screen.getByRole('radio', { name: /QRIS \(Nominal Otomatis\)/i });
    expect(transferRadio).toHaveAttribute('aria-checked', 'true');
    expect(qrisRadio).toHaveAttribute('aria-checked', 'false');

    // Pindah ke metode QRIS
    fireEvent.click(qrisRadio);
    expect(qrisRadio).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(/QRIS SOB 7 MINI SOCCER\*/i)).toBeInTheDocument();
    expect(screen.getByText(/NMID: ID1026663423626/i)).toBeInTheDocument();
    expect(screen.getByTestId('qris-amount-display')).toHaveTextContent(/Rp\s*300\.000/);
    expect(
      screen.getByRole('img', { name: /Kode QRIS SOB 7 MINI SOCCER\* nominal/i }),
    ).toBeInTheDocument();

    // Upload bukti pembayaran QRIS tetap tersedia dan mengirim paymentChannel=qris
    const fileInput = screen.getByLabelText('File Bukti Pembayaran QRIS *');
    const qrisProof = new File(['png-bytes'], 'bukti-qris.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [qrisProof] } });

    const submitBtn = screen.getByRole('button', { name: /Kirim Bukti QRIS/i });
    expect(submitBtn).toBeEnabled();
    const formEl = document.querySelector('#form-upload-bukti') as HTMLFormElement;
    fireEvent.submit(formEl);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/payments/transfer-proof',
        expect.objectContaining({ method: 'POST' }),
      );
    });
    const postCall = fetchMock.mock.calls.find(([url]) =>
      String(url).includes('/api/payments/transfer-proof'),
    );
    const body = postCall?.[1]?.body as FormData;
    expect(body.get('paymentChannel')).toBe('qris');
    expect(body.get('bookingCode')).toBe('QRS01');
  });
});

describe('Admin Booking QRIS (Nominal Otomatis & Unduh PNG)', () => {
  it('WalkinBookingForm memperbarui nominal QRIS sesuai durasi multi-jam & skema DP serta menyediakan tombol Unduh QRIS', async () => {
    const schedule: DayScheduleResponse = {
      date: '2026-12-12',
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
          hour: 16,
          startIso: '2026-12-12T09:00:00Z',
          endIso: '2026-12-12T10:00:00Z',
          label: '16:00–17:00',
          status: 'AVAILABLE',
          pricePerHour: 450_000,
          isPeak: false,
        },
        {
          hour: 17,
          startIso: '2026-12-12T10:00:00Z',
          endIso: '2026-12-12T11:00:00Z',
          label: '17:00–18:00',
          status: 'AVAILABLE',
          pricePerHour: 600_000,
          isPeak: true,
        },
      ],
    };

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <WalkinBookingForm
          initialDate="2026-12-12"
          initialHour={null}
          initialSchedule={schedule}
          todayDate="2026-12-12"
        />
      </QueryClientProvider>,
    );

    // Pilih 2 jam (16:00-18:00) = Rp450.000 + Rp600.000 = Rp1.050.000
    fireEvent.click(screen.getByRole('button', { name: /16:00–17:00/i }));
    fireEvent.click(screen.getByRole('button', { name: /17:00–18:00/i }));

    // Pilih metode QRIS
    fireEvent.click(screen.getByRole('button', { name: /QRIS \(Nominal Otomatis\)/i }));
    expect(screen.getByTestId('qris-amount-display')).toHaveTextContent(/Rp\s*1\.050\.000/);

    // Ganti ke Bayar DP -> 1 jam siang (100rb) + 1 jam malam (150rb) = Rp250.000
    fireEvent.click(screen.getByRole('button', { name: /Bayar DP/i }));
    expect(screen.getByTestId('qris-amount-display')).toHaveTextContent(/Rp\s*250\.000/);

    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole('button', { name: /Unduh QRIS \(PNG\)/i }));

    await waitFor(() => {
      expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('AdminBookingDetailPanel menampilkan QRIS tagihan pelanggan siap unduh dan opsi QRIS di modal pelunasan', () => {
    const sampleBooking: AdminBookingItem = {
      id: 'b-det-1',
      code: 'DET99',
      userId: 'c-1',
      customerName: 'SSB Nusantara',
      customerPhone: '628123456789',
      source: 'online',
      status: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
      startAt: '2026-12-12T10:00:00Z',
      endAt: '2026-12-12T12:00:00Z',
      totalAmount: 1_200_000,
      paidAmount: 300_000,
      plannedPayAmount: 300_000,
      remainingAmount: 900_000,
      expiresAt: null,
      createdAt: '2026-12-11T10:00:00Z',
      needsAdminReview: false,
      reviewNote: null,
      refereeName: null,
      policyVersion: 'v1',
    };

    const detail: AdminBookingDetail = {
      booking: sampleBooking,
      payments: [
        {
          id: 'p-1',
          type: 'DP',
          method: 'online',
          provider: 'manual_qris',
          providerRef: 'SOB7-DET99-DP-111',
          amount: 300_000,
          status: 'PAID',
          paidAt: '2026-12-11T10:05:00Z',
          createdAt: '2026-12-11T10:00:00Z',
          proofSubmittedAt: null,
          proofSenderName: null,
          proofNotes: null,
          proofFileName: null,
          proofMimeType: null,
          proofRejectedReason: null,
          proofViewUrl: null,
          receivedBy: 'admin-1',
          receivedByName: 'Admin Kasir',
          cashierNotes: null,
        },
      ],
      statusHistory: [],
      auditLogs: [],
      whatsappNumber: '6285284661686',
    };

    const overview: BookingPaymentOverview = {
      whatsappNumber: '6285284661686',
      bankTransferAccount: {
        bankName: 'BCA',
        accountNumber: '1484817777',
        accountHolder: 'Indra Achdiat',
      },
      booking: {
        id: sampleBooking.id,
        code: sampleBooking.code,
        status: sampleBooking.status,
        paymentStatus: sampleBooking.paymentStatus,
        startAt: sampleBooking.startAt,
        endAt: sampleBooking.endAt,
        totalAmount: sampleBooking.totalAmount,
        paidAmount: sampleBooking.paidAmount,
        plannedPayAmount: sampleBooking.plannedPayAmount,
        minDpAmount: 300_000,
        remainingAmount: sampleBooking.remainingAmount,
        expiresAt: null,
        needsAdminReview: false,
        reviewNote: null,
        policyVersion: 'v1',
        customerName: sampleBooking.customerName,
        customerPhone: sampleBooking.customerPhone,
      },
      activePendingPayment: null,
      payments: [],
    };

    render(<AdminBookingDetailPanel detail={detail} overviewForReceipt={overview} />);

    expect(screen.getByText(/QRIS \(Konfirmasi Admin\)/i)).toBeInTheDocument();
    expect(screen.getByText('QRIS Sisa Tagihan Pelunasan')).toBeInTheDocument();
    expect(screen.getByTestId('qris-amount-display')).toHaveTextContent(/Rp\s*900\.000/);
    expect(screen.getByRole('button', { name: /Unduh QRIS \(PNG\)/i })).toBeInTheDocument();

    // Buka dialog Catat Pembayaran -> pastikan tab QRIS tersedia
    fireEvent.click(screen.getByRole('button', { name: /Catat Pembayaran/i }));
    fireEvent.click(screen.getByRole('button', { name: /^QRIS$/i }));
    expect(screen.getByText('QRIS Pelunasan Tagihan')).toBeInTheDocument();
  });
});
