import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BookingFlowStepper } from '@/components/booking/booking-flow-stepper';
import { BookingCheckoutForm } from '@/components/booking/booking-checkout-form';
import { BookingReceiptCard } from '@/components/booking/booking-receipt-card';
import { CustomerBookingsTabs } from '@/components/booking/customer-bookings-tabs';
import { PaymentCheckoutPanel } from '@/components/booking/payment-checkout-panel';
import { exportEticketPng, renderEticketCanvas } from '@/lib/eticket-export';
import { resolveCheckoutFlowState } from '@/lib/payment-proof-status';
import type { CustomerBookingItem } from '@/modules/booking/service';

const mockRouterRefresh = vi.fn();
const mockRouterPush = vi.fn();
const mockRouterReplace = vi.fn();

vi.mock('canvas-confetti', () => ({
  default: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: (...args: unknown[]) => mockRouterRefresh(...args),
    push: (...args: unknown[]) => mockRouterPush(...args),
    replace: (...args: unknown[]) => mockRouterReplace(...args),
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  mockRouterRefresh.mockReset();
  mockRouterPush.mockReset();
  mockRouterReplace.mockReset();
});

describe('BookingFlowStepper', () => {
  it('menampilkan 4 tahap pemesanan dengan langkah aktif yang ditandai', () => {
    render(<BookingFlowStepper currentStep={2} />);

    expect(screen.getByText('1. Pilih Jadwal')).toBeInTheDocument();
    expect(screen.getByText('2. Konfirmasi & DP')).toBeInTheDocument();
    expect(screen.getByText('3. Pembayaran')).toBeInTheDocument();
    expect(screen.getByText('4. Tiket Booking')).toBeInTheDocument();

    const activeStep = screen.getByText('2. Konfirmasi & DP').closest('li');
    expect(activeStep).toHaveAttribute('aria-current', 'step');
  });
});

describe('BookingCheckoutForm', () => {
  it('menampilkan rincian jadwal ramah pelanggan, opsi DP/Lunas, dan pengingat 30 menit', () => {
    render(
      <BookingCheckoutForm
        date="2026-12-01"
        startHour={19}
        hours={2}
        totalAmount={1_200_000}
        minDpAmount={400_000}
        holdMinutes={15}
        policyVersion="v1"
        breakdown={[
          {
            startAt: new Date('2026-12-01T12:00:00Z'),
            endAt: new Date('2026-12-01T13:00:00Z'),
            localDate: '2026-12-01',
            dayOfWeek: 2,
            hourStart: '19:00',
            hourEnd: '20:00',
            dayType: 'WEEKDAY',
            isPeak: true,
            label: 'Jam Ramai Malam',
            pricePerHour: 600_000,
          },
          {
            startAt: new Date('2026-12-01T13:00:00Z'),
            endAt: new Date('2026-12-01T14:00:00Z'),
            localDate: '2026-12-01',
            dayOfWeek: 2,
            hourStart: '20:00',
            hourEnd: '21:00',
            dayType: 'WEEKDAY',
            isPeak: true,
            label: 'Jam Ramai Malam',
            pricePerHour: 600_000,
          },
        ]}
      />,
    );

    expect(screen.getAllByText('Tarif Malam').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/Free Wasit & Free Minuman per Karton/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Jam operasional 07:00/i)).not.toBeInTheDocument();
    expect(screen.getByText(/30 menit sebelum jam main dimulai/i)).toBeInTheDocument();

    expect(screen.queryByLabelText(/Nominal DP yang Dibayarkan/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Rentang DP yang diizinkan/i)).not.toBeInTheDocument();
    expect(screen.getByText('DP Dibayar Sekarang')).toBeInTheDocument();
    expect(screen.getAllByText('Rp400.000').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Rp800.000')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /Bayar Lunas Langsung/i }));
    expect(screen.getByText('Bayar Lunas Sekarang')).toBeInTheDocument();
    expect(screen.getByText('Rp0 (Sudah Lunas)')).toBeInTheDocument();

    const checkbox = document.querySelector('input[name="acceptNoRefundPolicy"]');
    expect(checkbox).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Buat Booking/i })).toBeInTheDocument();
  });
});

describe('CustomerBookingsTabs', () => {
  it('menampilkan tab Sudah Dibooking secara default dan hanya memuat booking belum bayar DP di tab Menunggu Pembayaran DP', () => {
    const bookings: CustomerBookingItem[] = [
      {
        id: '1',
        code: 'PAY999',
        status: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
        source: 'online',
        startAt: '2026-12-02T12:00:00Z',
        endAt: '2026-12-02T13:00:00Z',
        totalAmount: 500_000,
        paidAmount: 0,
        plannedPayAmount: 500_000,
        expiresAt: '2026-12-01T09:15:00Z',
        policyVersion: 'v1',
        createdAt: '2026-12-01T09:00:00Z',
      },
      {
        id: '2',
        code: 'CFM888',
        status: 'CONFIRMED',
        paymentStatus: 'PAID',
        source: 'online',
        startAt: '2026-12-05T12:00:00Z',
        endAt: '2026-12-05T14:00:00Z',
        totalAmount: 1_000_000,
        paidAmount: 1_000_000,
        plannedPayAmount: 1_000_000,
        expiresAt: null,
        policyVersion: 'v1',
        createdAt: '2026-12-01T08:00:00Z',
      },
      {
        id: '3',
        code: 'DP777',
        status: 'CONFIRMED',
        paymentStatus: 'PARTIAL',
        source: 'online',
        startAt: '2026-12-06T12:00:00Z',
        endAt: '2026-12-06T13:00:00Z',
        totalAmount: 600_000,
        paidAmount: 200_000,
        plannedPayAmount: 200_000,
        expiresAt: null,
        policyVersion: 'v1',
        createdAt: '2026-12-01T08:30:00Z',
      },
    ];

    render(<CustomerBookingsTabs bookings={bookings} whatsappNumber="6281100000002" />);

    // Default langsung menampilkan yang sudah dibooking (baik Lunas maupun DP)
    expect(screen.getAllByText('Sudah Dibooking').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('CFM888')).toBeInTheDocument();
    expect(screen.getByText('DP777')).toBeInTheDocument();
    expect(screen.getAllByText('Terkonfirmasi').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Lunas')).toBeInTheDocument();
    expect(screen.getByText(/Sisa Pelunasan:/i)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Lihat Tiket/i })).toHaveLength(2);
    expect(screen.queryByText('PAY999')).not.toBeInTheDocument();

    // Pindah ke tab Menunggu Pembayaran DP: hanya PAY999 (belum membayar DP) yang muncul
    fireEvent.click(screen.getByRole('tab', { name: /Menunggu Pembayaran DP/i }));
    expect(screen.getByText('PAY999')).toBeInTheDocument();
    expect(screen.queryByText('CFM888')).not.toBeInTheDocument();
    expect(screen.queryByText('DP777')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Lihat Tiket/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Bayar \/ Upload Bukti/i })).toHaveAttribute(
      'href',
      '/booking/PAY999/bayar',
    );
  });

  it('menampilkan banner & tombol Upload Ulang Bukti yang jelas saat bukti transfer ditolak Admin', () => {
    const bookings: CustomerBookingItem[] = [
      {
        id: 'rej-pelunasan',
        code: 'REJPLN1',
        status: 'CONFIRMED',
        paymentStatus: 'PARTIAL',
        source: 'online',
        startAt: '2026-12-06T12:00:00Z',
        endAt: '2026-12-06T13:00:00Z',
        totalAmount: 600_000,
        paidAmount: 200_000,
        plannedPayAmount: 200_000,
        expiresAt: null,
        policyVersion: 'v1',
        createdAt: '2026-12-01T08:30:00Z',
        rejectedProofReason: 'Foto atau screenshot bukti buram / terpotong',
        rejectedPaymentType: 'PELUNASAN',
      },
    ];

    render(<CustomerBookingsTabs bookings={bookings} whatsappNumber="6285284661686" />);

    expect(
      screen.getByText(/Ada 1 Bukti Transfer yang Ditolak Admin & Perlu Diunggah Ulang/i),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/Foto atau screenshot bukti buram \/ terpotong/i).length,
    ).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('link', { name: /Upload Ulang Bukti Sekarang/i })).toHaveAttribute(
      'href',
      '/booking/REJPLN1/bayar?type=PELUNASAN',
    );
    expect(screen.getByRole('link', { name: /^Upload Ulang Bukti$/i })).toHaveAttribute(
      'href',
      '/booking/REJPLN1/bayar?type=PELUNASAN',
    );
  });

  it('merender tab dan kartu booking dengan kelas responsif mobile yang rapi tanpa pemotongan label', () => {
    const bookings: CustomerBookingItem[] = [
      {
        id: 'mob-1',
        code: 'MOB888',
        status: 'CONFIRMED',
        paymentStatus: 'PARTIAL',
        source: 'online',
        startAt: '2026-12-06T12:00:00Z',
        endAt: '2026-12-06T13:00:00Z',
        totalAmount: 525_000,
        paidAmount: 157_500,
        plannedPayAmount: 157_500,
        expiresAt: null,
        policyVersion: 'v1',
        createdAt: '2026-12-01T08:30:00Z',
      },
    ];

    render(<CustomerBookingsTabs bookings={bookings} whatsappNumber="6285284661686" />);

    const tabList = screen.getByRole('tablist');
    expect(tabList.className).toContain('grid-cols-2');
    expect(tabList.className).toContain('group-data-horizontal/tabs:h-auto');
    expect(tabList.className).not.toContain('group-data-horizontal/tabs:h-8');

    const pendingTab = screen.getByRole('tab', { name: /Menunggu Pembayaran DP/i });
    expect(pendingTab.className).toContain('whitespace-normal');

    const waBtnLabel = screen.getByText('Hubungi Admin via WhatsApp');
    expect(waBtnLabel.className).not.toContain('truncate');
  });
});

describe('PaymentCheckoutPanel', () => {
  it('menampilkan rekening bank Owner dan form upload bukti transfer tanpa Virtual Account atau Midtrans', () => {
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <PaymentCheckoutPanel
          chargeError={null}
          initialOverview={{
            whatsappNumber: '6285284661686',
            bankTransferAccount: {
              bankName: 'BCA',
              accountNumber: '1484817777',
              accountHolder: 'Indra Achdiat',
            },
            booking: {
              id: 'b-trf-1',
              code: 'TRF01',
              status: 'PENDING_PAYMENT',
              paymentStatus: 'UNPAID',
              totalAmount: 500_000,
              paidAmount: 0,
              remainingAmount: 500_000,
              minDpAmount: 150_000,
              plannedPayAmount: 150_000,
              startAt: '2026-12-10T12:00:00Z',
              endAt: '2026-12-10T13:00:00Z',
              expiresAt: new Date(Date.now() + 300_000).toISOString(),
              needsAdminReview: false,
              reviewNote: null,
              policyVersion: 'v1',
              customerName: 'Tim Uji Coba',
              customerPhone: '6281111111111',
            },
            activePendingPayment: {
              id: 'pay-1',
              bookingId: 'b-trf-1',
              type: 'DP',
              method: 'online',
              provider: 'manual_transfer',
              providerRef: 'TRF-TRF01-1234',
              amount: 150_000,
              status: 'PENDING',
              paymentUrl: null,
              expiresAt: new Date(Date.now() + 300_000).toISOString(),
              paidAt: null,
              createdAt: new Date().toISOString(),
            },
            payments: [],
          }}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText(/Transfer Bank Manual — DP \/ Pembayaran Awal/i)).toBeInTheDocument();
    expect(screen.getByText('Rekening Tujuan (Rekening Owner)')).toBeInTheDocument();
    expect(screen.getByText('Nomor Rekening Transfer')).toBeInTheDocument();
    expect(screen.getByText('Atas Nama (Pemilik Rekening)')).toBeInTheDocument();
    expect(screen.getByText('1484817777')).toBeInTheDocument();
    expect(screen.getByText('Indra Achdiat')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Salin Nominal/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Salin Rekening/i })).toBeInTheDocument();
    expect(screen.getByText('Upload Bukti Transfer *')).toBeInTheDocument();
    expect(screen.getByText(/hanya JPG atau PNG, maks 5 MB/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Ketuk untuk memilih foto atau screenshot bukti transfer/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Pilih foto atau screenshot bukti transfer di atas terlebih dahulu/i),
    ).toBeInTheDocument();
    const fileInput = screen.getByLabelText('File Bukti Transfer *');
    expect(fileInput).toHaveAttribute('accept', 'image/png,image/jpeg,.jpg,.jpeg,.png');
    expect(screen.getByRole('button', { name: /Kirim Bukti Transfer/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Detail Booking/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Virtual Account/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Midtrans/i)).not.toBeInTheDocument();

    const pdfFile = new File(['%PDF-1.4'], 'bukti.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });
    expect(screen.getByText(/Format file "bukti.pdf" tidak didukung/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kirim Bukti Transfer/i })).toBeDisabled();

    const jpgFile = new File(['jpg-bytes'], 'struk-transfer.jpg', { type: 'image/jpeg' });
    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview-1');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    fireEvent.change(fileInput, { target: { files: [jpgFile] } });
    expect(screen.getByText('struk-transfer.jpg')).toBeInTheDocument();
    expect(screen.getByText(/Siap dikirim ke Admin/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kirim Bukti Transfer/i })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /Hapus/i }));
    expect(screen.queryByText('struk-transfer.jpg')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kirim Bukti Transfer/i })).toBeDisabled();
    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
  });

  it('menggunakan rekening default BCA 1484817777 a.n. Indra Achdiat jika bankTransferAccount kosong', () => {
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <PaymentCheckoutPanel
          chargeError={null}
          initialOverview={{
            whatsappNumber: '6285284661686',
            booking: {
              id: 'b-trf-def',
              code: 'DEF01',
              status: 'PENDING_PAYMENT',
              paymentStatus: 'UNPAID',
              totalAmount: 500_000,
              paidAmount: 0,
              remainingAmount: 500_000,
              minDpAmount: 150_000,
              plannedPayAmount: 150_000,
              startAt: '2026-12-10T12:00:00Z',
              endAt: '2026-12-10T13:00:00Z',
              expiresAt: new Date(Date.now() + 300_000).toISOString(),
              needsAdminReview: false,
              reviewNote: null,
              policyVersion: 'v1',
              customerName: 'Tim Default Rek',
              customerPhone: '6281111111111',
            },
            activePendingPayment: null,
            payments: [],
          }}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('BCA')).toBeInTheDocument();
    expect(screen.getByText('1484817777')).toBeInTheDocument();
    expect(screen.getByText('Indra Achdiat')).toBeInTheDocument();
  });

  it('menampilkan status menunggu konfirmasi admin setelah pelanggan mengunggah bukti transfer', () => {
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <PaymentCheckoutPanel
          chargeError={null}
          initialOverview={{
            whatsappNumber: '6285284661686',
            bankTransferAccount: {
              bankName: 'BCA',
              accountNumber: '1484817777',
              accountHolder: 'Indra Achdiat',
            },
            booking: {
              id: 'b-wait-1',
              code: 'WAIT01',
              status: 'PENDING_PAYMENT',
              paymentStatus: 'UNPAID',
              totalAmount: 500_000,
              paidAmount: 0,
              remainingAmount: 500_000,
              minDpAmount: 150_000,
              plannedPayAmount: 150_000,
              startAt: '2026-12-10T12:00:00Z',
              endAt: '2026-12-10T13:00:00Z',
              expiresAt: null,
              needsAdminReview: true,
              reviewNote: 'Bukti transfer DP/awal telah diunggah pelanggan.',
              policyVersion: 'v1',
              customerName: 'Tim Uji Coba',
              customerPhone: '6281111111111',
            },
            activePendingPayment: {
              id: 'pay-wait-1',
              bookingId: 'b-wait-1',
              type: 'DP',
              method: 'online',
              provider: 'manual_transfer',
              providerRef: 'TRF-WAIT01-1234',
              amount: 150_000,
              status: 'PENDING',
              paymentUrl: null,
              expiresAt: null,
              paidAt: null,
              createdAt: new Date().toISOString(),
              proofSubmittedAt: new Date().toISOString(),
              proofSenderName: 'Budi BCA',
              proofFileName: 'struk-dp.jpg',
              proofViewUrl: '/api/payments/pay-wait-1/proof',
            },
            payments: [],
          }}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Bukti Transfer Sedang Diverifikasi Admin')).toBeInTheDocument();
    expect(
      screen.getByText('Bukti Transfer Berhasil Diunggah — Menunggu Konfirmasi Admin'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Lihat Bukti/i })).toHaveAttribute(
      'href',
      '/api/payments/pay-wait-1/proof',
    );
    expect(
      screen.getByRole('button', { name: /Ganti \/ Upload Ulang Bukti/i }),
    ).toBeInTheDocument();
  });

  it('menampilkan alasan penolakan bukti dan info jadwal dibuka kembali saat waktu habis', () => {
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <PaymentCheckoutPanel
          chargeError={null}
          initialOverview={{
            whatsappNumber: '6285284661686',
            booking: {
              id: 'b-fail-1',
              code: 'FAIL99',
              status: 'CANCELLED',
              paymentStatus: 'UNPAID',
              totalAmount: 500_000,
              paidAmount: 0,
              remainingAmount: 500_000,
              minDpAmount: 150_000,
              plannedPayAmount: 150_000,
              startAt: '2026-12-10T12:00:00Z',
              endAt: '2026-12-10T13:00:00Z',
              expiresAt: new Date().toISOString(),
              needsAdminReview: false,
              reviewNote: null,
              policyVersion: 'v1',
              customerName: 'Tim Uji Coba',
              customerPhone: '6281111111111',
            },
            activePendingPayment: null,
            payments: [
              {
                id: 'pay-fail-1',
                bookingId: 'b-fail-1',
                type: 'DP',
                method: 'online',
                provider: 'manual_transfer',
                providerRef: 'TRF-FAIL99-1234',
                amount: 150_000,
                status: 'FAILED',
                paymentUrl: null,
                expiresAt: null,
                paidAt: null,
                createdAt: new Date().toISOString(),
                proofRejectedReason: 'Nominal transfer tidak sesuai',
              },
            ],
          }}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Bukti Transfer Sebelumnya Ditolak Admin')).toBeInTheDocument();
    expect(screen.getByText(/Nominal transfer tidak sesuai/i)).toBeInTheDocument();
    expect(screen.getByText('Waktu Pembayaran Habis — Jadwal Dibuka Kembali')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Pilih & Booking Jadwal Lagi/i })).toHaveAttribute(
      'href',
      '/jadwal',
    );
  });

  it('menampilkan form Upload Ulang Bukti secara langsung saat bukti DP ditolak Admin pada booking aktif meski activePendingPayment null', () => {
    const queryClient = new QueryClient();
    const futureExpiry = new Date(Date.now() + 240_000).toISOString();

    render(
      <QueryClientProvider client={queryClient}>
        <PaymentCheckoutPanel
          chargeError={null}
          initialOverview={{
            whatsappNumber: '6285284661686',
            booking: {
              id: 'b-rej-live',
              code: 'REJ123',
              status: 'PENDING_PAYMENT',
              paymentStatus: 'UNPAID',
              totalAmount: 500_000,
              paidAmount: 0,
              remainingAmount: 500_000,
              minDpAmount: 150_000,
              plannedPayAmount: 150_000,
              startAt: '2026-12-10T12:00:00Z',
              endAt: '2026-12-10T13:00:00Z',
              expiresAt: futureExpiry,
              needsAdminReview: false,
              reviewNote: null,
              policyVersion: 'v1',
              customerName: 'Tim Uji Reupload',
              customerPhone: '6281111111111',
            },
            activePendingPayment: null,
            payments: [
              {
                id: 'pay-rej-live',
                bookingId: 'b-rej-live',
                type: 'DP',
                method: 'online',
                provider: 'manual_transfer',
                providerRef: 'TRF-REJ123-1',
                amount: 150_000,
                status: 'FAILED',
                paymentUrl: null,
                expiresAt: null,
                paidAt: null,
                createdAt: '2026-12-10T10:00:00Z',
                proofSubmittedAt: '2026-12-10T10:01:00Z',
                proofFileName: 'bukti-buram.jpg',
                proofRejectedReason: 'Foto atau screenshot bukti buram / terpotong',
              },
            ],
          }}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Bukti Transfer Sebelumnya Ditolak Admin')).toBeInTheDocument();
    expect(screen.getByText('Perlu Upload Ulang')).toBeInTheDocument();
    expect(screen.getByText('Foto atau screenshot bukti buram / terpotong')).toBeInTheDocument();
    expect(screen.getByText('Upload Ulang Bukti Transfer *')).toBeInTheDocument();
    expect(screen.getByText('Checklist Sebelum Mengirim Ulang:')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kirim Ulang Bukti Transfer/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Unggah Ulang Bukti di Bawah/i })).toHaveAttribute(
      'href',
      '#form-upload-bukti',
    );
    expect(
      screen.queryByText(/Tidak ada tagihan aktif yang menunggu pembayaran saat ini/i),
    ).not.toBeInTheDocument();
  });

  it('menampilkan form Upload Ulang Pelunasan saat bukti pelunasan ditolak pada booking PARTIAL meskipun tanpa requestedType', () => {
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <PaymentCheckoutPanel
          chargeError={null}
          initialOverview={{
            whatsappNumber: '6285284661686',
            booking: {
              id: 'b-pel-rej',
              code: 'PEL456',
              status: 'CONFIRMED',
              paymentStatus: 'PARTIAL',
              totalAmount: 500_000,
              paidAmount: 150_000,
              remainingAmount: 350_000,
              minDpAmount: 150_000,
              plannedPayAmount: 150_000,
              startAt: '2026-12-10T12:00:00Z',
              endAt: '2026-12-10T13:00:00Z',
              expiresAt: null,
              needsAdminReview: false,
              reviewNote: null,
              policyVersion: 'v1',
              customerName: 'Tim Pelunasan',
              customerPhone: '6281111111112',
            },
            activePendingPayment: null,
            payments: [
              {
                id: 'pay-dp-ok',
                bookingId: 'b-pel-rej',
                type: 'DP',
                method: 'online',
                provider: 'manual_transfer',
                providerRef: 'TRF-PEL456-DP',
                amount: 150_000,
                status: 'PAID',
                paymentUrl: null,
                expiresAt: null,
                paidAt: '2026-12-09T10:00:00Z',
                createdAt: '2026-12-09T09:58:00Z',
              },
              {
                id: 'pay-pel-fail',
                bookingId: 'b-pel-rej',
                type: 'PELUNASAN',
                method: 'online',
                provider: 'manual_transfer',
                providerRef: 'TRF-PEL456-LUNAS',
                amount: 350_000,
                status: 'FAILED',
                paymentUrl: null,
                expiresAt: null,
                paidAt: null,
                createdAt: '2026-12-10T09:00:00Z',
                proofSubmittedAt: '2026-12-10T09:02:00Z',
                proofRejectedReason: 'Dana belum masuk ke mutasi rekening Owner',
              },
            ],
          }}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Transfer Bank Manual — Pelunasan')).toBeInTheDocument();
    expect(screen.getByText('Dana belum masuk ke mutasi rekening Owner')).toBeInTheDocument();
    expect(screen.getByText('Upload Ulang Bukti Transfer *')).toBeInTheDocument();
    expect(screen.queryByText('Pembayaran Dikonfirmasi')).not.toBeInTheDocument();
  });

  it('menyembunyikan peringatan penolakan lama setelah pelanggan mengunggah bukti pengganti yang sedang PENDING', () => {
    const queryClient = new QueryClient();
    const futureExpiry = new Date(Date.now() + 240_000).toISOString();
    const newPending = {
      id: 'pay-new-1',
      bookingId: 'b-reup-ok',
      type: 'DP' as const,
      method: 'online' as const,
      provider: 'manual_transfer',
      providerRef: 'TRF-REUP-2',
      amount: 150_000,
      status: 'PENDING' as const,
      paymentUrl: null,
      expiresAt: futureExpiry,
      paidAt: null,
      createdAt: '2026-12-10T10:05:00Z',
      proofSubmittedAt: '2026-12-10T10:05:30Z',
      proofSenderName: 'Budi BCA',
      proofFileName: 'bukti-baru-jelas.jpg',
      proofViewUrl: '/api/payments/pay-new-1/proof',
    };

    render(
      <QueryClientProvider client={queryClient}>
        <PaymentCheckoutPanel
          chargeError={null}
          initialOverview={{
            whatsappNumber: '6285284661686',
            booking: {
              id: 'b-reup-ok',
              code: 'REUP99',
              status: 'PENDING_PAYMENT',
              paymentStatus: 'UNPAID',
              totalAmount: 500_000,
              paidAmount: 0,
              remainingAmount: 500_000,
              minDpAmount: 150_000,
              plannedPayAmount: 150_000,
              startAt: '2026-12-10T12:00:00Z',
              endAt: '2026-12-10T13:00:00Z',
              expiresAt: futureExpiry,
              needsAdminReview: true,
              reviewNote: 'Bukti transfer ulang diterima dan menunggu konfirmasi Admin.',
              policyVersion: 'v1',
              customerName: 'Tim Reupload Sukses',
              customerPhone: '6281111111113',
            },
            activePendingPayment: newPending,
            payments: [
              newPending,
              {
                id: 'pay-old-fail',
                bookingId: 'b-reup-ok',
                type: 'DP',
                method: 'online',
                provider: 'manual_transfer',
                providerRef: 'TRF-REUP-1',
                amount: 150_000,
                status: 'FAILED',
                paymentUrl: null,
                expiresAt: null,
                paidAt: null,
                createdAt: '2026-12-10T10:00:00Z',
                proofSubmittedAt: '2026-12-10T10:01:00Z',
                proofRejectedReason: 'Nominal transfer tidak sesuai',
              },
            ],
          }}
        />
      </QueryClientProvider>,
    );

    expect(screen.queryByText('Bukti Transfer Sebelumnya Ditolak Admin')).not.toBeInTheDocument();
    expect(screen.getByText('Bukti Transfer Sedang Diverifikasi Admin')).toBeInTheDocument();
    expect(
      screen.getByText('Bukti Transfer Berhasil Diunggah — Menunggu Konfirmasi Admin'),
    ).toBeInTheDocument();
  });

  it('otomatis pindah dari menunggu konfirmasi ke Detail Tiket saat Admin menerima upload ulang DP (PARTIAL)', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const futureExpiry = new Date(Date.now() + 240_000).toISOString();
    const reuploadedPending = {
      id: 'pay-dp-reup',
      bookingId: 'b-dp-live-ok',
      type: 'DP' as const,
      method: 'online' as const,
      provider: 'manual_transfer',
      providerRef: 'TRF-DPLIVE-2',
      amount: 150_000,
      status: 'PENDING' as const,
      paymentUrl: null,
      expiresAt: futureExpiry,
      paidAt: null,
      createdAt: '2026-12-10T10:03:00Z',
      proofSubmittedAt: '2026-12-10T10:03:30Z',
      proofSenderName: 'Budi BCA',
      proofFileName: 'dp-ulang.jpg',
      proofViewUrl: '/api/payments/pay-dp-reup/proof',
    };
    const rejectedOldDp = {
      id: 'pay-dp-old-fail',
      bookingId: 'b-dp-live-ok',
      type: 'DP' as const,
      method: 'online' as const,
      provider: 'manual_transfer',
      providerRef: 'TRF-DPLIVE-1',
      amount: 150_000,
      status: 'FAILED' as const,
      paymentUrl: null,
      expiresAt: null,
      paidAt: null,
      createdAt: '2026-12-10T10:00:00Z',
      proofSubmittedAt: '2026-12-10T10:01:00Z',
      proofRejectedReason: 'Nominal kurang',
    };

    const waitingOverview = {
      whatsappNumber: '6285284661686',
      booking: {
        id: 'b-dp-live-ok',
        code: 'DPLIVE1',
        status: 'PENDING_PAYMENT' as const,
        paymentStatus: 'UNPAID' as const,
        totalAmount: 500_000,
        paidAmount: 0,
        remainingAmount: 500_000,
        minDpAmount: 150_000,
        plannedPayAmount: 150_000,
        startAt: '2026-12-10T12:00:00Z',
        endAt: '2026-12-10T13:00:00Z',
        expiresAt: futureExpiry,
        needsAdminReview: true,
        reviewNote: 'Bukti transfer DP/awal telah diunggah pelanggan.',
        policyVersion: 'v1',
        customerName: 'Tim DP Sukses',
        customerPhone: '6281111111114',
      },
      activePendingPayment: reuploadedPending,
      payments: [reuploadedPending, rejectedOldDp],
    };

    const confirmedPartialOverview = {
      ...waitingOverview,
      booking: {
        ...waitingOverview.booking,
        status: 'CONFIRMED' as const,
        paymentStatus: 'PARTIAL' as const,
        paidAmount: 150_000,
        remainingAmount: 350_000,
        expiresAt: null,
        needsAdminReview: false,
        reviewNote: null,
      },
      activePendingPayment: null,
      payments: [
        {
          ...reuploadedPending,
          status: 'PAID' as const,
          paidAt: '2026-12-10T10:04:00Z',
        },
        rejectedOldDp,
      ],
    };

    let currentOverview: typeof waitingOverview | typeof confirmedPartialOverview = waitingOverview;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ overview: currentOverview }),
      })),
    );

    render(
      <QueryClientProvider client={queryClient}>
        <PaymentCheckoutPanel chargeError={null} initialOverview={waitingOverview} />
      </QueryClientProvider>,
    );

    expect(
      screen.getByText('Bukti Transfer Berhasil Diunggah — Menunggu Konfirmasi Admin'),
    ).toBeInTheDocument();

    currentOverview = confirmedPartialOverview;
    fireEvent.click(screen.getByRole('button', { name: /Cek Status Sekarang/i }));

    await waitFor(() => {
      expect(screen.getByText('Pembayaran Dikonfirmasi')).toBeInTheDocument();
    });
    expect(screen.queryByText(/Transfer Bank Manual — Pelunasan/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('File Bukti Transfer *')).not.toBeInTheDocument();

    await waitFor(
      () => {
        expect(mockRouterReplace).toHaveBeenCalledWith('/booking/DPLIVE1');
      },
      { timeout: 2500 },
    );
  });

  it('otomatis mengarahkan ke Detail Tiket saat Admin mengonfirmasi upload ulang Pelunasan (PAID)', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const paidDp = {
      id: 'pay-pel-dp-ok',
      bookingId: 'b-pel-live-ok',
      type: 'DP' as const,
      method: 'online' as const,
      provider: 'manual_transfer',
      providerRef: 'TRF-PELLIVE-DP',
      amount: 150_000,
      status: 'PAID' as const,
      paymentUrl: null,
      expiresAt: null,
      paidAt: '2026-12-09T10:00:00Z',
      createdAt: '2026-12-09T09:58:00Z',
    };
    const oldRejectedPel = {
      id: 'pay-pel-old-fail',
      bookingId: 'b-pel-live-ok',
      type: 'PELUNASAN' as const,
      method: 'online' as const,
      provider: 'manual_transfer',
      providerRef: 'TRF-PELLIVE-1',
      amount: 350_000,
      status: 'FAILED' as const,
      paymentUrl: null,
      expiresAt: null,
      paidAt: null,
      createdAt: '2026-12-10T09:00:00Z',
      proofSubmittedAt: '2026-12-10T09:01:00Z',
      proofRejectedReason: 'Dana belum masuk ke mutasi rekening Owner',
    };
    const pendingPel = {
      id: 'pay-pel-reup',
      bookingId: 'b-pel-live-ok',
      type: 'PELUNASAN' as const,
      method: 'online' as const,
      provider: 'manual_transfer',
      providerRef: 'TRF-PELLIVE-2',
      amount: 350_000,
      status: 'PENDING' as const,
      paymentUrl: null,
      expiresAt: null,
      paidAt: null,
      createdAt: '2026-12-10T09:03:00Z',
      proofSubmittedAt: '2026-12-10T09:03:30Z',
      proofSenderName: 'Budi BCA',
      proofFileName: 'pelunasan-ulang.jpg',
      proofViewUrl: '/api/payments/pay-pel-reup/proof',
    };

    const waitingOverview = {
      whatsappNumber: '6285284661686',
      booking: {
        id: 'b-pel-live-ok',
        code: 'PELLIVE2',
        status: 'CONFIRMED' as const,
        paymentStatus: 'PARTIAL' as const,
        totalAmount: 500_000,
        paidAmount: 150_000,
        remainingAmount: 350_000,
        minDpAmount: 150_000,
        plannedPayAmount: 150_000,
        startAt: '2026-12-10T12:00:00Z',
        endAt: '2026-12-10T13:00:00Z',
        expiresAt: null,
        needsAdminReview: true,
        reviewNote: 'Bukti transfer pelunasan telah diunggah pelanggan.',
        policyVersion: 'v1',
        customerName: 'Tim Pelunasan Sukses',
        customerPhone: '6281111111115',
      },
      activePendingPayment: pendingPel,
      payments: [pendingPel, oldRejectedPel, paidDp],
    };

    const confirmedPaidOverview = {
      ...waitingOverview,
      booking: {
        ...waitingOverview.booking,
        paymentStatus: 'PAID' as const,
        paidAmount: 500_000,
        remainingAmount: 0,
        needsAdminReview: false,
        reviewNote: null,
      },
      activePendingPayment: null,
      payments: [
        {
          ...pendingPel,
          status: 'PAID' as const,
          paidAt: '2026-12-10T09:05:00Z',
        },
        oldRejectedPel,
        paidDp,
      ],
    };

    let currentOverview: typeof waitingOverview | typeof confirmedPaidOverview = waitingOverview;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ overview: currentOverview }),
      })),
    );

    render(
      <QueryClientProvider client={queryClient}>
        <PaymentCheckoutPanel
          chargeError={null}
          requestedType="PELUNASAN"
          initialOverview={waitingOverview}
        />
      </QueryClientProvider>,
    );

    currentOverview = confirmedPaidOverview;
    fireEvent.click(screen.getByRole('button', { name: /Cek Status Sekarang/i }));

    await waitFor(() => {
      expect(screen.getByText('Pembayaran Dikonfirmasi')).toBeInTheDocument();
    });

    await waitFor(
      () => {
        expect(mockRouterReplace).toHaveBeenCalledWith('/booking/PELLIVE2');
      },
      { timeout: 2500 },
    );
  });

  it('resolveCheckoutFlowState membedakan DP terkonfirmasi (PARTIAL) vs mode Pelunasan eksplisit', () => {
    const partialBooking = {
      status: 'CONFIRMED' as const,
      paymentStatus: 'PARTIAL' as const,
      paidAmount: 150_000,
      remainingAmount: 350_000,
    };

    const afterDpConfirm = resolveCheckoutFlowState(partialBooking, [], null, undefined);
    expect(afterDpConfirm.isPelunasanFlow).toBe(false);
    expect(afterDpConfirm.isPaymentComplete).toBe(true);

    const explicitPelunasan = resolveCheckoutFlowState(partialBooking, [], null, 'PELUNASAN');
    expect(explicitPelunasan.isPelunasanFlow).toBe(true);
    expect(explicitPelunasan.isPaymentComplete).toBe(false);
  });
});

describe('BookingReceiptCard & E-Ticket Export PNG', () => {
  const sampleOverview = {
    whatsappNumber: '6281100000002',
    booking: {
      id: 'bk-eticket-1',
      code: 'TIX777',
      status: 'CONFIRMED' as const,
      paymentStatus: 'PAID' as const,
      startAt: '2026-12-10T12:00:00Z',
      endAt: '2026-12-10T14:00:00Z',
      totalAmount: 1_200_000,
      paidAmount: 1_200_000,
      plannedPayAmount: 1_200_000,
      minDpAmount: 600_000,
      remainingAmount: 0,
      expiresAt: null,
      needsAdminReview: false,
      reviewNote: null,
      policyVersion: 'v1',
      customerName: 'Tim Garuda Jaya',
      customerPhone: '+6281234567890',
    },
    activePendingPayment: null,
    payments: [
      {
        id: 'pay-eticket-1',
        bookingId: 'bk-eticket-1',
        type: 'PELUNASAN' as const,
        method: 'online' as const,
        provider: 'mock',
        providerRef: 'SOB7-TIX777-8888',
        amount: 1_200_000,
        status: 'PAID' as const,
        paymentUrl: null,
        expiresAt: null,
        paidAt: '2026-12-09T10:00:00Z',
        createdAt: '2026-12-09T09:58:00Z',
      },
    ],
  };

  function createFakeCanvasContext() {
    const texts: string[] = [];
    const rects: Array<[number, number, number, number]> = [];
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      setLineDash: vi.fn(),
      drawImage: vi.fn(),
      createLinearGradient: vi.fn(() => ({
        addColorStop: vi.fn(),
      })),
      measureText: vi.fn((text: string) => ({ width: text.length * 9 })),
      fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
        rects.push([x, y, w, h]);
      }),
      fillText: vi.fn((text: string) => {
        texts.push(text);
      }),
    };
    return { ctx, texts, rects };
  }

  it('menampilkan kartu E-Ticket tanpa QR Code, tombol unduh di header dekat status, dan pratinjau gambar siap unduh', async () => {
    const { ctx } = createFakeCanvasContext();
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => ctx as unknown as CanvasRenderingContext2D);
    const toDataUrlSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      );

    try {
      render(
        <BookingReceiptCard
          overview={sampleOverview}
          extraNotes={['Booking di tempat: minta 2 rompi cadangan']}
        />,
      );

      expect(
        screen.queryByRole('img', { name: /QR E-Ticket Check-in kode TIX777/i }),
      ).not.toBeInTheDocument();
      expect(screen.getAllByText('TIX777').length).toBeGreaterThanOrEqual(1);

      const headerActions = screen.getByTestId('eticket-header-actions');
      const downloadBtn = screen.getByRole('button', { name: /Unduh Gambar E-Ticket \(PNG\)/i });
      expect(headerActions).toContainElement(downloadBtn);

      const notesBox = screen.getByTestId('eticket-cashier-notes');
      expect(notesBox).toHaveTextContent('Booking di tempat: minta 2 rompi cadangan');

      await waitFor(
        () => {
          expect(screen.getByText('Pratinjau Gambar E-Ticket Siap Unduh')).toBeInTheDocument();
        },
        { timeout: 2500 },
      );

      const previewImg = screen.getByAltText(/Gambar E-Ticket Resmi SOB\.7 kode TIX777/i);
      expect(previewImg).toHaveAttribute('src', expect.stringContaining('data:image/png;base64,'));
    } finally {
      getContextSpy.mockRestore();
      toDataUrlSpy.mockRestore();
    }
  });

  it('menggambar E-Ticket PNG tanpa QR Code dengan catatan booking/kasir dan mengunduh blob PNG saat diekspor', async () => {
    const { ctx, texts, rects } = createFakeCanvasContext();
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => ctx as unknown as CanvasRenderingContext2D);
    const toBlobSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((cb) => cb(new Blob(['png-bytes'], { type: 'image/png' })));

    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    const createObjectUrlSpy = vi.fn(() => 'blob:http://localhost/eticket-TIX777');
    const revokeObjectUrlSpy = vi.fn();
    URL.createObjectURL = createObjectUrlSpy;
    URL.revokeObjectURL = revokeObjectUrlSpy;

    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    try {
      const canvas = await renderEticketCanvas(sampleOverview.booking, {
        skipImageFetch: true,
        notes: ['Booking di tempat: minta 2 rompi cadangan'],
      });
      expect(canvas).not.toBeNull();
      expect(texts).toContain('SOB.7 MINI SOCCER');
      expect(texts).toContain('TIX777');
      expect(texts).toContain('Tim Garuda Jaya');
      expect(texts).toContain('CATATAN BOOKING / KASIR');
      expect(texts.join(' ')).toContain('Booking di tempat: minta 2 rompi cadangan');
      // Tidak menggambar modul QR Code matrix lagi (hanya background canvas)
      expect(rects.length).toBeLessThan(10);

      const exported = await exportEticketPng(sampleOverview.booking, {
        skipImageFetch: true,
        notes: ['Booking di tempat: minta 2 rompi cadangan'],
      });
      expect(exported).toBe(true);
      expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
      expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    } finally {
      getContextSpy.mockRestore();
      toBlobSpy.mockRestore();
      anchorClickSpy.mockRestore();
      URL.createObjectURL = originalCreateObjectUrl;
      URL.revokeObjectURL = originalRevokeObjectUrl;
    }
  });

  it('menampilkan alert penolakan bukti pembayaran pada BookingReceiptCard jika belum diganti bukti baru', () => {
    render(
      <BookingReceiptCard
        overview={{
          ...sampleOverview,
          booking: {
            ...sampleOverview.booking,
            status: 'CONFIRMED',
            paymentStatus: 'PARTIAL',
            paidAmount: 450_000,
            remainingAmount: 750_000,
          },
          payments: [
            {
              id: 'pay-dp-1',
              bookingId: 'bk-eticket-1',
              type: 'DP',
              method: 'online',
              provider: 'manual_transfer',
              providerRef: 'SOB7-TIX777-DP',
              amount: 450_000,
              status: 'PAID',
              paymentUrl: null,
              expiresAt: null,
              paidAt: '2026-12-09T10:00:00Z',
              createdAt: '2026-12-09T09:58:00Z',
            },
            {
              id: 'pay-pel-rej',
              bookingId: 'bk-eticket-1',
              type: 'PELUNASAN',
              method: 'online',
              provider: 'manual_transfer',
              providerRef: 'SOB7-TIX777-LUNAS',
              amount: 750_000,
              status: 'FAILED',
              paymentUrl: null,
              expiresAt: null,
              paidAt: null,
              createdAt: '2026-12-10T09:00:00Z',
              proofSubmittedAt: '2026-12-10T09:01:00Z',
              proofRejectedReason: 'Nominal transfer tidak sesuai dengan tagihan',
            },
          ],
        }}
      />,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Bukti Pembayaran Sebelumnya Ditolak Admin')).toBeInTheDocument();
    expect(screen.getAllByText(/Nominal transfer tidak sesuai dengan tagihan/i)).toHaveLength(2);
  });

  it('menyembunyikan Pratinjau Gambar E-Ticket Siap Unduh saat showImagePreview bernilai false', async () => {
    const { ctx } = createFakeCanvasContext();
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => ctx as unknown as CanvasRenderingContext2D);
    const toDataUrlSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      );

    try {
      render(<BookingReceiptCard overview={sampleOverview} showImagePreview={false} />);

      await new Promise((r) => setTimeout(r, 30));

      expect(screen.queryByText('Pratinjau Gambar E-Ticket Siap Unduh')).not.toBeInTheDocument();
      expect(getContextSpy).not.toHaveBeenCalled();
    } finally {
      getContextSpy.mockRestore();
      toDataUrlSpy.mockRestore();
    }
  });

  it('menampilkan keterangan pelunasan di tempat pada booking DP (PARTIAL) tanpa tombol Lunasi Sekarang', () => {
    render(
      <BookingReceiptCard
        overview={{
          ...sampleOverview,
          booking: {
            ...sampleOverview.booking,
            status: 'CONFIRMED',
            paymentStatus: 'PARTIAL',
            totalAmount: 650_000,
            paidAmount: 195_000,
            remainingAmount: 455_000,
          },
          payments: [
            {
              id: 'pay-dp-only',
              bookingId: 'bk-eticket-1',
              type: 'DP',
              method: 'online',
              provider: 'manual_transfer',
              providerRef: 'SOB7-TIX777-DP',
              amount: 195_000,
              status: 'PAID',
              paymentUrl: null,
              expiresAt: null,
              paidAt: '2026-12-09T10:00:00Z',
              createdAt: '2026-12-09T09:58:00Z',
            },
          ],
        }}
      />,
    );

    expect(
      screen.getByText('Dilunasi langsung di tempat (meja kasir) saat tiba.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Lunasi Sekarang/i })).not.toBeInTheDocument();
  });

  it('tetap menampilkan tautan dan pratinjau ringkas bukti pembayaran setelah pembayaran berstatus PAID', () => {
    render(
      <BookingReceiptCard
        overview={{
          ...sampleOverview,
          payments: [
            {
              id: 'pay-confirmed-proof-1',
              bookingId: 'bk-eticket-1',
              type: 'PELUNASAN',
              method: 'online',
              provider: 'manual_transfer',
              providerRef: 'SOB7-TIX777-PAID',
              amount: 1_200_000,
              status: 'PAID',
              paymentUrl: null,
              expiresAt: null,
              paidAt: '2026-12-09T10:05:00Z',
              createdAt: '2026-12-09T09:58:00Z',
              proofFileName: 'bukti-lunas.jpg',
              proofMimeType: 'image/jpeg',
              proofViewUrl: '/api/payments/pay-confirmed-proof-1/proof',
            },
          ],
        }}
      />,
    );

    const viewProofLink = screen.getByRole('link', { name: /Lihat Bukti Pembayaran/i });
    expect(viewProofLink).toHaveAttribute('href', '/api/payments/pay-confirmed-proof-1/proof');
    expect(screen.getByAltText(/Bukti pembayaran TIX777/i)).toBeInTheDocument();
  });

  it('menampilkan catatan admin / kasir pada kartu rincian tiket jika tercatat pada pembayaran', () => {
    render(
      <BookingReceiptCard
        overview={{
          ...sampleOverview,
          payments: [
            {
              id: 'pay-cashier-note-1',
              bookingId: 'bk-eticket-1',
              type: 'DP',
              method: 'cash',
              provider: 'manual_cashier',
              providerRef: 'WALKIN-TIX777',
              amount: 200_000,
              status: 'PAID',
              paymentUrl: null,
              expiresAt: null,
              paidAt: '2026-12-09T10:05:00Z',
              createdAt: '2026-12-09T09:58:00Z',
              cashierNotes: 'Pelanggan bayar DP tunai, pelunasan via transfer saat check-in',
            },
          ],
        }}
      />,
    );

    expect(screen.getByText('Catatan Booking / Kasir')).toBeInTheDocument();
    expect(
      screen.getAllByText('Pelanggan bayar DP tunai, pelunasan via transfer saat check-in').length,
    ).toBeGreaterThanOrEqual(2);
  });
});
