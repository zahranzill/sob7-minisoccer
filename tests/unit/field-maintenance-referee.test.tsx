import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import type { AuthUser } from '@/modules/auth/session';
import * as adminActions from '@/modules/admin/actions';
import * as operationsActions from '@/modules/admin/operations-actions';
import type {
  AdminBookingDetail,
  AdminBookingItem,
  AdminDashboardSummary,
} from '@/modules/admin/booking-service';
import {
  checkInBooking,
  settleCashAndCheckIn,
  updateBookingReferee,
} from '@/modules/admin/booking-service';
import { buildFieldMaintenancePdf, buildRefereeWorkloadPdf } from '@/modules/admin/operations-pdf';
import {
  computeFieldUsageAndMaintenance,
  computeRefereeWorkload,
  evaluateMaintenanceStatus,
  getFieldAndRefereeOverview,
  NO_REFEREE_VALUE,
  recordFieldMaintenance,
  REFEREE_FEE_PER_HOUR,
  type FieldAndRefereeOverview,
  type OperationsBookingInput,
} from '@/modules/admin/operations-service';
import type { BookingPaymentOverview } from '@/modules/payment/service';
import { getReportScopeForRole } from '@/modules/report/config';
import type { OperationalReportData } from '@/modules/report/service';
import { AdminBookingDetailPanel } from '@/components/admin/admin-booking-detail-panel';
import { AdminDashboardPanel } from '@/components/admin/admin-dashboard-panel';
import { CheckinDeskPanel } from '@/components/admin/checkin-desk-panel';
import {
  FieldMaintenancePanel,
  RefereeWorkloadPanel,
} from '@/components/admin/field-maintenance-referee-panel';
import { OwnerBusinessDashboard } from '@/components/admin/owner-business-dashboard';
import { AdminSidebar } from '@/components/layout/admin-sidebar';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/pemeliharaan',
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const adminUser: AuthUser = {
  id: 'admin-1',
  phone: '+6281100000002',
  name: 'Admin Kasir',
  address: null,
  role: 'admin',
  mustChangePassword: false,
  status: 'ACTIVE',
};

const ownerUser: AuthUser = {
  id: 'owner-1',
  phone: '+6281100000001',
  name: 'Owner SOB.7',
  address: null,
  role: 'owner',
  mustChangePassword: false,
  status: 'ACTIVE',
};

const customerUser: AuthUser = {
  id: 'cust-1',
  phone: '+6281200000001',
  name: 'Pelanggan Satu',
  address: null,
  role: 'customer',
  mustChangePassword: false,
  status: 'ACTIVE',
};

describe('Pemakaian Lapangan & Pemeliharaan (75-100 Jam)', () => {
  it('mengevaluasi status aman (<75), perlu pemeliharaan (75-100), dan wajib maintenance (>=100)', () => {
    expect(evaluateMaintenanceStatus(40)).toMatchObject({
      status: 'NORMAL',
      needsMaintenance: false,
      mustMaintenance: false,
      remainingToMinHours: 35,
      remainingToMaxHours: 60,
      progressToMaxPercent: 40,
    });

    expect(evaluateMaintenanceStatus(75)).toMatchObject({
      status: 'DUE_SOON',
      needsMaintenance: true,
      mustMaintenance: false,
      remainingToMinHours: 0,
      remainingToMaxHours: 25,
      progressToMaxPercent: 75,
    });

    expect(evaluateMaintenanceStatus(99.5)).toMatchObject({
      status: 'DUE_SOON',
      needsMaintenance: true,
      mustMaintenance: false,
    });

    expect(evaluateMaintenanceStatus(100)).toMatchObject({
      status: 'OVERDUE',
      needsMaintenance: true,
      mustMaintenance: true,
      remainingToMaxHours: 0,
      progressToMaxPercent: 100,
    });
  });

  it('menghitung jam lapangan per hari dan mereset hitungan siklus setelah maintenance dicatat', () => {
    const now = new Date('2026-12-04T12:00:00Z'); // 19:00 WIB
    const bookings: OperationsBookingInput[] = [];

    // 38 pertandingan x 2 jam = 76 jam sebelum tanggal maintenance
    for (let i = 0; i < 38; i += 1) {
      const day = String(1 + (i % 3)).padStart(2, '0');
      const startHourUtc = String(2 + (i % 10)).padStart(2, '0');
      const endHourUtc = String(4 + (i % 10)).padStart(2, '0');
      bookings.push({
        id: `old-${i}`,
        code: `OLD${i}`,
        status: 'COMPLETED',
        customerName: `Tim Lama ${i}`,
        timeRange: `[2026-12-${day}T${startHourUtc}:00:00Z, 2026-12-${day}T${endHourUtc}:00:00Z)`,
        refereeName: i % 2 === 0 ? 'Wasit Budi' : 'Wasit Ahmad',
        refereeAssignedAt: '2026-12-01T01:00:00Z',
      });
    }

    // 2 jam sudah main hari ini (2026-12-04 09:00-11:00 WIB = 02:00-04:00Z) + 2 jam terjadwal malam (20:00-22:00 WIB = 13:00-15:00Z)
    bookings.push(
      {
        id: 'today-played',
        code: 'TDY001',
        status: 'CHECKED_IN',
        customerName: 'Tim Pagi',
        timeRange: '[2026-12-04T02:00:00Z, 2026-12-04T04:00:00Z)',
        refereeName: 'Wasit Budi',
        refereeAssignedAt: '2026-12-04T01:55:00Z',
      },
      {
        id: 'today-scheduled',
        code: 'TDY002',
        status: 'CONFIRMED',
        customerName: 'Tim Malam',
        timeRange: '[2026-12-04T13:00:00Z, 2026-12-04T15:00:00Z)',
        refereeName: null,
        refereeAssignedAt: null,
      },
    );

    const beforeMaint = computeFieldUsageAndMaintenance({
      bookings,
      maintenanceLogs: [],
      todayDate: '2026-12-04',
      fromDate: '2026-12-01',
      toDate: '2026-12-04',
      now,
    });

    // 76 + 2 = 78 jam -> masuk ambang batas 75-100 jam!
    expect(beforeMaint.fieldMaintenance.cycleHours).toBe(78);
    expect(beforeMaint.fieldMaintenance.status).toBe('DUE_SOON');
    expect(beforeMaint.fieldMaintenance.needsMaintenance).toBe(true);
    expect(beforeMaint.fieldMaintenance.todayUsedHours).toBe(2);
    expect(beforeMaint.fieldMaintenance.todayScheduledHours).toBe(2);
    expect(beforeMaint.fieldMaintenance.todayTotalBookedHours).toBe(4);

    const todayRow = beforeMaint.dailyUsage.find((r) => r.date === '2026-12-04');
    expect(todayRow).toMatchObject({
      playedHours: 2,
      scheduledHours: 2,
      totalBookedHours: 4,
      matchCount: 2,
    });

    // Setelah maintenance dicatat pada 2026-12-04T00:00:00Z, hanya booking yang selesai setelahnya yang dihitung di siklus baru
    const afterMaint = computeFieldUsageAndMaintenance({
      bookings,
      maintenanceLogs: [
        {
          id: 'maint-1',
          performedAt: '2026-12-04T00:00:00Z',
          hoursAtMaintenance: 76,
          notes: 'Perawatan rumput & rubber infill',
          performedByName: 'Owner SOB.7',
          createdAt: '2026-12-04T00:00:00Z',
        },
      ],
      todayDate: '2026-12-04',
      fromDate: '2026-12-01',
      toDate: '2026-12-04',
      now,
    });

    expect(afterMaint.fieldMaintenance.cycleHours).toBe(2);
    expect(afterMaint.fieldMaintenance.status).toBe('NORMAL');
    expect(afterMaint.fieldMaintenance.totalLifetimeUsedHours).toBe(78);
  });

  it('menghitung jam kerja setiap wasit (hari ini, bulan ini, total) tanpa duplikasi kapitalisasi', () => {
    const bookings: OperationsBookingInput[] = [
      {
        id: 'b1',
        code: 'REF001',
        status: 'CHECKED_IN',
        customerName: 'Tim Satu',
        timeRange: '[2026-12-04T02:00:00Z, 2026-12-04T04:00:00Z)',
        refereeName: 'Pak Budi',
        refereeAssignedAt: '2026-12-04T01:55:00Z',
      },
      {
        id: 'b2',
        code: 'REF002',
        status: 'COMPLETED',
        customerName: 'Tim Dua',
        timeRange: '[2026-12-02T05:00:00Z, 2026-12-02T06:00:00Z)',
        refereeName: 'pak budi ',
        refereeAssignedAt: '2026-12-02T04:55:00Z',
      },
      {
        id: 'b3',
        code: 'REF003',
        status: 'COMPLETED',
        customerName: 'Tim Tiga',
        timeRange: '[2026-12-04T06:00:00Z, 2026-12-04T08:00:00Z)',
        refereeName: 'Wasit Ahmad',
        refereeAssignedAt: '2026-12-04T05:50:00Z',
      },
      {
        id: 'b4',
        code: 'REF004',
        status: 'CONFIRMED', // belum check-in -> belum masuk jam kerja
        customerName: 'Tim Empat',
        timeRange: '[2026-12-04T12:00:00Z, 2026-12-04T14:00:00Z)',
        refereeName: 'Wasit Ahmad',
        refereeAssignedAt: '2026-12-04T09:00:00Z',
      },
      {
        id: 'b5',
        code: 'REF005',
        status: 'CHECKED_IN', // belum diisi wasit
        customerName: 'Tim Kosong',
        timeRange: '[2026-12-04T09:00:00Z, 2026-12-04T10:00:00Z)',
        refereeName: null,
        refereeAssignedAt: null,
      },
      {
        id: 'b6',
        code: 'REF006',
        status: 'COMPLETED', // eksplisit pilih tidak pakai wasit
        customerName: 'Tim Tanpa Wasit',
        timeRange: '[2026-12-04T10:00:00Z, 2026-12-04T12:00:00Z)',
        refereeName: 'Tidak pakai wasit',
        refereeAssignedAt: '2026-12-04T09:55:00Z',
      },
    ];

    const result = computeRefereeWorkload({
      bookings,
      todayDate: '2026-12-04',
      fromDate: '2026-12-01',
      toDate: '2026-12-04',
    });

    expect(result.summary.totalReferees).toBe(2);
    expect(result.summary.todayHours).toBe(4);
    expect(result.summary.totalHoursAllTime).toBe(5);
    expect(result.summary.feePerHour).toBe(30_000);
    expect(result.summary.todayFee).toBe(120_000);
    expect(result.summary.totalFeeAllTime).toBe(150_000);
    expect(result.summary.unassignedCount).toBe(1);
    expect(result.unassignedBookings.map((u) => u.bookingCode)).toEqual(['REF005']);
    expect(result.knownReferees).not.toContain(NO_REFEREE_VALUE);
    expect(result.knownReferees).not.toContain('Tidak pakai wasit');

    const budi = result.referees.find((r) => r.key === 'pak budi');
    expect(budi).toMatchObject({
      refereeName: 'Pak Budi',
      todayHours: 2,
      todayMatches: 1,
      todayFee: 60_000,
      monthHours: 3,
      monthMatches: 2,
      monthFee: 90_000,
      totalHours: 3,
      totalMatches: 2,
      totalFee: 90_000,
    });

    const ahmad = result.referees.find((r) => r.key === 'wasit ahmad');
    expect(ahmad).toMatchObject({
      todayHours: 2,
      todayMatches: 1,
      todayFee: 60_000,
      totalHours: 2,
      totalMatches: 1,
      totalFee: 60_000,
    });
    expect(REFEREE_FEE_PER_HOUR).toBe(30_000);
  });
});

describe('Service DB Maintenance & Wasit saat Check-in', () => {
  function createMockPool() {
    const bookings = new Map<
      string,
      {
        id: string;
        code: string;
        status: 'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED';
        payment_status: 'UNPAID' | 'PARTIAL' | 'PAID';
        source: 'online' | 'offline';
        user_id: string | null;
        customer_name: string;
        customer_phone: string;
        time_range: string;
        total_amount: number;
        paid_amount: number;
        planned_pay_amount: number | null;
        expires_at: Date | null;
        needs_admin_review: boolean;
        review_note: string | null;
        policy_version: string;
        referee_name: string | null;
        referee_assigned_at: Date | null;
        created_at: Date;
        version: number;
      }
    >([
      [
        'b-chk-1',
        {
          id: 'b-chk-1',
          code: 'WST111',
          status: 'CONFIRMED',
          payment_status: 'PAID',
          source: 'online',
          user_id: 'cust-1',
          customer_name: 'Tim Elang',
          customer_phone: '+6281200001111',
          time_range: '[2026-12-04T02:00:00Z, 2026-12-04T04:00:00Z)',
          total_amount: 600_000,
          paid_amount: 600_000,
          planned_pay_amount: 600_000,
          expires_at: null,
          needs_admin_review: false,
          review_note: null,
          policy_version: 'v1',
          referee_name: null,
          referee_assigned_at: null,
          created_at: new Date('2026-12-04T01:00:00Z'),
          version: 1,
        },
      ],
      [
        'b-chk-2',
        {
          id: 'b-chk-2',
          code: 'WST222',
          status: 'CONFIRMED',
          payment_status: 'PARTIAL',
          source: 'online',
          user_id: 'cust-1',
          customer_name: 'Tim Harimau',
          customer_phone: '+6281200002222',
          time_range: '[2026-12-04T05:00:00Z, 2026-12-04T07:00:00Z)',
          total_amount: 600_000,
          paid_amount: 200_000,
          planned_pay_amount: 200_000,
          expires_at: null,
          needs_admin_review: false,
          review_note: null,
          policy_version: 'v1',
          referee_name: null,
          referee_assigned_at: null,
          created_at: new Date('2026-12-04T01:00:00Z'),
          version: 1,
        },
      ],
    ]);

    const maintLogs: Array<{
      id: string;
      performed_at: Date;
      hours_at_maintenance: number;
      notes: string | null;
      performed_by_name: string | null;
      created_at: Date;
    }> = [];

    const query = async <T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params: unknown[] = [],
    ): Promise<QueryResult<T>> => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (norm.startsWith('SELECT id FROM water_stock_movements')) {
        return { rows: [{ id: 'water-ded-1' }], rowCount: 1 } as unknown as QueryResult<T>;
      }

      if (norm.startsWith('INSERT INTO audit_logs')) {
        return { rows: [{ id: 'aud-1' }], rowCount: 1 } as unknown as QueryResult<T>;
      }

      if (
        norm === 'BEGIN' ||
        norm === 'COMMIT' ||
        norm === 'ROLLBACK' ||
        norm.startsWith('SAVEPOINT') ||
        norm.startsWith('RELEASE SAVEPOINT') ||
        norm.startsWith('ROLLBACK TO SAVEPOINT') ||
        norm.startsWith("SELECT set_config('app.current_user_id'") ||
        norm.startsWith('INSERT INTO booking_status_history') ||
        norm.startsWith('SELECT current_cartons')
      ) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }

      if (
        norm.includes('FROM bookings') &&
        norm.includes('WHERE upper(code) = upper($1) FOR UPDATE')
      ) {
        const code = String(params[0] ?? '').toUpperCase();
        const found = Array.from(bookings.values()).find((b) => b.code === code);
        return {
          rows: (found ? [found] : []) as unknown as T[],
          rowCount: found ? 1 : 0,
        } as QueryResult<T>;
      }

      if (norm.startsWith('INSERT INTO payments')) {
        return { rows: [{ id: 'pay-new' }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }

      if (norm.startsWith('SELECT id, booking_id, status FROM payments')) {
        return { rows: [] as unknown as T[], rowCount: 0 } as QueryResult<T>;
      }

      if (norm.startsWith('UPDATE bookings SET paid_amount =')) {
        const [newPaid, nextPayStatus, nextBookingStatus, , bookingId] = params as [
          number,
          'UNPAID' | 'PARTIAL' | 'PAID',
          'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED',
          boolean,
          string,
        ];
        const b = bookings.get(bookingId)!;
        b.paid_amount = Number(newPaid);
        b.payment_status = nextPayStatus;
        b.status = nextBookingStatus;
        return { rows: [b] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }

      if (norm.startsWith("UPDATE bookings SET status = 'CHECKED_IN'")) {
        const [bookingId] = params as [string];
        const b = bookings.get(bookingId)!;
        b.status = 'CHECKED_IN';
        b.version += 1;
        return { rows: [b] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }

      if (norm.startsWith('UPDATE bookings SET status = $1')) {
        const [status, , bookingId] = params as [
          'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED',
          boolean,
          string,
        ];
        const b = bookings.get(bookingId)!;
        b.status = status;
        b.version += 1;
        return { rows: [b] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }

      if (norm.startsWith('UPDATE bookings SET referee_name = $1')) {
        const [refereeName, bookingId] = params as [string | null, string];
        const b = bookings.get(bookingId)!;
        b.referee_name = refereeName;
        b.referee_assigned_at = refereeName ? new Date() : null;
        b.version += 1;
        return { rows: [b] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }

      if (norm.includes('FROM bookings WHERE field_id = 1 AND status IN')) {
        const rows = Array.from(bookings.values()).filter((b) => b.status !== 'CANCELLED');
        return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
      }

      if (norm.includes('FROM field_maintenance_logs m')) {
        return { rows: maintLogs as unknown as T[], rowCount: maintLogs.length } as QueryResult<T>;
      }

      if (norm.startsWith('INSERT INTO field_maintenance_logs')) {
        const [performedAt, hoursAtMaintenance, notes] = params as [string, number, string | null];
        const rec = {
          id: `maint-${maintLogs.length + 1}`,
          performed_at: new Date(performedAt),
          hours_at_maintenance: Number(hoursAtMaintenance),
          notes,
          performed_by_name: 'Owner SOB.7',
          created_at: new Date(performedAt),
        };
        maintLogs.unshift(rec);
        return { rows: [rec] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }

      throw new Error(`Unhandled query in test mock: ${norm}`);
    };

    const client = {
      query,
      release: () => undefined,
    } as unknown as PoolClient;

    const pool = {
      connect: async () => client,
      query,
    } as unknown as Pool;

    return { bookings, maintLogs, pool };
  }

  it('menyimpan nama wasit saat checkInBooking, settleCashAndCheckIn, dan updateBookingReferee', async () => {
    const state = createMockPool();

    const invalidRef = await checkInBooking(adminUser, 'WST111', {}, state.pool, 'A');
    expect(invalidRef).toMatchObject({ ok: false, status: 400 });

    const checkedIn = await checkInBooking(adminUser, 'WST111', {}, state.pool, '  Pak   Budi ');
    expect(checkedIn.ok).toBe(true);
    if (!checkedIn.ok) return;
    expect(checkedIn.data.status).toBe('CHECKED_IN');
    expect(checkedIn.data.refereeName).toBe('Pak Budi');

    const settled = await settleCashAndCheckIn(
      adminUser,
      'WST222',
      400_000,
      {},
      state.pool,
      'cash',
      'Wasit Ahmad',
    );
    expect(settled.ok).toBe(true);
    if (!settled.ok) return;
    expect(settled.data.status).toBe('CHECKED_IN');
    expect(settled.data.paymentStatus).toBe('PAID');
    expect(settled.data.refereeName).toBe('Wasit Ahmad');

    const updatedRef = await updateBookingReferee(
      adminUser,
      'WST222',
      'Wasit Hendra',
      {},
      state.pool,
    );
    expect(updatedRef.ok).toBe(true);
    if (!updatedRef.ok) return;
    expect(updatedRef.data.refereeName).toBe('Wasit Hendra');

    const overviewRes = await getFieldAndRefereeOverview(ownerUser, {
      pool: state.pool,
      now: new Date('2026-12-04T12:00:00Z'),
    });
    expect(overviewRes.ok).toBe(true);
    if (!overviewRes.ok) return;
    expect(overviewRes.data.fieldMaintenance.cycleHours).toBe(4);
    expect(overviewRes.data.referees.map((r) => r.refereeName)).toEqual([
      'Pak Budi',
      'Wasit Hendra',
    ]);
  });

  it('mengizinkan Admin dan Owner mencatat pemeliharaan lapangan & menolak Customer', async () => {
    const state = createMockPool();
    await checkInBooking(adminUser, 'WST111', {}, state.pool, 'Pak Budi');

    const denied = await recordFieldMaintenance(customerUser, { notes: 'Tes' }, {}, state.pool);
    expect(denied).toMatchObject({ ok: false, status: 403 });

    const recorded = await recordFieldMaintenance(
      ownerUser,
      { notes: 'Pembersihan rumput sintetis berkala' },
      {},
      state.pool,
      new Date('2026-12-04T12:00:00Z'),
    );
    expect(recorded.ok).toBe(true);
    if (!recorded.ok) return;
    // WST111 (2 jam CHECKED_IN) + WST222 (2 jam CONFIRMED yang waktunya sudah lewat sebelum 12:00Z) = 4 jam
    expect(recorded.data.log.hoursAtMaintenance).toBe(4);
    expect(recorded.data.overview.fieldMaintenance.cycleHours).toBe(0);
    expect(recorded.data.overview.fieldMaintenance.status).toBe('NORMAL');
  });
});

describe('UI Input Wasit & Panel Pemeliharaan Admin + Owner', () => {
  const sampleOverview: FieldAndRefereeOverview = {
    todayDate: '2026-12-04',
    currentMonth: '2026-12',
    fromDate: '2026-12-01',
    toDate: '2026-12-04',
    fieldMaintenance: {
      status: 'DUE_SOON',
      statusLabel: 'Perlu Pemeliharaan (75–100 Jam)',
      statusDescription: 'Pemakaian lapangan memasuki rentang 75–100 jam (78 jam).',
      minThresholdHours: 75,
      maxThresholdHours: 100,
      progressToMaxPercent: 78,
      remainingToMinHours: 0,
      remainingToMaxHours: 22,
      needsMaintenance: true,
      mustMaintenance: false,
      cycleHours: 78,
      cycleMatchCount: 39,
      todayUsedHours: 4,
      todayScheduledHours: 2,
      todayTotalBookedHours: 6,
      monthUsedHours: 78,
      totalLifetimeUsedHours: 150,
      lastMaintenance: null,
      logs: [],
    },
    dailyUsage: [
      {
        date: '2026-12-04',
        dayLabel: 'Jum, 04 Des',
        playedHours: 4,
        scheduledHours: 2,
        totalBookedHours: 6,
        matchCount: 3,
        playedMatchCount: 2,
      },
    ],
    referees: [
      {
        key: 'pak budi',
        refereeName: 'Pak Budi',
        todayHours: 4,
        todayMatches: 2,
        monthHours: 18,
        monthMatches: 9,
        periodHours: 12,
        periodMatches: 6,
        totalHours: 26,
        totalMatches: 13,
        lastMatchAt: '2026-12-04T09:00:00Z',
        matches: [
          {
            bookingId: 'b-1',
            bookingCode: 'MTC001',
            customerName: 'Tim Garuda',
            startAt: '2026-12-04T07:00:00Z',
            endAt: '2026-12-04T09:00:00Z',
            hours: 2,
            status: 'COMPLETED',
          },
        ],
      },
    ],
    knownReferees: ['Pak Budi', 'Wasit Ahmad'],
    refereeSummary: {
      totalReferees: 1,
      totalHoursAllTime: 26,
      totalMatchesAllTime: 13,
      todayHours: 4,
      todayMatches: 2,
      monthHours: 18,
      monthMatches: 9,
      periodHours: 12,
      periodMatches: 6,
      unassignedCount: 0,
    },
    unassignedBookings: [],
  };

  it('menampilkan menu Pemeliharaan Lapangan dan Jam Kerja Wasit terpisah di sidebar Admin dan Owner tanpa mengganggu isolasi role', () => {
    const qc = new QueryClient();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          generatedAt: '2026-12-04T08:00:00Z',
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
          checkedInBookings: [],
        }),
      }),
    );

    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <AdminSidebar userRole="admin" />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('link', { name: /Pemeliharaan Lapangan/i })).toHaveAttribute(
      'href',
      '/admin/pemeliharaan',
    );
    expect(screen.getByRole('link', { name: /Jam Kerja Wasit/i })).toHaveAttribute(
      'href',
      '/admin/wasit',
    );

    rerender(
      <QueryClientProvider client={qc}>
        <AdminSidebar userRole="owner" />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('link', { name: /Pemeliharaan Lapangan/i })).toHaveAttribute(
      'href',
      '/admin/pemeliharaan',
    );
    expect(screen.getByRole('link', { name: /Jam Kerja Wasit/i })).toHaveAttribute(
      'href',
      '/admin/wasit',
    );
  });

  it('mengirimkan Nama Wasit dari modal Loket Check-in dan Panel Detail Booking', async () => {
    const sampleBooking: AdminBookingItem = {
      id: 'bk-ref-1',
      code: 'CHK900',
      status: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
      source: 'online',
      userId: 'u-1',
      customerName: 'Tim Rajawali',
      customerPhone: '+6281299990001',
      startAt: '2026-12-04T09:00:00Z',
      endAt: '2026-12-04T11:00:00Z',
      totalAmount: 600_000,
      paidAmount: 200_000,
      remainingAmount: 400_000,
      plannedPayAmount: 200_000,
      expiresAt: null,
      needsAdminReview: false,
      reviewNote: null,
      policyVersion: 'v1',
      createdAt: '2026-12-04T07:00:00Z',
    };

    const settleSpy = vi.spyOn(adminActions, 'settleAndCheckInAction').mockResolvedValue({
      ok: true,
      bookingCode: 'CHK900',
      updatedBooking: {
        ...sampleBooking,
        status: 'CHECKED_IN',
        paidAmount: 600_000,
        remainingAmount: 0,
        paymentStatus: 'PAID',
        refereeName: 'Wasit Ahmad',
      },
      message: 'Pelunasan tunai dicatat dan booking CHK900 berhasil check-in (Wasit: Wasit Ahmad).',
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <QueryClientProvider client={qc}>
        <CheckinDeskPanel
          query=""
          bookings={[sampleBooking]}
          initialNotifications={null}
          refereeSuggestions={['Pak Budi', 'Wasit Ahmad']}
        />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Proses Pelunasan \/ Check-in/i }));
    fireEvent.change(screen.getByLabelText(/Nama Wasit yang Memimpin/i), {
      target: { value: 'Wasit Ahmad' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Catat Pembayaran .* & Check-in/i }));

    await waitFor(() => {
      expect(settleSpy).toHaveBeenCalledTimes(1);
    });
    const sentForm = settleSpy.mock.calls[0]?.[1];
    expect(sentForm?.get('refereeName')).toBe('Wasit Ahmad');

    unmount();

    const updateRefSpy = vi.spyOn(adminActions, 'updateBookingRefereeAction').mockResolvedValue({
      ok: true,
      bookingCode: 'CHK900',
      updatedBooking: { ...sampleBooking, refereeName: 'Pak Budi' },
      message: 'Wasit pertandingan CHK900 diperbarui menjadi Pak Budi.',
    });

    const detail: AdminBookingDetail = {
      booking: sampleBooking,
      payments: [],
      statusHistory: [],
      auditLogs: [],
      whatsappNumber: '6285284661686',
    };
    const overview: BookingPaymentOverview = {
      booking: { ...sampleBooking, minDpAmount: 180_000 },
      payments: [],
      activePendingPayment: null,
      whatsappNumber: '6285284661686',
    };

    render(
      <AdminBookingDetailPanel
        detail={detail}
        overviewForReceipt={overview}
        refereeSuggestions={['Pak Budi', 'Wasit Ahmad']}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Nama Wasit yang Memimpin/i), {
      target: { value: 'Pak Budi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Wasit' }));

    await waitFor(() => {
      expect(updateRefSpy).toHaveBeenCalledTimes(1);
    });
    expect(updateRefSpy.mock.calls[0]?.[1].get('refereeName')).toBe('Pak Budi');

    // Pilihan Tidak pakai wasit dari tombol cepat di form input wasit
    updateRefSpy.mockResolvedValueOnce({
      ok: true,
      bookingCode: 'CHK900',
      updatedBooking: { ...sampleBooking, refereeName: NO_REFEREE_VALUE },
      message: 'Booking CHK900 dicatat tidak memakai wasit.',
    });
    fireEvent.click(screen.getByRole('button', { name: /Tidak pakai wasit/i }));
    expect(
      screen.getByText(/booking tetap diproses tanpa mencatat jam kerja wasit/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Wasit' }));

    await waitFor(() => {
      expect(updateRefSpy).toHaveBeenCalledTimes(2);
    });
    expect(updateRefSpy.mock.calls[1]?.[1].get('refereeName')).toBe(NO_REFEREE_VALUE);
  });

  it('menampilkan widget pemakaian lapangan & wasit di dashboard Admin serta Owner, dan halaman pemeliharaan', async () => {
    const maintSpy = vi.spyOn(operationsActions, 'recordFieldMaintenanceAction').mockResolvedValue({
      ok: true,
      data: {
        log: {
          id: 'maint-99',
          performedAt: '2026-12-04T12:00:00Z',
          hoursAtMaintenance: 78,
          notes: 'Cek drainase',
          performedByName: 'Admin Kasir',
          createdAt: '2026-12-04T12:00:00Z',
        },
        overview: {
          ...sampleOverview,
          fieldMaintenance: {
            ...sampleOverview.fieldMaintenance,
            cycleHours: 0,
            status: 'NORMAL',
            statusLabel: 'Kondisi Aman (< 75 Jam)',
            needsMaintenance: false,
            progressToMaxPercent: 0,
          },
        },
      },
      message: 'Pemeliharaan lapangan berhasil dicatat.',
    });

    const summary: AdminDashboardSummary = {
      todayDate: '2026-12-04',
      metrics: {
        todayBookingCount: 1,
        nextBooking: null,
        unpaidRemainingTotal: 0,
        todayRevenueTotal: 600_000,
      },
      todayBookings: [],
      settlementWarnings: [],
    };

    const { unmount: unmountAdmin } = render(
      <AdminDashboardPanel
        summary={summary}
        operationsOverview={sampleOverview}
        refereeSuggestions={['Pak Budi']}
      />,
    );
    expect(screen.getByText('Perlu Pemeliharaan (75–100 Jam)')).toBeInTheDocument();
    expect(screen.getAllByText('Pak Budi').length).toBeGreaterThanOrEqual(1);
    unmountAdmin();

    const sampleReport: OperationalReportData = {
      period: { mode: 'daily', fromDate: '2026-12-04', toDate: '2026-12-04', label: 'Harian' },
      scope: getReportScopeForRole('owner')!,
      metrics: {
        totalBookings: 1,
        activeBookings: 1,
        confirmedBookings: 0,
        checkedInBookings: 1,
        completedBookings: 0,
        pendingPaymentBookings: 0,
        cancelledBookings: 0,
        expiredBookings: 0,
        noShowBookings: 0,
        bookedHours: 2,
        availableOperatingHours: 16,
        occupancyPercent: 12.5,
        totalBookingValue: 600_000,
        totalRevenue: 600_000,
        dpReceived: 200_000,
        settlementReceived: 400_000,
        onlineReceived: 200_000,
        cashReceived: 400_000,
        remainingReceivable: 0,
      },
      dailySeries: [],
      bookings: [],
      payments: [],
      referees: [{ refereeName: 'Pak Budi', matches: 1, hours: 2 }],
    };

    const { unmount: unmountOwner } = render(
      <OwnerBusinessDashboard
        monthlyReport={sampleReport}
        todayReport={sampleReport}
        operationsOverview={sampleOverview}
      />,
    );
    expect(screen.getByText('Perlu Pemeliharaan (75–100 Jam)')).toBeInTheDocument();
    const ownerExportLinks = screen.getAllByRole('link', { name: /Ekspor PDF/i });
    expect(ownerExportLinks.map((el) => el.getAttribute('href'))).toEqual([
      '/api/admin/operations/export?type=maintenance&from=2026-12-01&to=2026-12-04',
      '/api/admin/operations/export?type=referee&from=2026-12-01&to=2026-12-04',
    ]);
    unmountOwner();

    const { unmount: unmountMaint } = render(
      <FieldMaintenancePanel overview={sampleOverview} fromDate="2026-12-01" toDate="2026-12-04" />,
    );
    expect(screen.getByText('Pemakaian Lapangan Per Hari')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ekspor PDF/i })).toHaveAttribute(
      'href',
      '/api/admin/operations/export?type=maintenance&from=2026-12-01&to=2026-12-04',
    );

    fireEvent.click(screen.getByRole('button', { name: /Catat Pemeliharaan Selesai/i }));
    fireEvent.change(screen.getByLabelText(/Catatan Pemeliharaan/i), {
      target: { value: 'Cek drainase' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ya, Simpan Pemeliharaan' }));

    await waitFor(() => {
      expect(maintSpy).toHaveBeenCalledWith({ notes: 'Cek drainase' });
    });

    unmountMaint();

    render(
      <RefereeWorkloadPanel
        overview={sampleOverview}
        fromDate="2026-12-01"
        toDate="2026-12-04"
        todayDate="2026-12-04"
      />,
    );
    expect(screen.getByText('Rekap Jam Kerja & Upah Wasit')).toBeInTheDocument();
    expect(screen.getByText(/Tarif Rp\s*30\.000 \/ jam/i)).toBeInTheDocument();
    const periodSelect = screen.getByLabelText(/Periode Jam Kerja/i) as HTMLSelectElement;
    expect(periodSelect.value).toBe('range');
    expect(screen.getByLabelText(/Dari Tanggal/i)).toHaveValue('2026-12-01');
    expect(screen.getByLabelText(/Sampai Tanggal/i)).toHaveValue('2026-12-04');
    expect(screen.getByRole('button', { name: /Tampilkan/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Hari Ini \(2026-12-04\)/i })).toHaveAttribute(
      'href',
      '/admin/wasit?mode=daily&date=2026-12-04',
    );
    expect(screen.getByRole('link', { name: /Rekap 1 Bulan \(2026-12\)/i })).toHaveAttribute(
      'href',
      '/admin/wasit?mode=monthly&month=2026-12',
    );

    // Beralih dropdown ke Harian dan Bulanan (1 Bulan)
    fireEvent.change(periodSelect, { target: { value: 'daily' } });
    expect(screen.getByLabelText(/^Tanggal$/i)).toHaveValue('2026-12-04');
    fireEvent.change(periodSelect, { target: { value: 'monthly' } });
    expect(screen.getByLabelText(/^Bulan$/i)).toHaveValue('2026-12');

    const refPdfLink = screen.getByRole('link', { name: /Ekspor PDF/i });
    expect(refPdfLink).toHaveAttribute(
      'href',
      '/api/admin/operations/export?type=referee&from=2026-12-01&to=2026-12-04',
    );
    fireEvent.change(screen.getByPlaceholderText(/Cari nama wasit/i), {
      target: { value: 'Budi' },
    });
    expect(refPdfLink).toHaveAttribute(
      'href',
      '/api/admin/operations/export?type=referee&from=2026-12-01&to=2026-12-04&q=Budi',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lihat Laga' }));
    expect(screen.getByText('MTC001')).toBeInTheDocument();
    expect(screen.getAllByText(/Rp\s*60\.000/).length).toBeGreaterThanOrEqual(1);

    // Filter harian menampilkan total jam & upah sesuai hari itu saja (mis. 1 jam -> Rp 30.000, bukan 26 jam all-time)
    cleanup();
    const dailyOnlyOneHourOverview: FieldAndRefereeOverview = {
      ...sampleOverview,
      fromDate: '2026-12-04',
      toDate: '2026-12-04',
      refereeSummary: {
        ...sampleOverview.refereeSummary,
        todayHours: 1,
        todayMatches: 1,
        todayFee: 30_000,
        periodHours: 1,
        periodMatches: 1,
        periodFee: 30_000,
        totalHoursAllTime: 26,
        totalMatchesAllTime: 13,
        totalFeeAllTime: 780_000,
      },
      referees: [
        {
          ...sampleOverview.referees[0]!,
          todayHours: 1,
          todayMatches: 1,
          todayFee: 30_000,
          periodHours: 1,
          periodMatches: 1,
          periodFee: 30_000,
          totalHours: 26,
          totalMatches: 13,
          totalFee: 780_000,
        },
      ],
    };
    render(
      <RefereeWorkloadPanel
        overview={dailyOnlyOneHourOverview}
        fromDate="2026-12-04"
        toDate="2026-12-04"
        todayDate="2026-12-04"
        periodMode="daily"
        selectedDate="2026-12-04"
      />,
    );
    expect(screen.getByTestId('referee-period-badge')).toHaveTextContent(
      'Filter Harian (Hari Ini): 2026-12-04',
    );
    expect(screen.getByTestId('referee-kpi-hours')).toHaveTextContent('1 jam');
    expect(screen.getByTestId('referee-kpi-fee')).toHaveTextContent(/Rp\s*30\.000/);
    expect(screen.getByTestId('referee-total-row')).toHaveTextContent('1 jam');
    expect(screen.getByTestId('referee-total-row')).toHaveTextContent(/Rp\s*30\.000/);
    expect(screen.queryByText(/26 jam/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/780\.000/)).not.toBeInTheDocument();
  });

  it('menyediakan tombol Tidak Pakai Wasit di daftar booking belum diisi wasit pada panel Wasit', async () => {
    const updateRefSpy = vi.spyOn(adminActions, 'updateBookingRefereeAction').mockResolvedValue({
      ok: true,
      bookingCode: 'NOWST01',
      updatedBooking: undefined,
      message: 'Booking NOWST01 dicatat tidak memakai wasit.',
    });

    const overviewWithUnassigned: FieldAndRefereeOverview = {
      ...sampleOverview,
      refereeSummary: {
        ...sampleOverview.refereeSummary,
        unassignedCount: 1,
      },
      unassignedBookings: [
        {
          bookingId: 'b-nowst-1',
          bookingCode: 'NOWST01',
          customerName: 'Tim Bawa Wasit Sendiri',
          startAt: '2026-12-04T02:00:00Z',
          endAt: '2026-12-04T04:00:00Z',
          hours: 2,
          status: 'CHECKED_IN',
        },
      ],
    };

    render(
      <RefereeWorkloadPanel
        overview={overviewWithUnassigned}
        fromDate="2026-12-01"
        toDate="2026-12-04"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Tidak Pakai Wasit' }));
    await waitFor(() => {
      expect(updateRefSpy).toHaveBeenCalledTimes(1);
    });
    expect(updateRefSpy.mock.calls[0]?.[1].get('bookingCode')).toBe('NOWST01');
    expect(updateRefSpy.mock.calls[0]?.[1].get('refereeName')).toBe(NO_REFEREE_VALUE);
  });

  it('menghasilkan ekspor PDF Pemeliharaan Lapangan dan Jam Kerja Wasit dengan xref valid & tata letak rapi', () => {
    function assertValidPdfXref(pdfBuf: Buffer): string {
      const pdfText = pdfBuf.toString('latin1');
      expect(pdfText.startsWith('%PDF-1.4\n')).toBe(true);
      expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true);

      const startxrefMatch = /startxref\n(\d+)\n%%EOF/.exec(pdfText);
      expect(startxrefMatch).not.toBeNull();
      const xrefOffset = Number(startxrefMatch![1]);
      expect(pdfText.slice(xrefOffset, xrefOffset + 4)).toBe('xref');

      const xrefSection = pdfText.slice(xrefOffset);
      const entryLines = xrefSection.split('\n').filter((line) => /^\d{10} 00000 n /.test(line));
      expect(entryLines.length).toBeGreaterThanOrEqual(7);
      entryLines.forEach((line, idx) => {
        const objOffset = Number(line.slice(0, 10));
        expect(pdfText.startsWith(`${idx + 1} 0 obj\n`, objOffset)).toBe(true);
      });

      return pdfText;
    }

    const richOverview: FieldAndRefereeOverview = {
      ...sampleOverview,
      dailyUsage: Array.from({ length: 24 }, (_, idx) => ({
        date: `2026-12-${String((idx % 28) + 1).padStart(2, '0')}`,
        dayLabel: `Hari ke-${idx + 1}`,
        playedHours: 3,
        scheduledHours: 1,
        totalBookedHours: 4,
        matchCount: 2,
        playedMatchCount: 1,
      })),
      fieldMaintenance: {
        ...sampleOverview.fieldMaintenance,
        logs: [
          {
            id: 'log-1',
            performedAt: '2026-11-25T05:00:00Z',
            hoursAtMaintenance: 82,
            notes: 'Perawatan rumput & isi ulang rubber infill',
            performedByName: 'Owner SOB.7',
            createdAt: '2026-11-25T05:00:00Z',
          },
        ],
      },
      unassignedBookings: [
        {
          bookingId: 'b-miss-1',
          bookingCode: 'MISS01',
          customerName: 'Tim Tanpa Wasit',
          startAt: '2026-12-04T02:00:00Z',
          endAt: '2026-12-04T04:00:00Z',
          hours: 2,
          status: 'CHECKED_IN',
        },
      ],
    };

    const maintOwnerPdf = buildFieldMaintenancePdf(richOverview, {
      exportedByRole: 'owner',
      now: new Date('2026-12-04T12:00:00Z'),
    });
    const maintText = assertValidPdfXref(maintOwnerPdf);
    expect(maintText).toContain('LAPORAN PEMAKAIAN & PEMELIHARAAN LAPANGAN');
    expect(maintText).toContain('Pemilik \\(Owner\\)');
    expect(maintText).toContain('78 / 100 Jam');
    expect(maintText).toContain('Perawatan rumput & isi ulang rubber infill');
    expect(maintText).toContain('Halaman 1 dari');
    expect(maintText).toContain('Halaman 2 dari');
    expect(maintText).toContain('\\(Lanjutan\\)');

    const refAdminPdf = buildRefereeWorkloadPdf(richOverview, {
      exportedByRole: 'admin',
      now: new Date('2026-12-04T12:00:00Z'),
    });
    const refText = assertValidPdfXref(refAdminPdf);
    expect(refText).toContain('LAPORAN REKAP JAM KERJA WASIT');
    expect(refText).toContain('Admin / Kasir');
    expect(refText).toContain('30.000/jam');
    expect(refText).toContain('Total Upah');
    expect(refText).toContain('Pak Budi');
    expect(refText).toContain('MTC001');
    expect(refText).toContain('MISS01');

    const refFilteredPdf = buildRefereeWorkloadPdf(richOverview, {
      exportedByRole: 'owner',
      q: 'TidakAda',
      now: new Date('2026-12-04T12:00:00Z'),
    });
    const filteredText = assertValidPdfXref(refFilteredPdf);
    expect(filteredText).toContain('Filter: TidakAda');
    expect(filteredText).not.toContain('Pak Budi');
  });
});
