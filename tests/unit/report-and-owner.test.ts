import { inflateRawSync } from 'node:zlib';
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import type { AuthUser } from '@/modules/auth/session';
import {
  changeStaffPasswordByOwner,
  createStaffAccount,
  listStaffAccounts,
  updateStaffRole,
  updateStaffStatus,
} from '@/modules/admin/staff-service';
import { REPORT_ROLE_SCOPES, getReportScopeForRole } from '@/modules/report/config';
import { buildReportCsv, buildReportPdf, buildReportXlsx } from '@/modules/report/export';
import { getOperationalReport } from '@/modules/report/service';

const customerUser: AuthUser = {
  id: 'cust-1',
  phone: '+6281200000001',
  name: 'Pelanggan Satu',
  address: null,
  role: 'customer',
  mustChangePassword: false,
  status: 'ACTIVE',
};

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
  id: '00000000-0000-4000-8000-000000000001',
  phone: '+6281100000001',
  name: 'Owner SOB.7',
  address: null,
  role: 'owner',
  mustChangePassword: false,
  status: 'ACTIVE',
};

function createReportMockPool() {
  const queries: string[] = [];

  const query = async <T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
  ): Promise<QueryResult<T>> => {
    const norm = sql.replace(/\s+/g, ' ').trim();
    queries.push(norm);

    if (
      norm === 'BEGIN READ ONLY' ||
      norm === 'COMMIT' ||
      norm === 'ROLLBACK' ||
      norm.startsWith("SELECT set_config('app.current_user_id'")
    ) {
      return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
    }

    if (norm.includes('FROM operating_hours')) {
      return {
        rows: Array.from({ length: 7 }, (_, day_of_week) => ({
          day_of_week,
          open_time: '07:00:00',
          close_time: '23:00:00', // 16 jam/hari
          is_open: true,
        })) as unknown as T[],
        rowCount: 7,
      } as QueryResult<T>;
    }

    if (norm.includes('FROM blackouts')) {
      // 2 jam blackout pada tanggal 2026-12-01 (12:00-14:00 WIB) -> sisa kapasitas = 14 jam
      return {
        rows: [
          {
            start_at: new Date('2026-12-01T05:00:00Z'),
            end_at: new Date('2026-12-01T07:00:00Z'),
          },
        ] as unknown as T[],
        rowCount: 1,
      } as QueryResult<T>;
    }

    if (norm.includes('FROM bookings')) {
      return {
        rows: [
          {
            id: 'b1',
            code: 'BOOK11',
            status: 'COMPLETED',
            payment_status: 'PAID',
            source: 'online',
            customer_name: 'Tim Garuda',
            customer_phone: '+6281234567890',
            // 2026-12-01 08:00-10:00 WIB (2 jam)
            time_range: '[2026-12-01T01:00:00Z, 2026-12-01T03:00:00Z)',
            total_amount: 600_000,
            paid_amount: 600_000,
          },
          {
            id: 'b2',
            code: 'BOOK22',
            status: 'CONFIRMED',
            payment_status: 'PARTIAL',
            source: 'offline',
            customer_name: '=Tim Formula', // Uji sanitasi CSV
            customer_phone: '+6281398765432',
            // 2026-12-01 16:00-17:00 WIB (1 jam) -> total jam terisi = 3 dari 14 (21.4%)
            time_range: '[2026-12-01T09:00:00Z, 2026-12-01T10:00:00Z)',
            total_amount: 400_000,
            paid_amount: 150_000, // Sisa tagihan = 250_000
          },
          {
            id: 'b3',
            code: 'BOOK33',
            status: 'CANCELLED',
            payment_status: 'PARTIAL',
            source: 'online',
            customer_name: 'Tim Batal',
            customer_phone: '+6281411112222',
            // 2026-12-01 19:00-20:00 WIB -> CANCELLED tidak masuk sisa tagihan & jam okupansi
            time_range: '[2026-12-01T12:00:00Z, 2026-12-01T13:00:00Z)',
            total_amount: 350_000,
            paid_amount: 100_000,
          },
        ] as unknown as T[],
        rowCount: 3,
      } as QueryResult<T>;
    }

    if (norm.includes('FROM payments p')) {
      return {
        rows: [
          {
            id: 'p1',
            booking_code: 'BOOK11',
            customer_name: 'Tim Garuda',
            type: 'DP',
            method: 'online',
            provider: 'midtrans',
            amount: 200_000,
            status: 'PAID',
            paid_at: new Date('2026-12-01T01:05:00Z'),
            received_by_name: null,
          },
          {
            id: 'p2',
            booking_code: 'BOOK11',
            customer_name: 'Tim Garuda',
            type: 'PELUNASAN',
            method: 'cash',
            provider: null,
            amount: 400_000,
            status: 'PAID',
            paid_at: new Date('2026-12-01T01:30:00Z'),
            received_by_name: 'Admin Kasir',
          },
          {
            id: 'p3',
            booking_code: 'BOOK22',
            customer_name: '=Tim Formula',
            type: 'DP',
            method: 'cash',
            provider: null,
            amount: 150_000,
            status: 'PAID',
            paid_at: new Date('2026-12-01T08:00:00Z'),
            received_by_name: 'Admin Kasir',
          },
        ] as unknown as T[],
        rowCount: 3,
      } as QueryResult<T>;
    }

    if (norm.includes('FROM canteen_items')) {
      return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
    }
    if (norm.includes('FROM canteen_stock_movements')) {
      return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
    }
    if (norm.includes('FROM canteen_sales')) {
      return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
    }
    if (norm.includes('FROM canteen_sale_items')) {
      return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
    }

    throw new Error(`Unexpected SQL in report mock pool: ${norm}`);
  };

  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;
  return { pool, queries };
}

function readZipEntriesFromBuffer(zipBuf: Buffer): Record<string, string> {
  // Parse ZIP End-of-Central-Directory + Central Directory untuk memverifikasi XLSX riil
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= 0; i -= 1) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('EOCD tidak ditemukan di ZIP');
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  let cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  const files: Record<string, string> = {};

  for (let idx = 0; idx < totalEntries; idx += 1) {
    expect(zipBuf.readUInt32LE(cdOffset)).toBe(0x02014b50);
    const compressedSize = zipBuf.readUInt32LE(cdOffset + 20);
    const nameLen = zipBuf.readUInt16LE(cdOffset + 28);
    const extraLen = zipBuf.readUInt16LE(cdOffset + 30);
    const commentLen = zipBuf.readUInt16LE(cdOffset + 32);
    const localOffset = zipBuf.readUInt32LE(cdOffset + 42);
    const fileName = zipBuf.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString('utf8');

    const localNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compressedSlice = zipBuf.subarray(dataStart, dataStart + compressedSize);
    files[fileName] = inflateRawSync(compressedSlice).toString('utf8');

    cdOffset += 46 + nameLen + extraLen + commentLen;
  }

  return files;
}

describe('Phase 8 Operational Report, Scopes & Export', () => {
  const originalAdminScope = { ...REPORT_ROLE_SCOPES.admin };

  afterEach(() => {
    REPORT_ROLE_SCOPES.admin = { ...originalAdminScope };
  });

  it('allows admin and owner to access reports using BEGIN READ ONLY and rejects customer (403)', async () => {
    const denyCustomer = await getOperationalReport(customerUser, {
      mode: 'daily',
      date: '2026-12-01',
    });
    expect(denyCustomer).toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });
    expect(getReportScopeForRole('customer')).toBeNull();

    const adminMock = createReportMockPool();
    const adminRes = await getOperationalReport(
      adminUser,
      { mode: 'daily', date: '2026-12-01' },
      { pool: adminMock.pool, now: new Date('2026-12-01T10:00:00Z') },
    );
    expect(adminRes.ok).toBe(true);
    expect(adminMock.queries[0]).toBe('BEGIN READ ONLY');

    const ownerMock = createReportMockPool();
    const ownerRes = await getOperationalReport(
      ownerUser,
      { mode: 'daily', date: '2026-12-01' },
      { pool: ownerMock.pool, now: new Date('2026-12-01T10:00:00Z') },
    );
    expect(ownerRes.ok).toBe(true);
  });

  it('computes exact metrics (DP, pelunasan, sisa tagihan, online vs cash, occupancy)', async () => {
    const { pool } = createReportMockPool();
    const res = await getOperationalReport(
      ownerUser,
      { mode: 'daily', date: '2026-12-01' },
      { pool, now: new Date('2026-12-01T10:00:00Z') },
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const { metrics } = res.data;
    // b3 (CANCELLED) otomatis tidak dimasukkan ke laporan
    expect(metrics.totalBookings).toBe(2);
    expect(metrics.activeBookings).toBe(2);
    expect(metrics.confirmedBookings).toBe(1);
    expect(metrics.checkedInBookings).toBe(0);
    expect(metrics.completedBookings).toBe(1);
    expect(metrics.pendingPaymentBookings).toBe(0);
    expect(metrics.cancelledBookings).toBe(0);

    // b1 sudah lunas (DP 200k + Pelunasan 400k), sehingga DP aktif berkurang menjadi hanya DP b2 (150k)
    // Total Pendapatan Diterima tetap 200k + 400k + 150k = 750k
    expect(metrics.dpReceived).toBe(150_000);
    expect(metrics.dpSamePeriodReceived).toBe(150_000);
    expect(metrics.dpOtherPeriodReceived).toBe(0);
    expect(metrics.settlementReceived).toBe(400_000);
    expect(metrics.totalRevenue).toBe(750_000);
    expect(metrics.onlineReceived).toBe(200_000);
    expect(metrics.cashReceived).toBe(550_000);
    expect(metrics.remainingReceivable).toBe(250_000);
  });

  it('respects configurable role scopes from a single REPORT_ROLE_SCOPES config', async () => {
    REPORT_ROLE_SCOPES.admin.canViewCustomerPhone = false;
    REPORT_ROLE_SCOPES.admin.canViewPaymentBreakdown = false;
    REPORT_ROLE_SCOPES.admin.canExport = false;

    const { pool } = createReportMockPool();
    const res = await getOperationalReport(
      adminUser,
      { mode: 'daily', date: '2026-12-01' },
      { pool, now: new Date('2026-12-01T10:00:00Z') },
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.scope.canExport).toBe(false);
    expect(res.data.payments).toHaveLength(0);
    expect(res.data.bookings[0]?.customerPhone).toContain('****');
  });

  it('exports accurate UTF-8 CSV (formula-safe) and valid multi-sheet XLSX archive', async () => {
    const { pool } = createReportMockPool();
    const res = await getOperationalReport(
      ownerUser,
      { mode: 'daily', date: '2026-12-01' },
      { pool, now: new Date('2026-12-01T10:00:00Z') },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const csv = buildReportCsv(res.data);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('BOOK11');
    expect(csv).toContain('BOOK22');
    expect(csv).toContain("'=Tim Formula");
    expect(csv).toContain('750000');
    expect(csv).toContain('250000');

    const xlsx = buildReportXlsx(res.data);
    const files = readZipEntriesFromBuffer(xlsx);
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining([
        '[Content_Types].xml',
        '_rels/.rels',
        'xl/workbook.xml',
        'xl/worksheets/sheet1.xml',
        'xl/worksheets/sheet2.xml',
        'xl/worksheets/sheet3.xml',
      ]),
    );
    expect(files['xl/workbook.xml']).toContain('Ringkasan');
    expect(files['xl/workbook.xml']).toContain('Rincian Booking');
    expect(files['xl/workbook.xml']).toContain('Rincian Pembayaran');
    expect(files['xl/worksheets/sheet1.xml']).toContain('<v>750000</v>');
    expect(files['xl/worksheets/sheet2.xml']).toContain('BOOK11');
    expect(files['xl/worksheets/sheet3.xml']).toContain('PELUNASAN');
  });

  it('menghasilkan ekspor PDF (.pdf) A4 yang valid secara struktur xref dan memuat isi laporan lengkap beserta paginasi', async () => {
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

    const { pool } = createReportMockPool();
    const res = await getOperationalReport(
      ownerUser,
      { mode: 'daily', date: '2026-12-01' },
      { pool, now: new Date('2026-12-01T10:00:00Z') },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const ownerPdf = buildReportPdf(res.data, {
      exportedByRole: 'owner',
      now: new Date('2026-12-01T10:00:00Z'),
    });
    const ownerPdfText = assertValidPdfXref(ownerPdf);
    expect(ownerPdfText).toContain('LAPORAN BISNIS & PERKEMBANGAN OMZET');
    expect(ownerPdfText).toContain('750.000');
    expect(ownerPdfText).toContain('TOTAL GABUNGAN');
    expect(ownerPdfText).toContain('BOOK11');
    expect(ownerPdfText).toContain('BOOK22');
    expect(ownerPdfText).toContain('Pelunasan');
    expect(ownerPdfText).toContain('Admin Kasir');

    // Filter bookingFilter='unpaid' menyaring rincian booking PDF agar sesuai tabel di layar
    const adminFilteredPdf = buildReportPdf(res.data, {
      exportedByRole: 'admin',
      bookingFilter: 'unpaid',
    });
    const adminFilteredText = assertValidPdfXref(adminFilteredPdf);
    expect(adminFilteredText).toContain('LAPORAN OPERASIONAL & KEUANGAN');
    expect(adminFilteredText).toContain('Filter: Belum Lunas / DP');
    expect(adminFilteredText).toContain('BOOK22');

    // Uji multi-halaman ketika daftar booking & pembayaran melebihi 1 halaman
    const largeReport = {
      ...res.data,
      bookings: Array.from({ length: 30 }, (_, idx) => ({
        ...res.data.bookings[0]!,
        id: `b-many-${idx}`,
        code: `SOB${100 + idx}`,
      })),
      payments: Array.from({ length: 28 }, (_, idx) => ({
        ...res.data.payments[0]!,
        id: `p-many-${idx}`,
        bookingCode: `SOB${100 + idx}`,
      })),
    };
    const multiPagePdf = buildReportPdf(largeReport, { exportedByRole: 'admin' });
    const multiPageText = assertValidPdfXref(multiPagePdf);
    expect(multiPageText).toContain('Halaman 1 dari');
    expect(multiPageText).toContain('Halaman 2 dari');
    expect(multiPageText).toContain('\\(Lanjutan\\)');
  });

  it('includes CHECKED_IN, COMPLETED, and PENDING_PAYMENT bookings in report rows and status metrics', async () => {
    const queries: string[] = [];
    const query = async <T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
    ): Promise<QueryResult<T>> => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      queries.push(norm);
      if (
        norm === 'BEGIN READ ONLY' ||
        norm === 'COMMIT' ||
        norm === 'ROLLBACK' ||
        norm.startsWith("SELECT set_config('app.current_user_id'") ||
        norm.includes('FROM blackouts')
      ) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      if (norm.includes('FROM operating_hours')) {
        return {
          rows: [
            { day_of_week: 2, open_time: '07:00:00', close_time: '23:00:00', is_open: true },
          ] as unknown as T[],
          rowCount: 1,
        } as QueryResult<T>;
      }
      if (norm.includes('FROM bookings')) {
        return {
          rows: [
            {
              id: 'b-ci',
              code: 'CHK111',
              status: 'CHECKED_IN',
              payment_status: 'PAID',
              source: 'offline',
              customer_name: 'Tim Check-in',
              customer_phone: '+6281200001111',
              time_range: '[2026-12-01T02:00:00Z, 2026-12-01T03:00:00Z)',
              total_amount: 300_000,
              paid_amount: 300_000,
            },
            {
              id: 'b-comp',
              code: 'CMP222',
              status: 'COMPLETED',
              payment_status: 'PAID',
              source: 'online',
              customer_name: 'Tim Selesai',
              customer_phone: '+6281200002222',
              time_range: '[2026-12-01T04:00:00Z, 2026-12-01T05:00:00Z)',
              total_amount: 300_000,
              paid_amount: 300_000,
            },
            {
              id: 'b-pend',
              code: 'PND333',
              status: 'PENDING_PAYMENT',
              payment_status: 'UNPAID',
              source: 'online',
              customer_name: 'Tim Menunggu',
              customer_phone: '+6281200003333',
              time_range: '[2026-12-01T06:00:00Z, 2026-12-01T07:00:00Z)',
              total_amount: 300_000,
              paid_amount: 0,
            },
          ] as unknown as T[],
          rowCount: 3,
        } as QueryResult<T>;
      }
      if (norm.includes('FROM payments p')) {
        return {
          rows: [
            {
              id: 'pay-qris',
              booking_code: 'CHK111',
              customer_name: 'Tim Check-in',
              type: 'PELUNASAN',
              method: 'online',
              provider: 'qris_kasir',
              amount: 300_000,
              status: 'PAID',
              paid_at: new Date('2026-12-01T02:00:00Z'),
              received_by_name: 'Admin Kasir',
            },
          ] as unknown as T[],
          rowCount: 1,
        } as QueryResult<T>;
      }
      if (norm.includes('FROM canteen_items') || norm.includes('FROM canteen_stock_movements') || norm.includes('FROM canteen_sales') || norm.includes('FROM canteen_sale_items')) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      throw new Error(`Unexpected SQL: ${norm}`);
    };
    const pool = {
      connect: vi.fn().mockResolvedValue({ query, release: vi.fn() }),
    } as unknown as Pool;

    const res = await getOperationalReport(
      ownerUser,
      { mode: 'daily', date: '2026-12-01' },
      { pool, now: new Date('2026-12-01T10:00:00Z') },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.bookings.map((b) => [b.code, b.status])).toEqual([
      ['CHK111', 'CHECKED_IN'],
      ['CMP222', 'COMPLETED'],
      ['PND333', 'PENDING_PAYMENT'],
    ]);
    expect(res.data.metrics.checkedInBookings).toBe(1);
    expect(res.data.metrics.completedBookings).toBe(1);
    expect(res.data.metrics.pendingPaymentBookings).toBe(1);

    const bookingsSql = queries.find((q) => q.includes('FROM bookings')) ?? '';
    expect(bookingsSql).toContain("status NOT IN ('CANCELLED', 'EXPIRED')");
  });

  it('memisahkan DP untuk jadwal hari selanjutnya, mengurangi DP saat pelunasan, membatasi sisa tagihan per hari, dan menghitung gabungan kantin 1 bulan', async () => {
    const query = async <T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
    ): Promise<QueryResult<T>> => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (
        norm === 'BEGIN READ ONLY' ||
        norm === 'COMMIT' ||
        norm === 'ROLLBACK' ||
        norm.startsWith("SELECT set_config('app.current_user_id'") ||
        norm.includes('FROM blackouts')
      ) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      if (norm.includes('FROM operating_hours')) {
        return {
          rows: Array.from({ length: 7 }, (_, day_of_week) => ({
            day_of_week,
            open_time: '07:00:00',
            close_time: '23:00:00',
            is_open: true,
          })) as unknown as T[],
          rowCount: 7,
        } as QueryResult<T>;
      }
      if (norm.includes('FROM bookings')) {
        return {
          rows: [
            {
              id: 'b-today-settled',
              code: 'TDY111',
              status: 'COMPLETED',
              payment_status: 'PAID',
              source: 'online',
              customer_name: 'Tim Lunas Hari Ini',
              customer_phone: '+6281200001111',
              time_range: '[2026-12-15T02:00:00Z, 2026-12-15T04:00:00Z)',
              total_amount: 600_000,
              paid_amount: 600_000,
            },
            {
              id: 'b-today-dp',
              code: 'TDY222',
              status: 'CONFIRMED',
              payment_status: 'PARTIAL',
              source: 'offline',
              customer_name: 'Tim DP Hari Ini',
              customer_phone: '+6281200002222',
              time_range: '[2026-12-15T08:00:00Z, 2026-12-15T09:00:00Z)',
              total_amount: 400_000,
              paid_amount: 100_000,
            },
            {
              id: 'b-stale-hold',
              code: 'EXP888',
              status: 'PENDING_PAYMENT',
              payment_status: 'UNPAID',
              source: 'online',
              customer_name: 'Tim Waktu Bayar Habis',
              customer_phone: '+6281200008888',
              time_range: '[2026-12-15T10:00:00Z, 2026-12-15T11:00:00Z)',
              total_amount: 500_000,
              paid_amount: 0,
              expires_at: new Date('2026-12-15T09:00:00Z'), // sudah lewat dari now=10:00Z
            },
          ] as unknown as T[],
          rowCount: 3,
        } as QueryResult<T>;
      }
      if (norm.includes('FROM payments p')) {
        return {
          rows: [
            // Customer TDY111 bayar DP 200k lalu melunasi 400k di hari yang sama -> DP tidak lagi dihitung sebagai DP aktif
            {
              id: 'pay-1',
              booking_code: 'TDY111',
              customer_name: 'Tim Lunas Hari Ini',
              booking_status: 'COMPLETED',
              booking_time_range: '[2026-12-15T02:00:00Z, 2026-12-15T04:00:00Z)',
              booking_total_amount: 600_000,
              booking_paid_amount: 600_000,
              booking_paid_by_period_end: 600_000,
              type: 'DP',
              method: 'online',
              provider: 'manual_transfer',
              amount: 200_000,
              status: 'PAID',
              paid_at: new Date('2026-12-15T01:00:00Z'),
              received_by_name: null,
            },
            {
              id: 'pay-2',
              booking_code: 'TDY111',
              customer_name: 'Tim Lunas Hari Ini',
              booking_status: 'COMPLETED',
              booking_time_range: '[2026-12-15T02:00:00Z, 2026-12-15T04:00:00Z)',
              booking_total_amount: 600_000,
              booking_paid_amount: 600_000,
              booking_paid_by_period_end: 600_000,
              type: 'PELUNASAN',
              method: 'cash',
              provider: null,
              amount: 400_000,
              status: 'PAID',
              paid_at: new Date('2026-12-15T02:00:00Z'),
              received_by_name: 'Admin Kasir',
            },
            // Customer TDY222 bayar DP 100k untuk hari ini -> sisa 300k
            {
              id: 'pay-3',
              booking_code: 'TDY222',
              customer_name: 'Tim DP Hari Ini',
              booking_status: 'CONFIRMED',
              booking_time_range: '[2026-12-15T08:00:00Z, 2026-12-15T09:00:00Z)',
              booking_total_amount: 400_000,
              booking_paid_amount: 100_000,
              booking_paid_by_period_end: 100_000,
              type: 'DP',
              method: 'cash',
              provider: null,
              amount: 100_000,
              status: 'PAID',
              paid_at: new Date('2026-12-15T03:00:00Z'),
              received_by_name: 'Admin Kasir',
            },
            // Customer FUT999 bayar DP 150k hari ini (15 Des) untuk jadwal 20 Des (hari selanjutnya!)
            {
              id: 'pay-4',
              booking_code: 'FUT999',
              customer_name: 'Tim Jadwal Besok',
              booking_status: 'CONFIRMED',
              booking_time_range: '[2026-12-20T08:00:00Z, 2026-12-20T09:00:00Z)',
              booking_total_amount: 500_000,
              booking_paid_amount: 150_000,
              booking_paid_by_period_end: 150_000,
              type: 'DP',
              method: 'online',
              provider: 'manual_transfer',
              amount: 150_000,
              status: 'PAID',
              paid_at: new Date('2026-12-15T04:00:00Z'),
              received_by_name: null,
            },
          ] as unknown as T[],
          rowCount: 4,
        } as QueryResult<T>;
      }
      if (norm.includes('FROM canteen_items')) {
        return {
          rows: [
            {
              id: 'c-1',
              name: 'Aqua 600ml',
              category: 'Minuman',
              unit: 'botol',
              unit_price: 5_000,
              current_stock: 20,
              min_stock: 5,
              is_active: true,
            },
          ] as unknown as T[],
          rowCount: 1,
        } as QueryResult<T>;
      }
      if (norm.includes('FROM canteen_stock_movements')) {
        return {
          rows: [{ item_id: 'c-1', stock_date: '2026-12-15', in_qty: 0, out_qty: 10 }] as unknown as T[],
          rowCount: 1,
        } as QueryResult<T>;
      }
      if (norm.includes('FROM canteen_sales')) {
        return {
          rows: [
            {
              id: 'sale-1',
              receipt_code: 'KNT-001',
              customer_name: 'Tim DP Hari Ini',
              payment_method: 'cash',
              total_amount: 50_000,
              sale_date: '2026-12-15',
              cashier_name: 'Admin Kasir',
              created_at: new Date('2026-12-15T09:00:00Z'),
            },
          ] as unknown as T[],
          rowCount: 1,
        } as QueryResult<T>;
      }
      if (norm.includes('FROM canteen_sale_items')) {
        return {
          rows: [
            {
              sale_id: 'sale-1',
              item_id: 'c-1',
              item_name: 'Aqua 600ml',
              item_unit: 'botol',
              unit_price: 5_000,
              quantity: 10,
              subtotal: 50_000,
            },
          ] as unknown as T[],
          rowCount: 1,
        } as QueryResult<T>;
      }
      throw new Error(`Unexpected SQL: ${norm}`);
    };
    const pool = {
      connect: vi.fn().mockResolvedValue({ query, release: vi.fn() }),
    } as unknown as Pool;

    const dailyRes = await getOperationalReport(
      ownerUser,
      { mode: 'daily', date: '2026-12-15' },
      { pool, now: new Date('2026-12-15T10:00:00Z') },
    );
    expect(dailyRes.ok).toBe(true);
    if (!dailyRes.ok) return;

    const m = dailyRes.data.metrics;
    // EXP888 (PENDING_PAYMENT yang expires_at sudah lewat) otomatis dikeluarkan
    expect(m.totalBookings).toBe(2);
    expect(m.bookedHours).toBe(3);
    expect(dailyRes.data.bookings.map((b) => b.code)).toEqual(['TDY111', 'TDY222']);
    // DP hari lain (FUT999 = 150k) dipisahkan dan TIDAK dijumlahkan ke pendapatan / DP hari ini!
    expect(m.totalRevenue).toBe(700_000); // 200k + 400k + 100k (tanpa 150k FUT999)
    expect(m.onlineReceived).toBe(200_000); // 200k (tanpa 150k FUT999)
    expect(m.cashReceived).toBe(500_000); // 400k + 100k
    // Total DP & Pelunasan untuk booking yang main hari ini (TDY111: DP 200k + Lunas 400k, TDY222: DP 100k)
    expect(m.scheduledDpTotal).toBe(300_000);
    expect(m.scheduledSettlementTotal).toBe(400_000);
    expect(m.scheduledPaidTotal).toBe(700_000);
    expect(dailyRes.data.bookings[0]).toMatchObject({
      code: 'TDY111',
      dpAmount: 200_000,
      settlementAmount: 400_000,
      paidAmount: 600_000,
    });
    expect(dailyRes.data.bookings[1]).toMatchObject({
      code: 'TDY222',
      dpAmount: 100_000,
      settlementAmount: 0,
      paidAmount: 100_000,
    });
    // DP aktif jadwal hari ini hanya 100k (TDY111 berkurang saat melunasi)
    expect(m.dpSamePeriodReceived).toBe(100_000);
    // DP jadwal hari lain (FUT999) dipisahkan dan tidak dijumlahkan ke dpReceived
    expect(m.dpOtherPeriodReceived).toBe(150_000);
    expect(m.dpReceived).toBe(100_000);
    expect(m.settlementReceived).toBe(400_000);
    // Sisa tagihan hanya hari itu saja (TDY222 = 300k), tidak termasuk FUT999 (350k)
    expect(m.remainingReceivable).toBe(300_000);
    // Kantin hari ini = 50k -> total gabungan = 750k (tanpa 150k DP hari lain)
    expect(dailyRes.data.canteen?.summary.totalRevenue).toBe(50_000);
    expect(m.totalRevenue + (dailyRes.data.canteen?.summary.totalRevenue ?? 0)).toBe(750_000);

    // Simulasi admin mengubah metode pembayaran dari Tunai -> QRIS & Transfer di DB:
    // laporan langsung sinkron pada metrics, dailySeries, settlementPaymentLabel, dan DP hari lain
    const mutablePayments = [
      {
        id: 'sync-p1',
        booking_code: 'SYN111',
        customer_name: 'Tim Sinkron',
        booking_status: 'COMPLETED',
        booking_time_range: '[2026-12-25T02:00:00Z, 2026-12-25T03:00:00Z)',
        booking_total_amount: 350_000,
        booking_paid_amount: 350_000,
        booking_paid_by_period_end: 350_000,
        type: 'PELUNASAN',
        method: 'cash',
        provider: null as string | null,
        amount: 350_000,
        status: 'PAID',
        paid_at: new Date('2026-12-25T02:00:00Z'),
        received_by_name: 'Admin Kasir',
      },
      {
        id: 'sync-p2',
        booking_code: 'SYN222',
        customer_name: 'Tim DP Lain',
        booking_status: 'CONFIRMED',
        booking_time_range: '[2026-12-28T02:00:00Z, 2026-12-28T03:00:00Z)',
        booking_total_amount: 350_000,
        booking_paid_amount: 100_000,
        booking_paid_by_period_end: 100_000,
        type: 'DP',
        method: 'cash',
        provider: null as string | null,
        amount: 100_000,
        status: 'PAID',
        paid_at: new Date('2026-12-25T03:00:00Z'),
        received_by_name: 'Admin Kasir',
      },
    ];
    const syncPool = {
      connect: vi.fn().mockResolvedValue({
        query: async <T extends QueryResultRow = Record<string, unknown>>(sql: string) => {
          const norm = sql.replace(/\s+/g, ' ').trim();
          if (
            norm === 'BEGIN READ ONLY' ||
            norm === 'COMMIT' ||
            norm === 'ROLLBACK' ||
            norm.startsWith("SELECT set_config('app.current_user_id'")
          ) {
            return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
          }
          if (norm.includes('FROM operating_hours')) {
            return {
              rows: Array.from({ length: 7 }, (_, i) => ({
                day_of_week: i,
                open_time: '07:00:00',
                close_time: '23:00:00',
                is_open: true,
              })) as unknown as T[],
              rowCount: 7,
            } as QueryResult<T>;
          }
          if (
            norm.includes('FROM blackouts') ||
            norm.includes('FROM canteen_items') ||
            norm.includes('FROM canteen_stock_movements') ||
            norm.includes('FROM canteen_sales') ||
            norm.includes('FROM canteen_sale_items')
          ) {
            return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
          }
          if (norm.includes('FROM bookings b')) {
            return {
              rows: [
                {
                  id: 'b-syn-1',
                  code: 'SYN111',
                  status: 'COMPLETED',
                  payment_status: 'PAID',
                  source: 'offline',
                  customer_name: 'Tim Sinkron',
                  customer_phone: '+6281200001234',
                  time_range: '[2026-12-25T02:00:00Z, 2026-12-25T03:00:00Z)',
                  total_amount: 350_000,
                  paid_amount: 350_000,
                  expires_at: null,
                  booking_dp_paid: 0,
                  booking_settlement_paid: 350_000,
                  settlement_payment_method: mutablePayments[0]!.method,
                  settlement_payment_provider: mutablePayments[0]!.provider,
                },
              ] as unknown as T[],
              rowCount: 1,
            } as QueryResult<T>;
          }
          if (norm.includes('FROM payments p')) {
            return {
              rows: mutablePayments.map((p) => ({ ...p })) as unknown as T[],
              rowCount: mutablePayments.length,
            } as QueryResult<T>;
          }
          throw new Error(`Unexpected SQL: ${norm}`);
        },
        release: vi.fn(),
      }),
    } as unknown as Pool;

    const beforeSync = await getOperationalReport(
      ownerUser,
      { mode: 'daily', date: '2026-12-25' },
      { pool: syncPool, now: new Date('2026-12-25T10:00:00Z') },
    );
    expect(beforeSync.ok).toBe(true);
    if (!beforeSync.ok) return;
    expect(beforeSync.data.metrics.totalRevenue).toBe(350_000);
    expect(beforeSync.data.metrics.cashReceived).toBe(350_000);
    expect(beforeSync.data.metrics.qrisReceived).toBe(0);
    expect(beforeSync.data.metrics.dpOtherPeriodCash).toBe(100_000);
    expect(beforeSync.data.bookings[0]?.settlementPaymentLabel).toBe('Tunai');

    // Ubah keduanya: SYN111 Tunai -> QRIS Kasir, SYN222 (DP hari lain) Tunai -> Transfer Kasir
    mutablePayments[0]!.method = 'online';
    mutablePayments[0]!.provider = 'qris_kasir';
    mutablePayments[1]!.method = 'online';
    mutablePayments[1]!.provider = 'manual_transfer_kasir';

    const afterQrisSync = await getOperationalReport(
      ownerUser,
      { mode: 'daily', date: '2026-12-25' },
      { pool: syncPool, now: new Date('2026-12-25T10:00:00Z') },
    );
    expect(afterQrisSync.ok).toBe(true);
    if (!afterQrisSync.ok) return;
    expect(afterQrisSync.data.metrics.totalRevenue).toBe(350_000);
    expect(afterQrisSync.data.metrics.cashReceived).toBe(0);
    expect(afterQrisSync.data.metrics.qrisReceived).toBe(350_000);
    expect(afterQrisSync.data.metrics.onlineReceived).toBe(350_000);
    expect(afterQrisSync.data.metrics.dpOtherPeriodCash).toBe(0);
    expect(afterQrisSync.data.metrics.dpOtherPeriodTransfer).toBe(100_000);
    expect(afterQrisSync.data.dailySeries[0]?.cashAmount).toBe(0);
    expect(afterQrisSync.data.dailySeries[0]?.qrisAmount).toBe(350_000);
    expect(afterQrisSync.data.bookings[0]?.settlementPaymentChannel).toBe('qris');
    expect(afterQrisSync.data.bookings[0]?.settlementPaymentLabel).toBe('QRIS');
    const syncedPdf = buildReportPdf(afterQrisSync.data, { exportedByRole: 'owner' }).toString('latin1');
    expect(syncedPdf).toContain('QRIS \\(Kasir\\)');
    expect(syncedPdf).toContain('Transfer Bank \\(Kasir\\)');

    // Uji mode bulanan 1 bulan penuh (Desember: 2026-12-01 s/d 2026-12-31)
    const monthlyRes = await getOperationalReport(
      adminUser,
      { mode: 'monthly', month: '2026-12' },
      { pool, now: new Date('2026-12-15T10:00:00Z') },
    );
    expect(monthlyRes.ok).toBe(true);
    if (!monthlyRes.ok) return;
    expect(monthlyRes.data.period.fromDate).toBe('2026-12-01');
    expect(monthlyRes.data.period.toDate).toBe('2026-12-31');
    expect(monthlyRes.data.canteen?.dailySeries).toHaveLength(31);
    expect(monthlyRes.data.canteen?.summary.totalRevenue).toBe(50_000);
  });
});

describe('Phase 8 Owner-only /admin/akun guards and services', () => {
  it('blocks admin and customer from /admin/akun actions', async () => {
    await expect(listStaffAccounts(adminUser)).resolves.toMatchObject({ ok: false, status: 403 });
    await expect(
      createStaffAccount(adminUser, {
        name: 'Kasir Baru',
        phone: '081234567890',
        password: 'Password123',
        role: 'admin',
      }),
    ).resolves.toMatchObject({ ok: false, status: 403 });
    await expect(
      updateStaffRole(adminUser, {
        staffId: '11111111-1111-1111-1111-111111111111',
        role: 'owner',
      }),
    ).resolves.toMatchObject({ ok: false, status: 403 });
    await expect(
      updateStaffStatus(customerUser, {
        staffId: '11111111-1111-1111-1111-111111111111',
        status: 'INACTIVE',
      }),
    ).resolves.toMatchObject({ ok: false, status: 403 });
  });

  it('prevents owner self-deactivation and supports creating/deactivating staff with audit log', async () => {
    const selfDeny = await updateStaffStatus(ownerUser, {
      staffId: ownerUser.id,
      status: 'INACTIVE',
    });
    expect(selfDeny).toMatchObject({ ok: false, status: 400, code: 'SELF_DEACTIVATION_FORBIDDEN' });

    const createdStaffId = '22222222-2222-4222-8222-222222222222';
    const staffMap = new Map<
      string,
      {
        id: string;
        name: string;
        phone: string;
        role: 'admin' | 'owner';
        status: 'ACTIVE' | 'INACTIVE';
        must_change_password: boolean;
        created_at: Date;
      }
    >();
    let revokedSessionsFor: string | null = null;
    const auditActions: string[] = [];

    const query = async <T extends QueryResultRow = Record<string, unknown>>(
      sql: string,
      params: unknown[] = [],
    ): Promise<QueryResult<T>> => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (
        norm === 'BEGIN' ||
        norm === 'COMMIT' ||
        norm === 'ROLLBACK' ||
        norm.startsWith("SELECT set_config('app.current_user_id'")
      ) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      if (norm.startsWith('SELECT id FROM users WHERE phone = $1')) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult<T>;
      }
      if (norm.startsWith('INSERT INTO users')) {
        const [phone, , name, role, mustChange] = params as [
          string,
          string,
          string,
          'admin' | 'owner',
          boolean,
        ];
        const row = {
          id: createdStaffId,
          name,
          phone,
          role,
          status: 'ACTIVE' as const,
          must_change_password: mustChange,
          created_at: new Date(),
        };
        staffMap.set(row.id, row);
        return { rows: [row] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }
      if (norm.includes("FROM users WHERE id = $1 AND role IN ('admin', 'owner')")) {
        const [id] = params as [string];
        const row = staffMap.get(id);
        return {
          rows: (row ? [{ ...row }] : []) as unknown as T[],
          rowCount: row ? 1 : 0,
        } as QueryResult<T>;
      }
      if (norm.startsWith('UPDATE users SET status = $1')) {
        const [status, id] = params as ['ACTIVE' | 'INACTIVE', string];
        const row = staffMap.get(id)!;
        row.status = status;
        return { rows: [{ ...row }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }
      if (norm.startsWith('UPDATE users SET password_hash = $1')) {
        const [, mustChangePassword, id] = params as [string, boolean, string];
        const row = staffMap.get(id)!;
        row.must_change_password = mustChangePassword;
        return { rows: [{ ...row }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
      }
      if (norm.startsWith('UPDATE auth_sessions SET revoked_at')) {
        revokedSessionsFor = params[0] as string;
        return { rows: [], rowCount: 1 } as unknown as QueryResult<T>;
      }
      if (norm.startsWith('INSERT INTO audit_logs')) {
        auditActions.push(params[2] as string);
        return {
          rows: [{ id: `audit-${auditActions.length}` }] as unknown as T[],
          rowCount: 1,
        } as QueryResult<T>;
      }
      throw new Error(`Unexpected SQL in staff mock pool: ${norm}`);
    };

    const client = { query, release: vi.fn() } as unknown as PoolClient;
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;

    staffMap.set(ownerUser.id, {
      id: ownerUser.id,
      name: ownerUser.name,
      phone: ownerUser.phone,
      role: 'owner',
      status: 'ACTIVE',
      must_change_password: false,
      created_at: new Date(),
    });

    const created = await createStaffAccount(
      ownerUser,
      {
        name: 'Kasir Malam',
        phone: '081344445555',
        password: 'KasirPassword99',
        role: 'admin',
        mustChangePassword: true,
      },
      {},
      pool,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.phone).toBe('+6281344445555');
    expect(created.data.role).toBe('admin');

    const deactivated = await updateStaffStatus(
      ownerUser,
      { staffId: created.data.id, status: 'INACTIVE' },
      {},
      pool,
    );
    expect(deactivated.ok).toBe(true);
    if (!deactivated.ok) return;
    expect(deactivated.data.status).toBe('INACTIVE');
    expect(revokedSessionsFor).toBe(created.data.id);

    // Tolak admin / pelanggan mengubah password staf lain
    await expect(
      changeStaffPasswordByOwner(
        adminUser,
        {
          staffId: created.data.id,
          newPassword: 'BaruPassword88',
          confirmNewPassword: 'BaruPassword88',
          mustChangePassword: false,
        },
        {},
        pool,
      ),
    ).resolves.toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });

    // Validasi konfirmasi tidak cocok
    await expect(
      changeStaffPasswordByOwner(
        ownerUser,
        {
          staffId: created.data.id,
          newPassword: 'BaruPassword88',
          confirmNewPassword: 'TidakCocok88',
          mustChangePassword: false,
        },
        {},
        pool,
      ),
    ).resolves.toMatchObject({ ok: false, status: 400, code: 'VALIDATION_ERROR' });

    // Owner mengubah password akun admin dan mencabut sesi admin tersebut
    revokedSessionsFor = null;
    const resetAdminPw = await changeStaffPasswordByOwner(
      ownerUser,
      {
        staffId: created.data.id,
        newPassword: 'KasirBaruPassword88',
        confirmNewPassword: 'KasirBaruPassword88',
        mustChangePassword: false,
      },
      {},
      pool,
    );
    expect(resetAdminPw.ok).toBe(true);
    if (!resetAdminPw.ok) return;
    expect(resetAdminPw.data.mustChangePassword).toBe(false);
    expect(revokedSessionsFor).toBe(created.data.id);

    // Owner mengubah password dirinya sendiri tanpa mencabut sesi sendiri
    revokedSessionsFor = null;
    const resetOwnerPw = await changeStaffPasswordByOwner(
      ownerUser,
      {
        staffId: ownerUser.id,
        newPassword: 'OwnerBaruPassword99',
        confirmNewPassword: 'OwnerBaruPassword99',
        mustChangePassword: false,
      },
      {},
      pool,
    );
    expect(resetOwnerPw.ok).toBe(true);
    expect(revokedSessionsFor).toBeNull();
    expect(auditActions).toEqual([
      'STAFF_ACCOUNT_CREATED',
      'STAFF_STATUS_UPDATED',
      'STAFF_PASSWORD_UPDATED_BY_OWNER',
      'STAFF_PASSWORD_UPDATED_BY_OWNER',
    ]);
  });
});
