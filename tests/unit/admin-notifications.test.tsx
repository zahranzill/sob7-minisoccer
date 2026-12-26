import { StrictMode, useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { toast } from 'sonner';
import type { AuthUser } from '@/modules/auth/session';
import * as adminActions from '@/modules/admin/actions';
import {
  getAdminCheckinNotifications,
  type AdminBookingDetail,
  type AdminBookingItem,
  type AdminDashboardSummary,
  type AdminNotificationsOverview,
  type AdminScheduleRangeResult,
} from '@/modules/admin/booking-service';
import { AdminBookingDetailPanel } from '@/components/admin/admin-booking-detail-panel';
import { AdminBookingListPanel } from '@/components/admin/admin-booking-list-panel';
import { AdminScheduleCalendar } from '@/components/admin/admin-schedule-calendar';
import { AdminDashboardPanel } from '@/components/admin/admin-dashboard-panel';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { CheckinDeskPanel } from '@/components/admin/checkin-desk-panel';
import { CustomerPasswordResetPanel } from '@/components/admin/customer-password-reset-panel';
import { OperationalReportPanel } from '@/components/admin/operational-report-panel';
import { OwnerBusinessDashboard } from '@/components/admin/owner-business-dashboard';
import { AdminSidebar } from '@/components/layout/admin-sidebar';
import type { BookingPaymentOverview } from '@/modules/payment/service';
import { REJECT_PROOF_REASON_PRESETS } from '@/lib/payment-proof-status';
import { REPORT_ROLE_SCOPES } from '@/modules/report/config';
import type { OperationalReportData } from '@/modules/report/service';

let onRouterRefresh: (() => void) | null = null;
let onRouterPush: ((url: string) => void) | null = null;

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
  useRouter: () => ({
    push: (url: string) => {
      onRouterPush?.(url);
    },
    refresh: () => {
      onRouterRefresh?.();
    },
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  onRouterRefresh = null;
  onRouterPush = null;
});

const customerActor: AuthUser = {
  id: 'cust-1',
  phone: '+6281200000001',
  name: 'Pelanggan Satu',
  address: null,
  role: 'customer',
  mustChangePassword: false,
  status: 'ACTIVE',
};

const adminActor: AuthUser = {
  id: 'admin-1',
  phone: '+6281100000002',
  name: 'Admin Kasir',
  address: null,
  role: 'admin',
  mustChangePassword: false,
  status: 'ACTIVE',
};

function createNotificationsMockPool(rows: Array<Record<string, unknown>>): Pool {
  const query = async <T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
  ): Promise<QueryResult<T>> => {
    const norm = sql.replace(/\s+/g, ' ').trim();
    if (norm.startsWith('FROM bookings') || norm.includes('FROM bookings')) {
      return { rows: rows as T[], rowCount: rows.length } as QueryResult<T>;
    }
    return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
  };

  const fakeClient = {
    query,
    release: () => undefined,
  } as unknown as PoolClient;

  return {
    connect: async () => fakeClient,
    query,
  } as unknown as Pool;
}

describe('getAdminCheckinNotifications service', () => {
  it('menolak akses dari role customer dengan status 403', async () => {
    const pool = createNotificationsMockPool([]);
    const res = await getAdminCheckinNotifications(
      customerActor,
      pool,
      new Date('2026-12-01T08:00:00Z'),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(403);
    }
  });

  it('memprioritaskan notifikasi review, segera main, booking baru, dan pending', async () => {
    const now = new Date('2026-12-01T08:00:00Z'); // 15:00 WIB

    const rows = [
      {
        id: 'b-new',
        code: 'NEW222',
        status: 'CONFIRMED',
        payment_status: 'PARTIAL',
        source: 'online',
        user_id: 'u1',
        customer_name: 'Tim Garuda',
        customer_phone: '+6281211112222',
        time_range: '[2026-12-02T12:00:00Z,2026-12-02T14:00:00Z)',
        total_amount: 1_200_000,
        paid_amount: 600_000,
        planned_pay_amount: 600_000,
        expires_at: null,
        needs_admin_review: false,
        review_note: null,
        policy_version: 'v1',
        created_at: new Date('2026-12-01T07:30:00Z'), // 30 menit lalu
      },
      {
        id: 'b-soon',
        code: 'SOON33',
        status: 'CONFIRMED',
        payment_status: 'PARTIAL',
        source: 'offline',
        user_id: null,
        customer_name: 'Tim Elang',
        customer_phone: '+6281233334444',
        time_range: '[2026-12-01T08:30:00Z,2026-12-01T09:30:00Z)', // 30 menit lagi
        total_amount: 600_000,
        paid_amount: 300_000,
        planned_pay_amount: 300_000,
        expires_at: null,
        needs_admin_review: false,
        review_note: null,
        policy_version: 'v1',
        created_at: new Date('2026-11-30T10:00:00Z'),
      },
      {
        id: 'b-review',
        code: 'REV111',
        status: 'PENDING_PAYMENT',
        payment_status: 'UNPAID',
        source: 'online',
        user_id: 'u2',
        customer_name: 'Tim Macan',
        customer_phone: '+6281255556666',
        time_range: '[2026-12-01T11:00:00Z,2026-12-01T12:00:00Z)',
        total_amount: 550_000,
        paid_amount: 0,
        planned_pay_amount: 300_000,
        expires_at: new Date('2026-12-01T08:15:00Z'),
        needs_admin_review: true,
        review_note: 'Cek transfer ganda',
        policy_version: 'v1',
        created_at: new Date('2026-12-01T07:45:00Z'),
      },
    ];

    const pool = createNotificationsMockPool(rows);
    const res = await getAdminCheckinNotifications(adminActor, pool, now);

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.counts.totalAttention).toBe(3);
      expect(res.data.counts.needsReview).toBe(1);
      expect(res.data.counts.startingSoon).toBe(1);
      expect(res.data.counts.newBookings).toBe(2); // b-new and b-review created within 2h
      expect(res.data.counts.pendingPayment).toBe(1);
      expect(res.data.notifications.map((n) => n.kind)).toEqual([
        'NEEDS_REVIEW',
        'STARTING_SOON',
        'NEW_BOOKING',
      ]);
      expect(res.data.notifications[0]?.bookingCode).toBe('REV111');
      expect(res.data.actionableBookings).toHaveLength(3);
    }
  });
});

describe('CheckinDeskPanel UI notifications', () => {
  it('menampilkan kartu notifikasi, label status ramah, dan tombol tutup notifikasi', () => {
    const sampleBooking: AdminBookingItem = {
      id: 'bk-1',
      code: 'SOB777',
      status: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
      source: 'online',
      userId: 'u-1',
      customerName: 'Budi Santoso',
      customerPhone: '+6281299998888',
      startAt: '2026-12-01T09:00:00Z',
      endAt: '2026-12-01T11:00:00Z',
      totalAmount: 1_200_000,
      paidAmount: 600_000,
      remainingAmount: 600_000,
      plannedPayAmount: 600_000,
      expiresAt: null,
      needsAdminReview: false,
      reviewNote: null,
      policyVersion: 'v1',
      createdAt: '2026-12-01T07:50:00Z',
    };

    const overview: AdminNotificationsOverview = {
      generatedAt: '2026-12-01T08:00:00Z',
      counts: {
        totalAttention: 1,
        newBookings: 1,
        startingSoon: 0,
        pendingPayment: 0,
        unpaidBalance: 1,
        needsReview: 0,
      },
      notifications: [
        {
          id: 'NEW_BOOKING:bk-1',
          bookingCode: 'SOB777',
          kind: 'NEW_BOOKING',
          title: 'Booking Online Baru Masuk',
          message: 'Pesanan baru atas nama Budi Santoso (sudah terkonfirmasi).',
          customerName: 'Budi Santoso',
          customerPhone: '+6281299998888',
          startAt: '2026-12-01T09:00:00Z',
          endAt: '2026-12-01T11:00:00Z',
          createdAt: '2026-12-01T07:50:00Z',
          remainingAmount: 600_000,
          status: 'CONFIRMED',
          paymentStatus: 'PARTIAL',
          source: 'online',
        },
      ],
      actionableBookings: [sampleBooking],
    };

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <CheckinDeskPanel query="" bookings={[sampleBooking]} initialNotifications={overview} />
      </QueryClientProvider>,
    );

    expect(screen.getByText(/Notifikasi & Antrean Perlu Dicek \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText('Booking Online Baru Masuk')).toBeInTheDocument();
    expect(screen.getByText('Proses Pelunasan / Check-in')).toBeInTheDocument();
    expect(screen.getByText('Terkonfirmasi')).toBeInTheDocument();
    expect(screen.getByText('Baru DP')).toBeInTheDocument();

    const dismissBtn = screen.getByRole('button', {
      name: 'Sembunyikan notifikasi SOB777',
    });
    fireEvent.click(dismissBtn);

    expect(screen.getByText(/Notifikasi & Antrean Perlu Dicek \(0\)/i)).toBeInTheDocument();
  });

  it('menampilkan cetak struk pada booking sudah lunas dan opsi cetak struk di modal pelunasan check-in', () => {
    const paidCheckedIn: AdminBookingItem = {
      id: 'bk-paid-checkin',
      code: 'LUNAS99',
      status: 'CHECKED_IN',
      paymentStatus: 'PAID',
      source: 'offline',
      userId: null,
      customerName: 'Tim Juara',
      customerPhone: '+6281211119999',
      startAt: '2026-12-01T10:00:00Z',
      endAt: '2026-12-01T11:00:00Z',
      totalAmount: 600_000,
      paidAmount: 600_000,
      remainingAmount: 0,
      plannedPayAmount: 600_000,
      expiresAt: null,
      needsAdminReview: false,
      reviewNote: null,
      policyVersion: 'v1',
      createdAt: '2026-12-01T07:00:00Z',
    };

    const unpaidConfirmed: AdminBookingItem = {
      ...paidCheckedIn,
      id: 'bk-dp-checkin',
      code: 'DPWAIT88',
      status: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
      customerName: 'Tim Penantang',
      paidAmount: 300_000,
      remainingAmount: 300_000,
      plannedPayAmount: 300_000,
    };

    const overview: AdminNotificationsOverview = {
      generatedAt: '2026-12-01T08:00:00Z',
      counts: {
        totalAttention: 0,
        newBookings: 0,
        startingSoon: 0,
        pendingPayment: 0,
        unpaidBalance: 1,
        needsReview: 0,
      },
      notifications: [],
      actionableBookings: [unpaidConfirmed],
      checkedInBookings: [paidCheckedIn],
    };

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <CheckinDeskPanel
          query=""
          bookings={[unpaidConfirmed, paidCheckedIn]}
          initialNotifications={overview}
        />
      </QueryClientProvider>,
    );

    // Filter Sudah Lunas menampilkan LUNAS99 beserta tombol Cetak Struk
    fireEvent.click(screen.getByRole('button', { name: /Sudah Lunas \(1\)/i }));
    expect(screen.getByText('LUNAS99')).toBeInTheDocument();
    expect(screen.queryByText('DPWAIT88')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cetak Struk/i }));
    expect(screen.getByText(/Cetak Struk Thermal \(LUNAS99\)/i)).toBeInTheDocument();
    expect(screen.getByTestId('thermal-receipt-preview')).toHaveTextContent('*** LUNAS ***');
    expect(
      screen.getByRole('button', { name: /Cetak Struk \(Printer Desktop\)/i }),
    ).toBeInTheDocument();

    // Tutup modal struk dan cek opsi cetak struk di modal Catat Pembayaran Check-in
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: /Semua Antrean \(2\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Proses Pelunasan \/ Check-in/i }));

    expect(
      screen.getByLabelText(/Buka cetak struk thermal setelah pelunasan dicatat/i),
    ).toBeChecked();
    expect(
      screen.getByRole('button', { name: /Catat Pembayaran .* & Check-in/i }),
    ).toBeInTheDocument();
  });
});

describe('AdminSidebar role isolation and notification bubbles', () => {
  const notifOverview: AdminNotificationsOverview = {
    generatedAt: '2026-12-01T08:00:00Z',
    counts: {
      totalAttention: 3,
      newBookings: 2,
      startingSoon: 1,
      pendingPayment: 2,
      unpaidBalance: 1,
      needsReview: 0,
    },
    notifications: [],
    actionableBookings: [],
  };

  function renderSidebar(userRole: 'admin' | 'owner') {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => notifOverview,
      }),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(['admin-notifications-bell'], notifOverview);

    return render(
      <QueryClientProvider client={queryClient}>
        <AdminSidebar userRole={userRole} />
      </QueryClientProvider>,
    );
  }

  it('menampilkan bubble notifikasi di sidebar admin dan menyembunyikan menu khusus owner', () => {
    renderSidebar('admin');

    expect(screen.getByText('Admin')).toBeInTheDocument();
    expect(screen.getByText('Operasional Kasir')).toBeInTheDocument();
    expect(screen.getByText('Booking di Tempat')).toBeInTheDocument();
    expect(screen.queryByText('Ubah Password Saya')).not.toBeInTheDocument();
    expect(screen.queryByText('Akun Kasir')).not.toBeInTheDocument();
    expect(screen.getByLabelText('3 notifikasi pada Loket Check-in')).toHaveTextContent('3');
    expect(screen.getByLabelText('2 notifikasi pada Daftar Booking')).toHaveTextContent('2');

    expect(screen.queryByText('Khusus Pemilik (Owner)')).not.toBeInTheDocument();
    expect(screen.queryByText('Harga & Jam Buka')).not.toBeInTheDocument();
    expect(screen.queryByText('Aturan DP & Main')).not.toBeInTheDocument();
    expect(screen.queryByText('Profil Venue')).not.toBeInTheDocument();
    expect(screen.queryByText('Akun & Password Staf')).not.toBeInTheDocument();
  });

  it('memisahkan sidebar owner sepenuhnya dari fitur operasional admin', () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => notifOverview,
    });
    vi.stubGlobal('fetch', fetchMock);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(['admin-notifications-bell'], notifOverview);

    render(
      <QueryClientProvider client={queryClient}>
        <AdminSidebar userRole="owner" />
      </QueryClientProvider>,
    );

    expect(screen.getByText('Owner')).toBeInTheDocument();
    expect(screen.getByText('Pengawasan Bisnis')).toBeInTheDocument();
    expect(screen.getByText('Dashboard Bisnis')).toBeInTheDocument();
    expect(screen.getByText('Laporan & Analisis')).toBeInTheDocument();
    expect(screen.getByText('Khusus Pemilik (Owner)')).toBeInTheDocument();
    expect(screen.getByText('Harga & Jam Buka')).toBeInTheDocument();
    expect(screen.getByText('Aturan DP & Main')).toBeInTheDocument();
    expect(screen.getByText('Profil Venue')).toBeInTheDocument();
    expect(screen.getByText('Akun & Password Staf')).toBeInTheDocument();

    // Pastikan seluruh fitur operasional admin tidak muncul di sidebar Owner
    expect(screen.queryByText('Operasional Kasir')).not.toBeInTheDocument();
    expect(screen.queryByText('Loket Check-in')).not.toBeInTheDocument();
    expect(screen.queryByText('Kalender Jadwal')).not.toBeInTheDocument();
    expect(screen.queryByText('Daftar Booking')).not.toBeInTheDocument();
    expect(screen.queryByText('Booking di Tempat')).not.toBeInTheDocument();
    expect(screen.queryByText('Pelanggan')).not.toBeInTheDocument();
    expect(screen.queryByText('Akun Kasir')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/notifikasi pada/i)).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('OwnerBusinessDashboard UI', () => {
  it('menampilkan metrik bisnis & tren tanpa tombol operasional kasir admin', () => {
    const sampleMonth: OperationalReportData = {
      period: {
        mode: 'monthly',
        fromDate: '2026-11-01',
        toDate: '2026-11-30',
        label: '2026-11',
      },
      scope: {
        maxHistoryDays: null,
        canViewFinancialSummary: true,
        canViewPaymentBreakdown: true,
        canViewCustomerPhone: true,
        canExport: true,
      },
      metrics: {
        totalBookings: 4,
        activeBookings: 4,
        confirmedBookings: 1,
        checkedInBookings: 1,
        completedBookings: 2,
        pendingPaymentBookings: 0,
        cancelledBookings: 0,
        expiredBookings: 0,
        noShowBookings: 0,
        bookedHours: 6,
        availableOperatingHours: 480,
        occupancyPercent: 1.3,
        totalBookingValue: 2_400_000,
        totalRevenue: 2_100_000,
        dpReceived: 900_000,
        settlementReceived: 1_200_000,
        onlineReceived: 1_500_000,
        cashReceived: 600_000,
        remainingReceivable: 300_000,
      },
      dailySeries: [
        {
          date: '2026-11-29',
          label: '11-29',
          bookingCount: 4,
          bookedHours: 6,
          availableOperatingHours: 16,
          occupancyPercent: 37.5,
          revenue: 2_100_000,
          dpAmount: 900_000,
          settlementAmount: 1_200_000,
          onlineAmount: 1_500_000,
          cashAmount: 600_000,
        },
      ],
      bookings: [
        {
          id: 'b1',
          code: 'SOB111',
          startAt: '2026-11-29T01:00:00Z',
          endAt: '2026-11-29T03:00:00Z',
          hours: 2,
          customerName: 'Tim Garuda',
          customerPhone: '+6281200000001',
          source: 'online',
          status: 'COMPLETED',
          paymentStatus: 'PAID',
          totalAmount: 1_200_000,
          paidAmount: 1_200_000,
          remainingAmount: 0,
        },
        {
          id: 'b2',
          code: 'SOB222',
          startAt: '2026-11-29T04:00:00Z',
          endAt: '2026-11-29T06:00:00Z',
          hours: 2,
          customerName: 'Tim Walkin',
          customerPhone: '+6281200000002',
          source: 'offline',
          status: 'CONFIRMED',
          paymentStatus: 'PARTIAL',
          totalAmount: 1_200_000,
          paidAmount: 900_000,
          remainingAmount: 300_000,
        },
      ],
      payments: [
        {
          id: 'p1',
          bookingCode: 'SOB111',
          customerName: 'Tim Garuda',
          type: 'PELUNASAN',
          method: 'online',
          provider: 'midtrans',
          amount: 1_200_000,
          status: 'PAID',
          paidAt: '2026-11-29T01:00:00Z',
          receivedByName: null,
        },
        {
          id: 'p2',
          bookingCode: 'SOB222',
          customerName: 'Tim Walkin',
          type: 'DP',
          method: 'online',
          provider: 'qris_kasir',
          amount: 300_000,
          status: 'PAID',
          paidAt: '2026-11-29T04:00:00Z',
          receivedByName: 'Admin Kasir',
        },
        {
          id: 'p3',
          bookingCode: 'SOB222',
          customerName: 'Tim Walkin',
          type: 'DP',
          method: 'cash',
          provider: null,
          amount: 600_000,
          status: 'PAID',
          paidAt: '2026-11-29T04:05:00Z',
          receivedByName: 'Admin Kasir',
        },
      ],
    };

    render(<OwnerBusinessDashboard monthlyReport={sampleMonth} todayReport={sampleMonth} />);

    expect(screen.getByText('Omzet Masuk (2026-11)')).toBeInTheDocument();
    expect(screen.getByText('Gabungan Booking & Kantin')).toBeInTheDocument();
    expect(screen.getByText('Jumlah Booking (2026-11)')).toBeInTheDocument();
    expect(screen.getByText('(6 jam)')).toBeInTheDocument();
    expect(screen.getByText('DP, Pelunasan & Sisa Tagihan')).toBeInTheDocument();
    expect(screen.getByText('Total DP Main:')).toBeInTheDocument();
    expect(screen.getByText('Total Pelunasan Main:')).toBeInTheDocument();
    expect(screen.getByText('DP Hari Lain (Dipisah):')).toBeInTheDocument();
    expect(screen.getByText('Sisa Tagihan Belum Lunas:')).toBeInTheDocument();
    expect(screen.getByText('Grafik Perkembangan Pendapatan')).toBeInTheDocument();
    expect(screen.getByText('Sumber Pemesanan Pelanggan')).toBeInTheDocument();
    expect(screen.getByText('Daftar Barang & Stok Kantin')).toBeInTheDocument();

    // Grafik okupansi, card okupansi, dan komposisi kanal pembayaran sudah dihilangkan
    expect(screen.queryByText('Tingkat Okupansi Lapangan')).not.toBeInTheDocument();
    expect(screen.queryByText('Grafik Okupansi Lapangan')).not.toBeInTheDocument();
    expect(screen.queryByText('Komposisi Kanal Pembayaran')).not.toBeInTheDocument();

    // Uji toggle interaktif grafik pendapatan
    fireEvent.click(screen.getByRole('button', { name: 'DP Aktif vs Pelunasan' }));
    expect(screen.getByText('DP Aktif Belum Lunas')).toBeInTheDocument();

    // Tidak boleh ada aksi operasional lapangan admin di Dashboard Owner
    expect(screen.queryByText('Catat Pelunasan')).not.toBeInTheDocument();
    expect(screen.queryByText('Booking di Tempat')).not.toBeInTheDocument();
    expect(screen.queryByText('Catat Booking di Tempat')).not.toBeInTheDocument();
    expect(screen.queryByText('Konfirmasi Check-in')).not.toBeInTheDocument();
  });
});

describe('Admin UI Modern Dashboard, Detail Aksi & Diagram Lingkaran Laporan', () => {
  const sampleAdminBooking: AdminBookingItem = {
    id: 'bk-adm-1',
    code: 'ADM901',
    status: 'CONFIRMED',
    paymentStatus: 'PARTIAL',
    source: 'online',
    userId: 'u-adm-1',
    customerName: 'Tim Rajawali',
    customerPhone: '+6281234567890',
    startAt: '2026-12-01T12:00:00Z',
    endAt: '2026-12-01T14:00:00Z',
    totalAmount: 1_200_000,
    paidAmount: 600_000,
    remainingAmount: 600_000,
    plannedPayAmount: 600_000,
    expiresAt: null,
    needsAdminReview: false,
    reviewNote: null,
    policyVersion: 'v1',
    createdAt: '2026-12-01T06:00:00Z',
  };

  it('menampilkan dashboard admin sporty dengan diagram lingkaran status, timeline matchday, dan filter jadwal', () => {
    const completedBooking: AdminBookingItem = {
      ...sampleAdminBooking,
      id: 'bk-adm-2',
      code: 'ADM902',
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      source: 'offline',
      customerName: 'Tim Siliwangi',
      customerPhone: '+6281398765432',
      startAt: '2026-12-01T02:00:00Z',
      endAt: '2026-12-01T03:00:00Z',
      totalAmount: 600_000,
      paidAmount: 600_000,
      remainingAmount: 0,
      plannedPayAmount: 600_000,
    };

    const summary: AdminDashboardSummary = {
      todayDate: '2026-12-01',
      metrics: {
        todayBookingCount: 2,
        nextBooking: sampleAdminBooking,
        unpaidRemainingTotal: 600_000,
        todayRevenueTotal: 1_200_000,
      },
      todayBookings: [completedBooking, sampleAdminBooking],
      settlementWarnings: [],
    };

    render(<AdminDashboardPanel summary={summary} />);

    expect(screen.getByText('Booking Hari Ini')).toBeInTheDocument();
    expect(screen.getByText('Komposisi Status Hari Ini')).toBeInTheDocument();
    expect(screen.getByText('Timeline Matchday Hari Ini')).toBeInTheDocument();
    expect(screen.getByText('Jadwal Booking Hari Ini')).toBeInTheDocument();
    expect(screen.getAllByText('ADM901').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('ADM902').length).toBeGreaterThanOrEqual(1);

    // Uji filter status & input pencarian jadwal
    fireEvent.click(screen.getByRole('button', { name: /^Siap Check-in \(1\)$/i }));
    expect(screen.queryByText('ADM902')).not.toBeInTheDocument();
    expect(screen.getAllByText('ADM901').length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole('button', { name: /^Semua \(2\)$/i }));
    expect(screen.getAllByText('ADM902').length).toBeGreaterThanOrEqual(1);

    const searchInput = screen.getByPlaceholderText(/Cari kode, nama, no. HP/i);
    fireEvent.change(searchInput, { target: { value: 'Rajawali' } });
    expect(screen.getAllByText('Tim Rajawali').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('ADM902')).not.toBeInTheDocument();
  });

  it('menampilkan panel aksi detail booking admin lengkap dengan 6 tombol kontrol utama', () => {
    const detail: AdminBookingDetail = {
      booking: sampleAdminBooking,
      payments: [
        {
          id: 'pay-adm-1',
          type: 'DP',
          method: 'online',
          provider: 'qris_kasir',
          providerRef: 'QRIS-ADM901',
          amount: 600_000,
          status: 'PAID',
          paidAt: '2026-12-01T06:05:00Z',
          receivedBy: 'adm-1',
          receivedByName: 'Admin Kasir',
          createdAt: '2026-12-01T06:05:00Z',
        },
      ],
      statusHistory: [
        {
          id: 'hist-1',
          fromStatus: 'PENDING_PAYMENT',
          toStatus: 'CONFIRMED',
          reason: 'DP lunas',
          changedBy: 'adm-1',
          changedByName: 'Admin Kasir',
          createdAt: '2026-12-01T06:05:00Z',
        },
      ],
      auditLogs: [],
      whatsappNumber: '6281100000002',
    };

    const overviewForReceipt: BookingPaymentOverview = {
      booking: {
        id: sampleAdminBooking.id,
        code: sampleAdminBooking.code,
        status: sampleAdminBooking.status,
        paymentStatus: sampleAdminBooking.paymentStatus,
        startAt: sampleAdminBooking.startAt,
        endAt: sampleAdminBooking.endAt,
        totalAmount: sampleAdminBooking.totalAmount,
        paidAmount: sampleAdminBooking.paidAmount,
        plannedPayAmount: sampleAdminBooking.plannedPayAmount,
        minDpAmount: 150_000,
        remainingAmount: sampleAdminBooking.remainingAmount,
        expiresAt: sampleAdminBooking.expiresAt,
        needsAdminReview: sampleAdminBooking.needsAdminReview,
        reviewNote: sampleAdminBooking.reviewNote,
        policyVersion: sampleAdminBooking.policyVersion,
        customerName: sampleAdminBooking.customerName,
        customerPhone: sampleAdminBooking.customerPhone,
      },
      payments: [],
      activePendingPayment: null,
      whatsappNumber: '6281100000002',
    };

    render(<AdminBookingDetailPanel detail={detail} overviewForReceipt={overviewForReceipt} />);

    expect(screen.getByText('Panel Aksi & Kontrol Kasir (ADM901)')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Catat Pembayaran \(Tunai \/ Transfer\)/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check-in' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tandai Selesai' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tandai Tidak Hadir' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Batalkan Booking' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /WhatsApp Pelanggan/i })).toHaveAttribute(
      'href',
      expect.stringContaining('https://wa.me/'),
    );
    expect(screen.getByRole('button', { name: /Cetak Struk Thermal/i })).toBeInTheDocument();
  });

  it('menampilkan 4 diagram lingkaran pada halaman laporan operasional untuk role Admin', () => {
    const adminReport: OperationalReportData = {
      period: {
        mode: 'daily',
        fromDate: '2026-12-01',
        toDate: '2026-12-01',
        label: '2026-12-01',
      },
      scope: REPORT_ROLE_SCOPES.admin,
      metrics: {
        totalBookings: 2,
        activeBookings: 2,
        confirmedBookings: 1,
        checkedInBookings: 0,
        completedBookings: 1,
        pendingPaymentBookings: 0,
        cancelledBookings: 0,
        expiredBookings: 0,
        noShowBookings: 0,
        bookedHours: 3,
        availableOperatingHours: 16,
        occupancyPercent: 18.8,
        totalBookingValue: 1_800_000,
        totalRevenue: 1_200_000,
        dpReceived: 600_000,
        settlementReceived: 600_000,
        onlineReceived: 600_000,
        cashReceived: 600_000,
        remainingReceivable: 600_000,
      },
      dailySeries: [
        {
          date: '2026-12-01',
          label: '12-01',
          bookingCount: 2,
          bookedHours: 3,
          availableOperatingHours: 16,
          occupancyPercent: 18.8,
          revenue: 1_200_000,
          dpAmount: 600_000,
          settlementAmount: 600_000,
          onlineAmount: 600_000,
          cashAmount: 600_000,
        },
      ],
      bookings: [
        {
          id: 'b-rep-1',
          code: 'ADM901',
          startAt: '2026-12-01T12:00:00Z',
          endAt: '2026-12-01T14:00:00Z',
          hours: 2,
          customerName: 'Tim Rajawali',
          customerPhone: '0812****7890',
          source: 'online',
          status: 'CONFIRMED',
          paymentStatus: 'PARTIAL',
          totalAmount: 1_200_000,
          paidAmount: 600_000,
          remainingAmount: 600_000,
        },
      ],
      payments: [
        {
          id: 'p-rep-1',
          bookingCode: 'ADM901',
          customerName: 'Tim Rajawali',
          type: 'DP',
          method: 'online',
          provider: 'qris_kasir',
          amount: 600_000,
          status: 'PAID',
          paidAt: '2026-12-01T06:05:00Z',
          receivedByName: 'Admin Kasir',
        },
        {
          id: 'p-rep-2',
          bookingCode: 'ADM902',
          customerName: 'Tim Siliwangi',
          type: 'PELUNASAN',
          method: 'cash',
          provider: null,
          amount: 600_000,
          status: 'PAID',
          paidAt: '2026-12-01T03:00:00Z',
          receivedByName: 'Admin Kasir',
        },
      ],
    };

    render(
      <OperationalReportPanel
        report={adminReport}
        selectedDate="2026-12-01"
        selectedMonth="2026-12"
        selectedFrom="2026-12-01"
        selectedTo="2026-12-01"
        isOwner={false}
      />,
    );

    expect(screen.getByText('Sumber Pemesanan Pelanggan')).toBeInTheDocument();
    expect(screen.getByText('Status Pemesanan & Kehadiran')).toBeInTheDocument();
    expect(screen.getByText('Proporsi DP, Pelunasan & Sisa Tagihan')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Laporan Kantin/i })).toBeInTheDocument();
    expect(screen.getByText(/Total Pemasukan Gabungan/i)).toBeInTheDocument();

    // Card okupansi, grafik okupansi, dan komposisi kanal pembayaran dihilangkan
    expect(screen.queryByText('Okupansi Lapangan')).not.toBeInTheDocument();
    expect(screen.queryByText('Grafik Okupansi Lapangan')).not.toBeInTheDocument();
    expect(screen.queryByText('Komposisi Kanal Pembayaran')).not.toBeInTheDocument();

    // Tautan ekspor CSV, Excel, dan PDF tersedia sekaligus mengikuti filter booking aktif
    expect(screen.getByRole('link', { name: /Ekspor CSV/i })).toHaveAttribute(
      'href',
      expect.stringContaining('/api/admin/reports/export?format=csv'),
    );
    expect(screen.getByRole('link', { name: /Ekspor Excel/i })).toHaveAttribute(
      'href',
      expect.stringContaining('/api/admin/reports/export?format=xlsx'),
    );
    const pdfLink = screen.getByRole('link', { name: /Ekspor PDF/i });
    expect(pdfLink).toHaveAttribute(
      'href',
      expect.stringContaining('/api/admin/reports/export?format=pdf'),
    );
    expect(pdfLink.getAttribute('href')).not.toContain('bookingFilter=');

    fireEvent.click(screen.getByRole('button', { name: /Belum Lunas \/ DP \(1\)/i }));
    expect(screen.getByRole('link', { name: /Ekspor PDF/i })).toHaveAttribute(
      'href',
      expect.stringContaining('bookingFilter=unpaid'),
    );

    // Cek kartu Total Jam Main, DP & Pelunasan Main, kartu terpisah DP Hari Lain, & baris TOTAL rincian booking
    expect(screen.getByTestId('report-kpi-hours')).toHaveTextContent(/3\s*Jam/i);
    expect(screen.getByTestId('report-kpi-dp-settlement')).toHaveTextContent('Total DP Main:');
    expect(screen.getByTestId('report-kpi-dp-settlement')).toHaveTextContent(
      'Total Pelunasan Main:',
    );
    expect(screen.getByTestId('report-other-day-dp-card')).toHaveTextContent(
      /Tidak Dijumlahkan/i,
    );
    const totalRow = screen.getByTestId('report-bookings-total-row');
    expect(totalRow).toHaveTextContent(/Total DP/i);
    expect(totalRow).toHaveTextContent(/Total Pelunasan/i);
    expect(totalRow).toHaveTextContent(/Total Keseluruhan/i);
  });

  it('memastikan AdminPageBanner dan card gelap admin memakai background solid-gradien bersih tanpa garis miring', () => {
    const summary: AdminDashboardSummary = {
      todayDate: '2026-12-01',
      metrics: {
        todayBookingCount: 1,
        nextBooking: sampleAdminBooking,
        unpaidRemainingTotal: 600_000,
        todayRevenueTotal: 600_000,
      },
      todayBookings: [sampleAdminBooking],
      settlementWarnings: [],
    };

    const { container } = render(
      <div>
        <AdminPageBanner
          eyebrow="Panel Operasional Kasir / Admin"
          title="Dashboard Operasional Admin"
          description="Pantau jadwal main hari ini."
          className="from-[#020817] via-[#0a1d56] to-[#1d4ed8]"
        />
        <AdminDashboardPanel summary={summary} />
      </div>,
    );

    const bannerTitle = screen.getByText('Dashboard Operasional Admin');
    const bannerEl = bannerTitle.closest('div.bg-gradient-to-br');
    expect(bannerEl).toBeInTheDocument();
    expect(bannerEl).toHaveStyle({ backgroundColor: 'rgb(6, 18, 51)' });
    expect(bannerEl).toHaveClass('from-[#020817]');

    expect(container.querySelector('.sob7-stripe-pattern')).toBeNull();
    expect(container.querySelector('.sob7-diagonal-amber')).toBeNull();
  });
});

describe('Admin payment action idempotency & crash regression', () => {
  it('tidak memicu loop notifikasi / refresh saat Check-in lalu Catat Pembayaran berurutan di Detail Booking', async () => {
    const toastSpy = vi.spyOn(toast, 'success');
    const baseBooking: AdminBookingItem = {
      id: 'bk-loop-1',
      code: 'RM9EPPD',
      status: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
      source: 'online',
      userId: 'u-1',
      customerName: 'Idan',
      customerPhone: '+62882475609123',
      startAt: '2026-12-02T00:00:00Z',
      endAt: '2026-12-02T01:00:00Z',
      totalAmount: 450_000,
      paidAmount: 195_000,
      remainingAmount: 255_000,
      plannedPayAmount: 195_000,
      expiresAt: null,
      needsAdminReview: false,
      reviewNote: null,
      policyVersion: 'v1',
      createdAt: '2026-12-01T10:05:33Z',
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          booking: {
            ...baseBooking,
            status: 'CHECKED_IN',
            paidAmount: 450_000,
            remainingAmount: 0,
            paymentStatus: 'PAID',
          },
          payments: [],
          whatsappNumber: '6285284661686',
          venueName: 'SOB.7 Mini Soccer',
          venueAddress: 'Garut',
          cashierName: 'Admin',
        }),
      })),
    );

    vi.spyOn(adminActions, 'checkInBookingAction').mockResolvedValue({
      ok: true,
      bookingCode: 'RM9EPPD',
      updatedBooking: { ...baseBooking, status: 'CHECKED_IN' },
      message: 'Booking RM9EPPD berhasil check-in.',
    });

    vi.spyOn(adminActions, 'recordCashPaymentAction').mockResolvedValue({
      ok: true,
      bookingCode: 'RM9EPPD',
      updatedBooking: {
        ...baseBooking,
        status: 'CHECKED_IN',
        paidAmount: 450_000,
        remainingAmount: 0,
        paymentStatus: 'PAID',
      },
      message: 'Pembayaran tunai untuk RM9EPPD berhasil dicatat (PAID).',
    });

    function Wrapper() {
      const [refreshCount, setRefreshCount] = useState(0);
      onRouterRefresh = () => {
        if (refreshCount < 10) {
          setRefreshCount((c) => c + 1);
        }
      };

      const currentBooking: AdminBookingItem = {
        ...baseBooking,
        status: refreshCount >= 1 ? 'CHECKED_IN' : 'CONFIRMED',
      };
      const detail: AdminBookingDetail = {
        booking: currentBooking,
        payments: [],
        statusHistory: [],
        auditLogs: [],
        whatsappNumber: '6285284661686',
      };
      const overview: BookingPaymentOverview = {
        booking: { ...currentBooking, minDpAmount: 135_000 },
        payments: [],
        activePendingPayment: null,
        whatsappNumber: '6285284661686',
      };
      return <AdminBookingDetailPanel detail={detail} overviewForReceipt={overview} />;
    }

    render(
      <StrictMode>
        <Wrapper />
      </StrictMode>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Check-in' }));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(toastSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Catat Pembayaran/i }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Simpan Pembayaran' }));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 120));
    });

    expect(toastSpy).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText(/Cetak Struk Thermal \(RM9EPPD\)/i).length).toBe(1);
  });

  it('menangani CheckinDeskPanel tanpa crash ketika data notifikasi awal tidak lengkap dan aksi berurutan', async () => {
    const toastSpy = vi.spyOn(toast, 'success');
    const sampleBooking: AdminBookingItem = {
      id: 'bk-chk-loop-1',
      code: 'CHK52A',
      status: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
      source: 'offline',
      userId: null,
      customerName: 'Idan',
      customerPhone: '+62882475609123',
      startAt: '2026-12-01T14:00:00Z',
      endAt: '2026-12-01T15:00:00Z',
      totalAmount: 650_000,
      paidAmount: 325_000,
      remainingAmount: 325_000,
      plannedPayAmount: 325_000,
      expiresAt: null,
      needsAdminReview: false,
      reviewNote: null,
      policyVersion: 'v1',
      createdAt: '2026-11-30T13:58:18Z',
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/admin/notifications')) {
          return {
            ok: true,
            json: async () => ({
              generatedAt: new Date().toISOString(),
              counts: {
                totalAttention: 0,
                newBookings: 0,
                startingSoon: 0,
                pendingPayment: 0,
                unpaidBalance: 0,
                needsReview: 0,
              },
              notifications: [],
              actionableBookings: [],
              checkedInBookings: [
                {
                  ...sampleBooking,
                  status: 'CHECKED_IN',
                  paidAmount: 650_000,
                  remainingAmount: 0,
                  paymentStatus: 'PAID',
                },
              ],
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            booking: {
              ...sampleBooking,
              status: 'CHECKED_IN',
              paidAmount: 650_000,
              remainingAmount: 0,
              paymentStatus: 'PAID',
            },
            payments: [],
            whatsappNumber: '6285284661686',
            venueName: 'SOB.7 Mini Soccer',
            venueAddress: 'Garut',
            cashierName: 'Admin',
          }),
        };
      }),
    );

    vi.spyOn(adminActions, 'settleAndCheckInAction').mockResolvedValue({
      ok: true,
      bookingCode: 'CHK52A',
      updatedBooking: {
        ...sampleBooking,
        status: 'CHECKED_IN',
        paidAmount: 650_000,
        remainingAmount: 0,
        paymentStatus: 'PAID',
      },
      message: 'Pelunasan tunai dicatat dan booking CHK52A berhasil check-in.',
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <CheckinDeskPanel
            query=""
            bookings={[sampleBooking]}
            initialNotifications={{
              generatedAt: new Date().toISOString(),
              counts: {
                totalAttention: 0,
                newBookings: 0,
                startingSoon: 0,
                pendingPayment: 0,
                unpaidBalance: 0,
                needsReview: 0,
              },
              notifications: [],
              actionableBookings: [sampleBooking],
              checkedInBookings: [],
            }}
          />
        </QueryClientProvider>
      </StrictMode>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Proses Pelunasan \/ Check-in/i }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Catat Pembayaran .* & Check-in/i }));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });

    expect(toastSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Cetak Struk Thermal \(CHK52A\)/i)).toBeInTheDocument();
  });
});

describe('AdminBookingDetailPanel — Dialog Alasan Penolakan Bukti', () => {
  it('menampilkan pilihan alasan cepat penolakan dan mengisi kolom alasan saat preset diklik', () => {
    const detail: AdminBookingDetail = {
      booking: {
        id: 'b-adm-rej-1',
        code: 'REJADM1',
        status: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
        source: 'online',
        userId: 'cust-1',
        customerName: 'Tim Uji Admin',
        customerPhone: '+6281234567890',
        startAt: '2026-12-10T12:00:00Z',
        endAt: '2026-12-10T13:00:00Z',
        totalAmount: 500_000,
        paidAmount: 0,
        remainingAmount: 500_000,
        plannedPayAmount: 150_000,
        expiresAt: '2026-12-10T10:05:00Z',
        needsAdminReview: true,
        reviewNote: 'Menunggu pemeriksaan admin.',
        policyVersion: 'v1',
        createdAt: '2026-12-10T10:00:00Z',
      },
      payments: [
        {
          id: 'pay-pend-1',
          type: 'DP',
          method: 'online',
          provider: 'manual_transfer',
          providerRef: 'SOB7-ADM-1',
          amount: 150_000,
          status: 'PENDING',
          paidAt: null,
          receivedBy: null,
          receivedByName: null,
          createdAt: '2026-12-10T10:00:00Z',
          proofSubmittedAt: '2026-12-10T10:01:00Z',
          proofSenderName: 'Budi BCA',
          proofFileName: 'bukti.jpg',
          proofMimeType: 'image/jpeg',
          proofViewUrl: '/api/payments/pay-pend-1/proof',
        },
      ],
      statusHistory: [],
      auditLogs: [],
      whatsappNumber: '6285284661686',
    };

    const overviewForReceipt: BookingPaymentOverview = {
      whatsappNumber: '6285284661686',
      booking: {
        id: detail.booking.id,
        code: detail.booking.code,
        status: detail.booking.status,
        paymentStatus: detail.booking.paymentStatus,
        startAt: detail.booking.startAt,
        endAt: detail.booking.endAt,
        totalAmount: detail.booking.totalAmount,
        paidAmount: detail.booking.paidAmount,
        plannedPayAmount: detail.booking.plannedPayAmount,
        minDpAmount: 150_000,
        remainingAmount: detail.booking.remainingAmount,
        expiresAt: detail.booking.expiresAt,
        needsAdminReview: detail.booking.needsAdminReview,
        reviewNote: detail.booking.reviewNote,
        policyVersion: detail.booking.policyVersion,
        customerName: detail.booking.customerName,
        customerPhone: detail.booking.customerPhone,
      },
      activePendingPayment: null,
      payments: [],
    };

    render(<AdminBookingDetailPanel detail={detail} overviewForReceipt={overviewForReceipt} />);

    expect(screen.queryByText('Pratinjau Gambar E-Ticket Siap Unduh')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Tolak Bukti/i }));

    expect(screen.getByText(`Tolak Bukti Transfer (${detail.booking.code})`)).toBeInTheDocument();
    for (const preset of REJECT_PROOF_REASON_PRESETS) {
      expect(screen.getByRole('button', { name: preset })).toBeInTheDocument();
    }

    const chosenPreset = REJECT_PROOF_REASON_PRESETS[1];
    fireEvent.click(screen.getByRole('button', { name: chosenPreset }));

    expect(screen.getByLabelText(/Alasan Penolakan \*/i)).toHaveValue(chosenPreset);
    expect(screen.getByRole('button', { name: /Tolak Bukti Transfer/i })).toBeInTheDocument();
  });

  it('menempatkan konfirmasi pembayaran di atas panel aksi kasir dan tetap menampilkan kotak bukti bayar ringkas setelah lunas', () => {
    const baseBooking: AdminBookingDetail['booking'] = {
      id: 'b-adm-order-1',
      code: 'ORDADM1',
      status: 'PENDING_PAYMENT',
      paymentStatus: 'UNPAID',
      source: 'online',
      userId: 'cust-1',
      customerName: 'Tim Garuda',
      customerPhone: '+6281234567890',
      startAt: '2026-12-10T12:00:00Z',
      endAt: '2026-12-10T13:00:00Z',
      totalAmount: 525_000,
      paidAmount: 0,
      remainingAmount: 525_000,
      plannedPayAmount: 525_000,
      expiresAt: '2026-12-10T10:05:00Z',
      needsAdminReview: true,
      reviewNote: 'Menunggu pemeriksaan admin.',
      policyVersion: 'v1',
      createdAt: '2026-12-10T10:00:00Z',
    };

    const overviewForReceipt: BookingPaymentOverview = {
      whatsappNumber: '6285284661686',
      booking: {
        id: baseBooking.id,
        code: baseBooking.code,
        status: baseBooking.status,
        paymentStatus: baseBooking.paymentStatus,
        startAt: baseBooking.startAt,
        endAt: baseBooking.endAt,
        totalAmount: baseBooking.totalAmount,
        paidAmount: baseBooking.paidAmount,
        plannedPayAmount: baseBooking.plannedPayAmount,
        minDpAmount: 157_500,
        remainingAmount: baseBooking.remainingAmount,
        expiresAt: baseBooking.expiresAt,
        needsAdminReview: baseBooking.needsAdminReview,
        reviewNote: baseBooking.reviewNote,
        policyVersion: baseBooking.policyVersion,
        customerName: baseBooking.customerName,
        customerPhone: baseBooking.customerPhone,
      },
      activePendingPayment: null,
      payments: [],
    };

    const pendingDetail: AdminBookingDetail = {
      booking: baseBooking,
      payments: [
        {
          id: 'pay-pending-order-1',
          type: 'PELUNASAN',
          method: 'online',
          provider: 'manual_transfer',
          providerRef: 'SOB7-ORD-1',
          amount: 525_000,
          status: 'PENDING',
          paidAt: null,
          receivedBy: null,
          receivedByName: null,
          createdAt: '2026-12-10T10:00:00Z',
          proofSubmittedAt: '2026-12-10T10:01:00Z',
          proofSenderName: 'Andi BCA',
          proofFileName: 'struk-transfer.jpg',
          proofMimeType: 'image/jpeg',
          proofViewUrl: '/api/payments/pay-pending-order-1/proof',
        },
      ],
      statusHistory: [],
      auditLogs: [],
      whatsappNumber: '6285284661686',
    };

    const { rerender } = render(
      <AdminBookingDetailPanel detail={pendingDetail} overviewForReceipt={overviewForReceipt} />,
    );

    const confirmHeading = screen.getByText('Konfirmasi Pembayaran & Bukti Transfer Pelanggan');
    const ticketSection = screen.getByTestId('admin-booking-ticket-section');
    const refereeSection = screen.getByTestId('admin-booking-referee-section');
    const actionsSection = screen.getByTestId('admin-booking-actions-section');
    const actionsHeading = screen.getByText(`Panel Aksi & Kontrol Kasir (${baseBooking.code})`);

    // Urutan tata letak: Konfirmasi Pembayaran -> Detail Tiket -> Input Wasit -> Tombol Aksi
    expect(confirmHeading.compareDocumentPosition(ticketSection)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(ticketSection.compareDocumentPosition(refereeSection)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(refereeSection.compareDocumentPosition(actionsSection)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(confirmHeading.compareDocumentPosition(actionsHeading)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );

    // QR Code & banner Pengingat Kedatangan / Fasilitas Gratis dihilangkan di detail booking admin
    expect(
      screen.queryByRole('img', { name: new RegExp(`QR E-Ticket Check-in kode ${baseBooking.code}`, 'i') }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Pengingat Kedatangan:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Fasilitas Gratis Termasuk:/i)).not.toBeInTheDocument();
    const headerActions = screen.getByTestId('eticket-header-actions');
    expect(ticketSection).toContainElement(headerActions);
    expect(document.getElementById('booking-receipt')).toHaveAttribute('data-compact', 'true');
    const downloadEticketBtn = screen.getByRole('button', {
      name: /Unduh Gambar E-Ticket \(PNG\)/i,
    });
    const waCustomerLink = screen.getByRole('link', { name: /WhatsApp Pelanggan/i });
    expect(headerActions).toContainElement(downloadEticketBtn);
    expect(headerActions).toContainElement(waCustomerLink);
    expect(screen.queryByRole('button', { name: /Cetak \/ PDF/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bagikan/i })).not.toBeInTheDocument();
    expect(actionsSection).not.toContainElement(waCustomerLink);

    const zoomBtn = screen.getByRole('button', {
      name: /Perbesar bukti transfer struk-transfer\.jpg/i,
    });
    expect(zoomBtn.className).toContain('h-24');
    expect(zoomBtn.className).toContain('w-32');

    // Setelah pembayaran dikonfirmasi selesai (PAID), kotak bukti bayar tetap tampil
    const paidDetail: AdminBookingDetail = {
      ...pendingDetail,
      booking: {
        ...baseBooking,
        status: 'COMPLETED',
        paymentStatus: 'PAID',
        paidAmount: 525_000,
        remainingAmount: 0,
        needsAdminReview: false,
        reviewNote: null,
      },
      payments: [
        {
          ...pendingDetail.payments[0]!,
          status: 'PAID',
          paidAt: '2026-12-10T10:03:00Z',
          receivedBy: 'admin-1',
          receivedByName: 'Admin SOB.7',
        },
      ],
    };

    rerender(
      <AdminBookingDetailPanel detail={paidDetail} overviewForReceipt={overviewForReceipt} />,
    );

    const confirmedHeading = screen.getByText('Bukti Pembayaran Pelanggan (Terkonfirmasi)');
    expect(confirmedHeading).toBeInTheDocument();
    expect(
      confirmedHeading.compareDocumentPosition(
        screen.getByText(`Panel Aksi & Kontrol Kasir (${baseBooking.code})`),
      ),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getAllByRole('link', { name: /Lihat Bukti Transfer/i }).length).toBeGreaterThan(
      0,
    );
  });

  it('menampilkan catatan booking/kasir pada detail tiket dan menampilkan nomor rekening owner saat pilih Transfer Bank', () => {
    const walkinBooking: AdminBookingDetail['booking'] = {
      id: 'b-walkin-note-1',
      code: 'WLK888',
      status: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
      source: 'offline',
      userId: null,
      customerName: 'Tim Walk-in Garut',
      customerPhone: '+6281299990000',
      startAt: '2026-12-10T12:00:00Z',
      endAt: '2026-12-10T14:00:00Z',
      totalAmount: 700_000,
      paidAmount: 200_000,
      remainingAmount: 500_000,
      plannedPayAmount: 200_000,
      expiresAt: null,
      needsAdminReview: false,
      reviewNote: null,
      policyVersion: 'v1',
      createdAt: '2026-12-10T09:00:00Z',
    };

    const overviewForReceipt: BookingPaymentOverview = {
      whatsappNumber: '6285284661686',
      bankTransferAccount: {
        bankName: 'Bank Mandiri',
        accountNumber: '1320099887766',
        accountHolder: 'OWNER SOB 7 GARUT',
      },
      booking: {
        id: walkinBooking.id,
        code: walkinBooking.code,
        status: walkinBooking.status,
        paymentStatus: walkinBooking.paymentStatus,
        startAt: walkinBooking.startAt,
        endAt: walkinBooking.endAt,
        totalAmount: walkinBooking.totalAmount,
        paidAmount: walkinBooking.paidAmount,
        plannedPayAmount: walkinBooking.plannedPayAmount,
        minDpAmount: 200_000,
        remainingAmount: walkinBooking.remainingAmount,
        expiresAt: walkinBooking.expiresAt,
        needsAdminReview: walkinBooking.needsAdminReview,
        reviewNote: walkinBooking.reviewNote,
        policyVersion: walkinBooking.policyVersion,
        customerName: walkinBooking.customerName,
        customerPhone: walkinBooking.customerPhone,
      },
      activePendingPayment: null,
      payments: [],
    };

    const detailWithCashierNotes: AdminBookingDetail = {
      booking: walkinBooking,
      payments: [
        {
          id: 'pay-wlk-dp-1',
          type: 'DP',
          method: 'cash',
          provider: 'manual_cashier',
          providerRef: 'WALKIN-WLK888',
          amount: 200_000,
          status: 'PAID',
          paidAt: '2026-12-10T09:00:00Z',
          receivedBy: 'admin-1',
          receivedByName: 'Kasir Pagi',
          createdAt: '2026-12-10T09:00:00Z',
          cashierNotes: 'Booking di tempat: minta 2 rompi cadangan & bola baru',
        },
      ],
      statusHistory: [],
      auditLogs: [],
      whatsappNumber: '6285284661686',
    };

    render(
      <AdminBookingDetailPanel
        detail={detailWithCashierNotes}
        overviewForReceipt={overviewForReceipt}
      />,
    );

    const notesCallout = screen.getByTestId('admin-booking-cashier-notes');
    expect(notesCallout).toHaveTextContent(
      'Booking di tempat: minta 2 rompi cadangan & bola baru',
    );
    expect(
      screen.getAllByText('Booking di tempat: minta 2 rompi cadangan & bola baru').length,
    ).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole('button', { name: /Catat Pembayaran \(Tunai \/ Transfer\)/i }));
    expect(screen.queryByTestId('cash-dialog-owner-bank')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Transfer Bank' }));
    const bankBox = screen.getByTestId('cash-dialog-owner-bank');
    expect(bankBox).toHaveTextContent('Bank Mandiri');
    expect(bankBox).toHaveTextContent('1320099887766');
    expect(bankBox).toHaveTextContent('OWNER SOB 7 GARUT');
    expect(screen.getByRole('button', { name: /Salin No\. Rek/i })).toBeInTheDocument();
  });

  it('membuka modal Pindah Jam Booking khusus Admin untuk memilih slot kosong di hari yang sama atau besok', async () => {
    const moveBooking: AdminBookingItem = {
      id: 'b-resched-1',
      code: 'RSD101',
      status: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
      source: 'online',
      userId: 'cust-1',
      customerName: 'Tim Reschedule',
      customerPhone: '+6281234567890',
      startAt: '2026-12-21T03:00:00.000Z', // 10:00 WIB
      endAt: '2026-12-21T04:00:00.000Z', // 11:00 WIB
      totalAmount: 300_000,
      paidAmount: 150_000,
      plannedPayAmount: 150_000,
      remainingAmount: 150_000,
      expiresAt: null,
      needsAdminReview: false,
      reviewNote: null,
      policyVersion: 'v1',
      createdAt: '2026-12-21T01:00:00.000Z',
    };

    const mockFetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      const dateMatch = /date=(\d{4}-\d{2}-\d{2})/.exec(url);
      const targetDate = dateMatch?.[1] ?? '2026-12-22';
      return {
        ok: true,
        json: async () => ({
          date: targetDate,
          isOpen: true,
          isHoliday: false,
          holidayName: null,
          openHour: 7,
          closeHour: 24,
          minDurationHours: 1,
          maxDurationHours: 3,
          maxAdvanceDays: 30,
          slots: [
            {
              hour: 10,
              label: '10:00–11:00',
              startAt: `${targetDate}T03:00:00.000Z`,
              endAt: `${targetDate}T04:00:00.000Z`,
              status: 'AVAILABLE',
              pricePerHour: 300_000,
              tier: 'REGULER',
              reason: null,
            },
            {
              hour: 14,
              label: '14:00–15:00',
              startAt: `${targetDate}T07:00:00.000Z`,
              endAt: `${targetDate}T08:00:00.000Z`,
              status: 'BOOKED',
              pricePerHour: 300_000,
              tier: 'REGULER',
              reason: 'Terisi',
            },
            {
              hour: 19,
              label: '19:00–20:00',
              startAt: `${targetDate}T12:00:00.000Z`,
              endAt: `${targetDate}T13:00:00.000Z`,
              status: 'AVAILABLE',
              pricePerHour: 450_000,
              tier: 'PRIME',
              reason: null,
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', mockFetch);

    const overviewForReceipt: BookingPaymentOverview = {
      whatsappNumber: '6285284661686',
      booking: {
        id: moveBooking.id,
        code: moveBooking.code,
        status: moveBooking.status,
        paymentStatus: moveBooking.paymentStatus,
        startAt: moveBooking.startAt,
        endAt: moveBooking.endAt,
        totalAmount: moveBooking.totalAmount,
        paidAmount: moveBooking.paidAmount,
        plannedPayAmount: moveBooking.plannedPayAmount,
        minDpAmount: 150_000,
        remainingAmount: moveBooking.remainingAmount,
        expiresAt: moveBooking.expiresAt,
        needsAdminReview: moveBooking.needsAdminReview,
        reviewNote: moveBooking.reviewNote,
        policyVersion: moveBooking.policyVersion,
        customerName: moveBooking.customerName,
        customerPhone: moveBooking.customerPhone,
      },
      activePendingPayment: null,
      payments: [],
    };

    const detail: AdminBookingDetail = {
      booking: moveBooking,
      payments: [],
      statusHistory: [],
      auditLogs: [],
      whatsappNumber: '6285284661686',
    };

    render(
      <AdminBookingDetailPanel detail={detail} overviewForReceipt={overviewForReceipt} />,
    );

    const openBtn = screen.getByRole('button', { name: /Pindah Jam \/ Jadwal/i });
    await act(async () => {
      fireEvent.click(openBtn);
    });

    expect(screen.getByText(/Pindah Jam Booking \(RSD101\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hari Ini' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Besok' })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Besok' }));
    });

    // Slot 14:00 terisi (disabled), slot 19:00 kosong dan bisa dipilih
    const bookedSlotBtn = await screen.findByRole('button', { name: /14:00/i });
    expect(bookedSlotBtn).toBeDisabled();

    const emptySlotBtn = screen.getByRole('button', { name: /19:00/i });
    expect(emptySlotBtn).not.toBeDisabled();
    await act(async () => {
      fireEvent.click(emptySlotBtn);
    });

    const previewBox = screen.getByTestId('reschedule-preview-box');
    expect(previewBox).toHaveTextContent(/19[.:]00/i);
    expect(previewBox).toHaveTextContent(/450\.000/);
    expect(screen.getByRole('button', { name: /Simpan Pindah Jam/i })).not.toBeDisabled();
  });

  it('membuka modal Ubah Metode Pembayaran (Tunai -> QRIS / Transfer) pada detail pembayaran admin', async () => {
    const updateMethodSpy = vi
      .spyOn(adminActions, 'updatePaymentMethodAction')
      .mockResolvedValue({
        ok: true,
        bookingCode: 'PAYM01',
        message: 'Metode pembayaran PAYM01 berhasil diubah menjadi QRIS.',
      });

    const paidBooking: AdminBookingItem = {
      id: 'b-paym-1',
      code: 'PAYM01',
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      source: 'offline',
      userId: null,
      customerName: 'Tim Tunai Jadi QRIS',
      customerPhone: '+6281234560000',
      startAt: '2026-12-25T02:00:00.000Z',
      endAt: '2026-12-25T03:00:00.000Z',
      totalAmount: 350_000,
      paidAmount: 350_000,
      plannedPayAmount: 350_000,
      remainingAmount: 0,
      expiresAt: null,
      needsAdminReview: false,
      reviewNote: null,
      policyVersion: 'v1',
      createdAt: '2026-12-25T01:00:00.000Z',
    };

    const overviewForReceipt: BookingPaymentOverview = {
      whatsappNumber: '6285284661686',
      bankTransferAccount: {
        bankName: 'Bank Mandiri',
        accountNumber: '1320099887766',
        accountHolder: 'OWNER SOB 7 GARUT',
      },
      booking: {
        id: paidBooking.id,
        code: paidBooking.code,
        status: paidBooking.status,
        paymentStatus: paidBooking.paymentStatus,
        startAt: paidBooking.startAt,
        endAt: paidBooking.endAt,
        totalAmount: paidBooking.totalAmount,
        paidAmount: paidBooking.paidAmount,
        plannedPayAmount: paidBooking.plannedPayAmount,
        minDpAmount: 100_000,
        remainingAmount: paidBooking.remainingAmount,
        expiresAt: paidBooking.expiresAt,
        needsAdminReview: paidBooking.needsAdminReview,
        reviewNote: paidBooking.reviewNote,
        policyVersion: paidBooking.policyVersion,
        customerName: paidBooking.customerName,
        customerPhone: paidBooking.customerPhone,
      },
      activePendingPayment: null,
      payments: [],
    };

    const detail: AdminBookingDetail = {
      booking: paidBooking,
      payments: [
        {
          id: '11111111-1111-4111-8111-999999999999',
          type: 'PELUNASAN',
          method: 'cash',
          provider: null,
          providerRef: null,
          amount: 350_000,
          status: 'PAID',
          paidAt: '2026-12-25T02:00:00.000Z',
          receivedBy: 'admin-1',
          receivedByName: 'Kasir Pagi',
          createdAt: '2026-12-25T02:00:00.000Z',
        },
      ],
      statusHistory: [],
      auditLogs: [],
      whatsappNumber: '6285284661686',
    };

    render(
      <AdminBookingDetailPanel detail={detail} overviewForReceipt={overviewForReceipt} />,
    );

    // Tombol utama Ubah Metode Bayar tampil jelas di Panel Aksi & Kontrol Kasir
    const actionsSection = screen.getByTestId('admin-booking-actions-section');
    const actionBarBtn = screen.getByTestId('actions-change-payment-method-btn');
    expect(actionsSection).toContainElement(actionBarBtn);
    expect(actionBarBtn).toHaveTextContent(/Ubah Metode Bayar/i);

    const changeBtn = screen.getByRole('button', { name: /Ubah metode pembayaran Pelunasan/i });
    await act(async () => {
      fireEvent.click(changeBtn);
    });

    expect(screen.getByText(/Ubah Metode Pembayaran \(PAYM01\)/i)).toBeInTheDocument();
    expect(screen.getByTestId('edit-payment-method-summary')).toHaveTextContent('Tunai Kasir');
    const saveBtn = screen.getByRole('button', { name: /Simpan Perubahan Metode/i });
    expect(saveBtn).toBeDisabled();

    // Pilih Transfer Bank -> tampilkan rekening Owner & preview perubahan
    fireEvent.click(screen.getByRole('button', { name: /^Transfer Bank$/i }));
    expect(screen.getByTestId('edit-method-owner-bank')).toHaveTextContent('1320099887766');
    expect(screen.getByTestId('edit-payment-method-preview')).toHaveTextContent('Transfer Bank');
    expect(saveBtn).not.toBeDisabled();

    // Pilih QRIS -> tampilkan kartu QRIS & alasan lalu simpan
    fireEvent.click(screen.getByRole('button', { name: /^QRIS$/i }));
    expect(screen.getByTestId('edit-payment-method-preview')).toHaveTextContent('QRIS');
    expect(screen.getByText(/QRIS Pelunasan/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Alasan Perubahan/i), {
      target: { value: 'Pelanggan beralih ke QRIS' },
    });

    await act(async () => {
      fireEvent.click(saveBtn);
    });

    expect(updateMethodSpy).toHaveBeenCalledTimes(1);
    const submittedFormData = updateMethodSpy.mock.calls[0]![1] as FormData;
    expect(submittedFormData.get('bookingCode')).toBe('PAYM01');
    expect(submittedFormData.get('paymentId')).toBe('11111111-1111-4111-8111-999999999999');
    expect(submittedFormData.get('paymentMethod')).toBe('qris');
    expect(submittedFormData.get('reason')).toBe('Pelanggan beralih ke QRIS');
  });
});

describe('AdminScheduleCalendar — Modal Kelola Slot Kosong', () => {
  it('menempatkan preset alasan blokir di atas input Alasan Blokir dengan flex-wrap agar tidak meluap keluar kotak', () => {
    const schedule: AdminScheduleRangeResult = {
      mode: 'day',
      anchorDate: '2026-12-02',
      minBookingHours: 1,
      maxBookingHours: 2,
      dpMode: 'PERCENT',
      dpMinPercent: 30,
      dpMinAmount: 150_000,
      days: [
        {
          date: '2026-12-02',
          isOpen: true,
          slots: [
            {
              hour: 19,
              startIso: '2026-12-02T12:00:00Z',
              endIso: '2026-12-02T13:00:00Z',
              label: '19:00 - 20:00',
              status: 'AVAILABLE',
              pricePerHour: 650_000,
              isPeak: true,
            },
          ],
        },
      ],
    };

    render(<AdminScheduleCalendar schedule={schedule} todayDate="2026-12-02" />);

    fireEvent.click(screen.getByRole('button', { name: /19:00 - 20:00/i }));

    expect(
      screen.getByText(/Kelola Slot Kosong \(2026-12-02 · 19:00 - 20:00\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Blokir Slot (Blackout)')).toBeInTheDocument();

    const acaraBtn = screen.getByRole('button', { name: 'Acara' });
    expect(acaraBtn.parentElement?.className).toContain('flex-wrap');
    expect(acaraBtn.closest('form')?.className).toContain('overflow-hidden');

    fireEvent.click(acaraBtn);
    expect(screen.getByLabelText(/Alasan Blokir \*/i)).toHaveValue('Acara');
  });

  it('menyediakan strip tanggal cepat dan modal kalender penuh agar admin langsung memilih tanggal', () => {
    const pushed: string[] = [];
    onRouterPush = (url) => pushed.push(url);

    const schedule: AdminScheduleRangeResult = {
      mode: 'day',
      anchorDate: '2026-12-02',
      minBookingHours: 1,
      maxBookingHours: 3,
      dpMode: 'FIXED',
      dpMinPercent: 30,
      dpMinAmount: 100_000,
      dpNightMinAmount: 150_000,
      days: [
        {
          date: '2026-12-02',
          isOpen: true,
          slots: [],
        },
      ],
    };

    render(<AdminScheduleCalendar schedule={schedule} todayDate="2026-12-02" />);

    const stripBtn = document.querySelector('[data-admin-date="2026-12-10"]') as HTMLButtonElement;
    expect(stripBtn).toBeInTheDocument();
    fireEvent.click(stripBtn);
    expect(pushed).toContain('/admin/jadwal?mode=day&date=2026-12-10');

    fireEvent.click(screen.getByRole('button', { name: /Pilih Kalender/i }));
    expect(screen.getByText('Pilih Tanggal Jadwal Admin')).toBeInTheDocument();

    const day18 = screen.getByRole('button', { name: /18/i });
    fireEvent.click(day18);
    expect(pushed).toContain('/admin/jadwal?mode=day&date=2026-12-18');
  });

  it('menampilkan ringkasan slot dan pengelompokan sesi Pagi/Siang/Malam pada kalender jadwal', () => {
    const schedule: AdminScheduleRangeResult = {
      mode: 'day',
      anchorDate: '2026-12-02',
      minBookingHours: 1,
      maxBookingHours: 3,
      dpMode: 'FIXED',
      dpMinPercent: 30,
      dpMinAmount: 100_000,
      days: [
        {
          date: '2026-12-02',
          isOpen: true,
          slots: [
            {
              hour: 8,
              startIso: '2026-12-02T01:00:00Z',
              endIso: '2026-12-02T02:00:00Z',
              label: '08:00 - 09:00',
              status: 'AVAILABLE',
              pricePerHour: 350_000,
              isPeak: false,
            },
            {
              hour: 19,
              startIso: '2026-12-02T12:00:00Z',
              endIso: '2026-12-02T13:00:00Z',
              label: '19:00 - 20:00',
              status: 'BOOKED',
              pricePerHour: 650_000,
              isPeak: true,
              booking: {
                id: 'b-cal-1',
                code: 'CAL100',
                status: 'CONFIRMED',
                paymentStatus: 'PARTIAL',
                source: 'online',
                userId: 'u-1',
                customerName: 'Tim Malam FC',
                customerPhone: '+6281234567800',
                startAt: '2026-12-02T12:00:00Z',
                endAt: '2026-12-02T13:00:00Z',
                totalAmount: 650_000,
                paidAmount: 150_000,
                remainingAmount: 500_000,
                plannedPayAmount: 150_000,
                expiresAt: null,
                needsAdminReview: false,
                reviewNote: null,
                policyVersion: 'v1',
                createdAt: '2026-12-01T10:00:00Z',
              },
            },
            {
              hour: 15,
              startIso: '2026-12-02T08:00:00Z',
              endIso: '2026-12-02T09:00:00Z',
              label: '15:00 - 16:00',
              status: 'BOOKED',
              pricePerHour: 450_000,
              isPeak: false,
              booking: {
                id: 'b-cal-2',
                code: 'CAL200',
                status: 'COMPLETED',
                paymentStatus: 'PAID',
                source: 'offline',
                userId: null,
                customerName: 'Tim Selesai FC',
                customerPhone: '+6281234567801',
                startAt: '2026-12-02T08:00:00Z',
                endAt: '2026-12-02T09:00:00Z',
                totalAmount: 450_000,
                paidAmount: 450_000,
                remainingAmount: 0,
                plannedPayAmount: 450_000,
                expiresAt: null,
                needsAdminReview: false,
                reviewNote: null,
                policyVersion: 'v1',
                createdAt: '2026-12-01T11:00:00Z',
              },
            },
          ],
        },
      ],
    };

    render(<AdminScheduleCalendar schedule={schedule} todayDate="2026-12-02" />);
    expect(screen.getByTestId('schedule-summary-strip')).toBeInTheDocument();
    expect(screen.getByText(/Sesi Pagi \(06:00 – 11:00 WIB\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Sesi Siang & Sore \(12:00 – 17:00 WIB\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Sesi Malam \/ Lampu \(18:00 – 00:00 WIB\)/i)).toBeInTheDocument();
    expect(screen.getByText('Tim Malam FC')).toBeInTheDocument();
    expect(screen.getByText('CAL100')).toBeInTheDocument();
    expect(screen.getByText('Tim Selesai FC')).toBeInTheDocument();

    // Warna pembeda jelas antara Masih Kosong, Terkonfirmasi, dan Selesai
    const emptySlotBtn = screen.getByRole('button', { name: /08:00 - 09:00/i });
    const confirmedSlotBtn = screen.getByRole('button', { name: /19:00 - 20:00/i });
    const completedSlotBtn = screen.getByRole('button', { name: /15:00 - 16:00/i });
    expect(emptySlotBtn).toHaveAttribute('data-slot-visual-state', 'available');
    expect(emptySlotBtn.className).toContain('bg-white');
    expect(emptySlotBtn.className).toContain('border-l-emerald-500');
    expect(confirmedSlotBtn).toHaveAttribute('data-slot-visual-state', 'confirmed');
    expect(confirmedSlotBtn.className).toContain('bg-blue-100/75');
    expect(confirmedSlotBtn.className).toContain('border-l-blue-600');
    expect(completedSlotBtn).toHaveAttribute('data-slot-visual-state', 'completed');
    expect(completedSlotBtn.className).toContain('bg-slate-100/95');
    expect(completedSlotBtn.className).toContain('border-l-slate-500');
  });
});

describe('AdminBookingListPanel — Tab Status Pembayaran & Tampilan Tabel', () => {
  it('menghilangkan dropdown status pembayaran dan mengelompokkan booking ke 4 tab (Semua, Belum Bayar, Baru DP, Lunas)', () => {
    const sampleBookings: AdminBookingItem[] = [
      {
        id: 'b-unpaid-1',
        code: 'UNP001',
        status: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
        source: 'online',
        userId: 'u-1',
        customerName: 'Tim Belum Bayar',
        customerPhone: '+6281111111111',
        startAt: '2026-12-10T09:00:00Z',
        endAt: '2026-12-10T10:00:00Z',
        totalAmount: 400_000,
        paidAmount: 0,
        remainingAmount: 400_000,
        plannedPayAmount: 150_000,
        expiresAt: null,
        needsAdminReview: true,
        reviewNote: 'Cek transfer',
        policyVersion: 'v1',
        createdAt: '2026-12-10T01:00:00Z',
      },
      {
        id: 'b-dp-1',
        code: 'DP0002',
        status: 'CONFIRMED',
        paymentStatus: 'PARTIAL',
        source: 'offline',
        userId: null,
        customerName: 'Tim Baru DP',
        customerPhone: '+6282222222222',
        startAt: '2026-12-10T11:00:00Z',
        endAt: '2026-12-10T12:00:00Z',
        totalAmount: 500_000,
        paidAmount: 150_000,
        remainingAmount: 350_000,
        plannedPayAmount: 150_000,
        expiresAt: null,
        needsAdminReview: false,
        reviewNote: null,
        policyVersion: 'v1',
        createdAt: '2026-12-10T02:00:00Z',
      },
      {
        id: 'b-paid-1',
        code: 'LUN003',
        status: 'COMPLETED',
        paymentStatus: 'PAID',
        source: 'online',
        userId: 'u-3',
        customerName: 'Tim Sudah Lunas',
        customerPhone: '+6283333333333',
        startAt: '2026-12-10T13:00:00Z',
        endAt: '2026-12-10T14:00:00Z',
        totalAmount: 650_000,
        paidAmount: 650_000,
        remainingAmount: 0,
        plannedPayAmount: 650_000,
        expiresAt: null,
        needsAdminReview: false,
        reviewNote: null,
        policyVersion: 'v1',
        createdAt: '2026-12-10T03:00:00Z',
      },
    ];

    render(<AdminBookingListPanel bookings={sampleBookings} />);

    // Dropdown Filter Status Pembayaran sudah dihilangkan
    expect(screen.queryByLabelText('Filter status pembayaran')).not.toBeInTheDocument();

    // 4 tab status pembayaran tersedia dengan jumlah akurat
    const tabList = screen.getByTestId('booking-payment-tabs');
    expect(tabList).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Semua Status Pembayaran.*3/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', { name: /Belum Bayar.*1/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Baru DP.*1/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Lunas.*1/i })).toBeInTheDocument();

    // Default tab Semua menampilkan ketiga booking
    expect(screen.getByText('UNP001')).toBeInTheDocument();
    expect(screen.getByText('DP0002')).toBeInTheDocument();
    expect(screen.getByText('LUN003')).toBeInTheDocument();

    // Klik tab Belum Bayar
    fireEvent.click(screen.getByRole('tab', { name: /Belum Bayar/i }));
    expect(screen.getByText('UNP001')).toBeInTheDocument();
    expect(screen.queryByText('DP0002')).not.toBeInTheDocument();
    expect(screen.queryByText('LUN003')).not.toBeInTheDocument();

    // Klik tab Baru DP
    fireEvent.click(screen.getByRole('tab', { name: /Baru DP/i }));
    expect(screen.getByText('DP0002')).toBeInTheDocument();
    expect(screen.queryByText('UNP001')).not.toBeInTheDocument();
    expect(screen.queryByText('LUN003')).not.toBeInTheDocument();

    // Klik tab Lunas
    fireEvent.click(screen.getByRole('tab', { name: /Lunas/i }));
    expect(screen.getByText('LUN003')).toBeInTheDocument();
    expect(screen.queryByText('UNP001')).not.toBeInTheDocument();
    expect(screen.queryByText('DP0002')).not.toBeInTheDocument();
  });
});

describe('CustomerPasswordResetPanel — Hapus Akun Pelanggan', () => {
  it('menampilkan tombol Hapus per akun pelanggan dan membuka modal konfirmasi penghapusan', () => {
    render(
      <CustomerPasswordResetPanel
        customers={[
          {
            id: '11111111-1111-4111-8111-111111111111',
            name: 'Akun Uji',
            phone: '+6281299990001',
            address: 'Garut',
            status: 'ACTIVE',
            mustChangePassword: false,
            createdAt: '2026-12-01T00:00:00Z',
            bookingCount: 0,
          },
        ]}
      />,
    );

    const deleteBtn = screen.getByRole('button', { name: /Hapus akun Akun Uji/i });
    fireEvent.click(deleteBtn);

    expect(screen.getByText('Hapus Akun Pelanggan')).toBeInTheDocument();
    expect(screen.getByText(/Akun ini belum memiliki riwayat pemesanan/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ya, Hapus Akun/i })).toBeInTheDocument();
  });
});
