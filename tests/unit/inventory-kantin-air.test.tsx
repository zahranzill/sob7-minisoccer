import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import type { AuthUser } from '@/modules/auth/session';
import * as inventoryActions from '@/modules/inventory/actions';
import { addIsoDays } from '@/lib/format';
import { getJakartaParts } from '@/modules/booking/pricing';
import { buildCanteenSalesReportPdf } from '@/modules/inventory/canteen-pdf';
import {
  adjustCanteenStock,
  adjustWaterStock,
  computeBookingWaterCartons,
  createCanteenItem,
  deductBookingWaterInTx,
  deleteCanteenItem,
  getCanteenInventoryOverview,
  getWaterStockOverview,
  removeCanteenItemPhoto,
  resetAllCanteenStock,
  resetCanteenItemStock,
  resetWaterStock,
  uploadCanteenItemPhoto,
  type CanteenInventoryOverview,
  type WaterStockOverview,
} from '@/modules/inventory/service';
import { CanteenInventoryPanel } from '@/components/admin/canteen-inventory-panel';
import { WaterStockPanel } from '@/components/admin/water-stock-panel';
import { AdminSidebar } from '@/components/layout/admin-sidebar';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/kantin',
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

const customerUser: AuthUser = {
  id: 'cust-1',
  phone: '+6281200000001',
  name: 'Pelanggan Satu',
  address: null,
  role: 'customer',
  mustChangePassword: false,
  status: 'ACTIVE',
};

function createInventoryMockPool(options?: {
  initialCanteenItems?: Array<{
    id: string;
    name: string;
    category: string;
    unit: string;
    current_stock: number;
    min_stock: number;
    notes: string | null;
    is_active: boolean;
    has_photo?: boolean;
    photo_file_name?: string | null;
    photo_mime_type?: string | null;
    photo_file_size?: number | null;
    photo_data?: Buffer | null;
    photo_updated_at?: Date | null;
    created_at: Date;
    updated_at: Date;
  }>;
  initialWaterCartons?: number;
}) {
  const canteenItems = [...(options?.initialCanteenItems ?? [])];
  const canteenMovements: Array<{
    id: string;
    item_id: string;
    movement_type: 'IN' | 'OUT';
    quantity: number;
    stock_before: number;
    stock_after: number;
    reason: string;
    notes?: string | null;
    stock_date: string;
    created_at: Date;
  }> = [];
  const waterState = {
    item_name: 'Air Mineral (Dus)',
    current_cartons: options?.initialWaterCartons ?? 10,
    min_alert_cartons: 5,
    updated_at: new Date(),
  };
  const waterMovements: Array<{
    id: string;
    movement_type: 'IN' | 'OUT' | 'BOOKING_DEDUCTION';
    trigger_event: string | null;
    booking_id: string | null;
    booking_code: string | null;
    booking_hours: number | null;
    requested_cartons: number;
    actual_cartons: number;
    shortfall_cartons: number;
    stock_before: number;
    stock_after: number;
    notes?: string | null;
    stock_date: string;
    created_at: Date;
  }> = [];
  const auditLogs: Array<{ action: string; entity: string; afterData: unknown }> = [];

  const query = async <T extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> => {
    const ok = <R extends QueryResultRow>(rows: R[], count: number = rows.length): QueryResult<T> =>
      ({ rows: rows as unknown as T[], rowCount: count }) as unknown as QueryResult<T>;
    const norm = sql.replace(/\s+/g, ' ').trim();

    if (
      norm === 'BEGIN' ||
      norm === 'COMMIT' ||
      norm === 'ROLLBACK' ||
      norm.startsWith("SELECT set_config('app.current_user_id'")
    ) {
      return ok([], 0);
    }

    if (norm.startsWith('SELECT id FROM canteen_items WHERE lower(trim(name))')) {
      const [name] = params as [string];
      const dup = canteenItems.find(
        (item) => item.name.trim().toLowerCase() === name.trim().toLowerCase(),
      );
      return ok(dup ? [{ id: dup.id }] : [], dup ? 1 : 0);
    }

    if (norm.startsWith('INSERT INTO canteen_items')) {
      const [name, category, unit, currentStock, minStock, notes] = params as [
        string,
        string,
        string,
        number,
        number,
        string | null,
      ];
      const row = {
        id: `11111111-1111-4111-8111-00000000000${canteenItems.length + 1}`,
        name,
        category,
        unit,
        current_stock: currentStock,
        min_stock: minStock,
        notes,
        is_active: true,
        created_at: new Date(),
        updated_at: new Date(),
      };
      canteenItems.push(row);
      return ok([row], 1);
    }

    if (norm.includes('FROM canteen_items WHERE id = $1 FOR UPDATE')) {
      const [id] = params as [string];
      const found = canteenItems.find((item) => item.id === id);
      return ok(found ? [{ ...found }] : [], found ? 1 : 0);
    }

    if (norm.includes('FROM canteen_items WHERE current_stock > 0')) {
      return ok(
        canteenItems.filter((item) => item.current_stock > 0).map((item) => ({ ...item })),
        canteenItems.filter((item) => item.current_stock > 0).length,
      );
    }

    if (norm.startsWith('DELETE FROM canteen_items WHERE id = $1')) {
      const [id] = params as [string];
      const idx = canteenItems.findIndex((item) => item.id === id);
      if (idx === -1) return ok([], 0);
      canteenItems.splice(idx, 1);
      for (let i = canteenMovements.length - 1; i >= 0; i -= 1) {
        if (canteenMovements[i]?.item_id === id) {
          canteenMovements.splice(i, 1);
        }
      }
      return ok([{ id }], 1);
    }

    if (norm.startsWith('UPDATE canteen_items SET current_stock = $1 WHERE id = $2')) {
      const [nextStock, id] = params as [number, string];
      const found = canteenItems.find((item) => item.id === id);
      if (found) {
        found.current_stock = nextStock;
        found.updated_at = new Date();
      }
      return ok(found ? [{ ...found }] : [], found ? 1 : 0);
    }

    if (norm.startsWith('UPDATE canteen_items SET photo_file_name = $1')) {
      const [fileName, mimeType, fileSize, data, id] = params as [
        string,
        string,
        number,
        Buffer,
        string,
      ];
      const found = canteenItems.find((item) => item.id === id);
      if (found) {
        found.has_photo = true;
        found.photo_file_name = fileName;
        found.photo_mime_type = mimeType;
        found.photo_file_size = fileSize;
        found.photo_data = data;
        found.photo_updated_at = new Date();
        found.updated_at = new Date();
      }
      return ok(found ? [{ ...found }] : [], found ? 1 : 0);
    }

    if (norm.startsWith('UPDATE canteen_items SET photo_file_name = NULL')) {
      const [id] = params as [string];
      const found = canteenItems.find((item) => item.id === id);
      if (found) {
        found.has_photo = false;
        found.photo_file_name = null;
        found.photo_mime_type = null;
        found.photo_file_size = null;
        found.photo_data = null;
        found.photo_updated_at = null;
        found.updated_at = new Date();
      }
      return ok(found ? [{ ...found }] : [], found ? 1 : 0);
    }

    if (norm.startsWith('INSERT INTO canteen_stock_movements')) {
      const id = `mov-${canteenMovements.length + 1}`;
      const todayFallback = getJakartaParts(new Date()).localDate;
      if (norm.includes("'STOK_AWAL'")) {
        canteenMovements.push({
          id,
          item_id: params[0] as string,
          movement_type: 'IN',
          quantity: params[1] as number,
          stock_before: 0,
          stock_after: params[1] as number,
          reason: 'STOK_AWAL',
          notes: (params[2] as string | null) ?? null,
          stock_date: (params[4] as string | undefined) ?? todayFallback,
          created_at: new Date(),
        });
      } else {
        canteenMovements.push({
          id,
          item_id: params[0] as string,
          movement_type: params[1] as 'IN' | 'OUT',
          quantity: params[2] as number,
          stock_before: params[3] as number,
          stock_after: params[4] as number,
          reason: params[5] as string,
          notes: (params[6] as string | null) ?? null,
          stock_date: (params[8] as string | undefined) ?? todayFallback,
          created_at: new Date(),
        });
      }
      return ok([{ id }], 1);
    }

    if (norm.includes('FROM canteen_items ORDER BY is_active DESC')) {
      return ok(
        canteenItems.map((item) => ({ ...item })),
        canteenItems.length,
      );
    }

    if (norm.includes('FROM canteen_stock_movements m INNER JOIN canteen_items i')) {
      const [fromDate, toDate] = params as [string, string];
      const filtered = canteenMovements
        .filter((m) => m.stock_date >= fromDate && m.stock_date <= toDate)
        .map((m) => {
          const item = canteenItems.find((i) => i.id === m.item_id);
          return {
            id: m.id,
            item_id: m.item_id,
            item_name: item?.name ?? 'Barang',
            item_unit: item?.unit ?? 'pcs',
            movement_type: m.movement_type,
            quantity: m.quantity,
            stock_before: m.stock_before,
            stock_after: m.stock_after,
            reason: m.reason,
            notes: m.notes ?? null,
            stock_date: m.stock_date,
            created_by_name: 'Admin Kasir',
            created_at: m.created_at,
          };
        });
      return ok(filtered, filtered.length);
    }

    if (norm.includes('FROM canteen_stock_movements WHERE stock_date >= $1::date GROUP BY item_id, stock_date')) {
      const [sinceDate] = params as [string];
      const buckets = new Map<
        string,
        { item_id: string; stock_date: string; in_qty: number; out_qty: number; movement_count: number }
      >();
      for (const m of canteenMovements) {
        if (m.stock_date < sinceDate) continue;
        const key = `${m.item_id}|${m.stock_date}`;
        const cur = buckets.get(key) ?? {
          item_id: m.item_id,
          stock_date: m.stock_date,
          in_qty: 0,
          out_qty: 0,
          movement_count: 0,
        };
        if (m.movement_type === 'IN') cur.in_qty += m.quantity;
        if (m.movement_type === 'OUT') cur.out_qty += m.quantity;
        cur.movement_count += 1;
        buckets.set(key, cur);
      }
      const rows = Array.from(buckets.values());
      return ok(rows, rows.length);
    }

    if (norm.includes('FROM water_stock_state WHERE id = 1 LIMIT 1')) {
      return ok([{ ...waterState }], 1);
    }

    if (norm.includes('FROM water_stock_movements m LEFT JOIN users u')) {
      const [selectedDate] = params as [string];
      const filtered = waterMovements
        .filter((m) => m.stock_date === selectedDate)
        .map((m) => ({
          ...m,
          created_by_name: 'Admin Kasir',
        }));
      return ok(filtered, filtered.length);
    }

    if (norm.includes('FROM water_stock_movements WHERE stock_date >= $1::date GROUP BY stock_date')) {
      const [sinceDate] = params as [string];
      const buckets = new Map<
        string,
        {
          stock_date: string;
          in_cartons: number;
          booking_out_cartons: number;
          manual_out_cartons: number;
          shortfall_cartons: number;
          bookings_count: number;
        }
      >();
      for (const m of waterMovements) {
        if (m.stock_date < sinceDate) continue;
        const cur = buckets.get(m.stock_date) ?? {
          stock_date: m.stock_date,
          in_cartons: 0,
          booking_out_cartons: 0,
          manual_out_cartons: 0,
          shortfall_cartons: 0,
          bookings_count: 0,
        };
        if (m.movement_type === 'IN') cur.in_cartons += m.actual_cartons;
        if (m.movement_type === 'BOOKING_DEDUCTION') {
          cur.booking_out_cartons += m.actual_cartons;
          cur.shortfall_cartons += m.shortfall_cartons;
          cur.bookings_count += 1;
        }
        if (m.movement_type === 'OUT') cur.manual_out_cartons += m.actual_cartons;
        buckets.set(m.stock_date, cur);
      }
      const rows = Array.from(buckets.values());
      return ok(rows, rows.length);
    }

    if (norm.includes('FROM bookings b LEFT JOIN water_stock_movements wm')) {
      return ok([], 0);
    }

    if (
      norm.includes(
        "FROM water_stock_movements WHERE booking_id = $1 AND movement_type = 'BOOKING_DEDUCTION'",
      )
    ) {
      const [bookingId] = params as [string];
      const found = waterMovements.find(
        (m) => m.booking_id === bookingId && m.movement_type === 'BOOKING_DEDUCTION',
      );
      return ok(found ? [{ id: found.id }] : [], found ? 1 : 0);
    }

    if (norm.startsWith('INSERT INTO water_stock_state')) {
      return ok([], 0);
    }

    if (norm.includes('FROM water_stock_state WHERE id = 1 FOR UPDATE')) {
      return ok([{ ...waterState }], 1);
    }

    if (norm.startsWith('UPDATE water_stock_state SET current_cartons = $1')) {
      const [nextCartons] = params as [number];
      waterState.current_cartons = nextCartons;
      waterState.updated_at = new Date();
      return ok([{ ...waterState }], 1);
    }

    if (norm.startsWith('INSERT INTO water_stock_movements')) {
      const id = `wm-${waterMovements.length + 1}`;
      const todayFallback = getJakartaParts(new Date()).localDate;
      if (norm.includes("'BOOKING_DEDUCTION'")) {
        const [
          triggerEvent,
          bookingId,
          bookingCode,
          bookingHours,
          requestedCartons,
          actualCartons,
          shortfallCartons,
          stockBefore,
          stockAfter,
          notes,
          ,
          stockDate,
        ] = params as [
          string,
          string,
          string,
          number,
          number,
          number,
          number,
          number,
          number,
          string | null,
          string | null,
          string | undefined,
        ];
        if (
          waterMovements.some(
            (m) => m.booking_id === bookingId && m.movement_type === 'BOOKING_DEDUCTION',
          )
        ) {
          return ok([], 0);
        }
        waterMovements.push({
          id,
          movement_type: 'BOOKING_DEDUCTION',
          trigger_event: triggerEvent,
          booking_id: bookingId,
          booking_code: bookingCode,
          booking_hours: bookingHours,
          requested_cartons: requestedCartons,
          actual_cartons: actualCartons,
          shortfall_cartons: shortfallCartons,
          stock_before: stockBefore,
          stock_after: stockAfter,
          notes,
          stock_date: stockDate ?? todayFallback,
          created_at: new Date(),
        });
        return ok([{ id }], 1);
      }

      const [movementType, quantity, stockBefore, stockAfter, notes, , stockDate] =
        params as [
          'IN' | 'OUT',
          number,
          number,
          number,
          string | null,
          string | null,
          string | undefined,
        ];
      waterMovements.push({
        id,
        movement_type: movementType,
        trigger_event: 'MANUAL',
        booking_id: null,
        booking_code: null,
        booking_hours: null,
        requested_cartons: quantity,
        actual_cartons: quantity,
        shortfall_cartons: 0,
        stock_before: stockBefore,
        stock_after: stockAfter,
        notes,
        stock_date: stockDate ?? todayFallback,
        created_at: new Date(),
      });
      return ok([{ id }], 1);
    }

    if (norm.startsWith('INSERT INTO audit_logs')) {
      auditLogs.push({
        action: params[2] as string,
        entity: params[3] as string,
        afterData: params[6] ? JSON.parse(params[6] as string) : null,
      });
      return ok([{ id: `audit-${auditLogs.length}` }], 1);
    }

    throw new Error(`Unexpected SQL in inventory mock pool: ${norm}`);
  };

  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pool;

  return { pool, client, canteenItems, canteenMovements, waterState, waterMovements, auditLogs };
}

describe('Admin Sidebar Navigation for Kantin & Stok Air', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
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
          checkedInBookings: [],
        }),
      }),
    );
  });

  it('menampilkan Pengelolaan Kantin dan Stok Air per Dus di bawah Laporan pada sidebar Admin, dan tersembunyi di Owner', () => {
    const qc = new QueryClient();
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <AdminSidebar userRole="admin" />
      </QueryClientProvider>,
    );

    const links = screen.getAllByRole('link').map((el) => ({
      text: el.textContent?.trim(),
      href: el.getAttribute('href'),
    }));

    const laporanIdx = links.findIndex((l) => l.href === '/admin/laporan');
    const kantinIdx = links.findIndex((l) => l.href === '/admin/kantin');
    const airIdx = links.findIndex((l) => l.href === '/admin/stok-air');

    expect(laporanIdx).toBeGreaterThan(-1);
    expect(kantinIdx).toBe(laporanIdx + 1);
    expect(airIdx).toBe(kantinIdx + 1);
    expect(links[kantinIdx]?.text).toContain('Pengelolaan Kantin');
    expect(links[airIdx]?.text).toContain('Stok Air per Dus');

    rerender(
      <QueryClientProvider client={qc}>
        <AdminSidebar userRole="owner" />
      </QueryClientProvider>,
    );

    expect(screen.queryByRole('link', { name: /Pengelolaan Kantin/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Stok Air per Dus/i })).not.toBeInTheDocument();
  });
});

describe('Canteen & Water Stock Services', () => {
  it('menolak role customer mengakses layanan inventaris', async () => {
    const mock = createInventoryMockPool();
    const res = await createCanteenItem(
      customerUser,
      { name: 'Teh Botol', category: 'Minuman', unit: 'botol', initialStock: 10, minStock: 3 },
      {},
      mock.pool,
    );
    expect(res).toMatchObject({ ok: false, status: 403 });
  });

  it('menginput barang baru, menambah barang masuk (+), mengurangi barang terjual/keluar (-), dan mencegah stok minus', async () => {
    const mock = createInventoryMockPool();

    const created = await createCanteenItem(
      adminUser,
      {
        name: 'Pocari Sweat',
        category: 'Minuman',
        unit: 'botol',
        initialStock: 12,
        minStock: 4,
      },
      {},
      mock.pool,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.currentStock).toBe(12);
    expect(mock.canteenMovements).toHaveLength(1);
    expect(mock.canteenMovements[0]).toMatchObject({ movement_type: 'IN', quantity: 12 });

    const added = await adjustCanteenStock(
      adminUser,
      {
        itemId: created.data.id,
        movementType: 'IN',
        quantity: 8,
        reason: 'Restock Supplier',
      },
      {},
      mock.pool,
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.data.item.currentStock).toBe(20);

    const sold = await adjustCanteenStock(
      adminUser,
      {
        itemId: created.data.id,
        movementType: 'OUT',
        quantity: 7,
        reason: 'Terjual di Kantin',
      },
      {},
      mock.pool,
    );
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.data.item.currentStock).toBe(13);

    const overOut = await adjustCanteenStock(
      adminUser,
      {
        itemId: created.data.id,
        movementType: 'OUT',
        quantity: 20,
        reason: 'Terjual di Kantin',
      },
      {},
      mock.pool,
    );
    expect(overOut).toMatchObject({ ok: false, status: 409, code: 'INSUFFICIENT_STOCK' });
  });

  it('menghitung 1 jam = 1 dus & 2 jam = 2 dus dan memotong stok air hanya sekali (idempoten) saat lunas lalu check-in', async () => {
    expect(computeBookingWaterCartons('[2026-12-02T08:00:00Z,2026-12-02T09:00:00Z)')).toBe(1);
    expect(computeBookingWaterCartons('[2026-12-02T15:00:00Z,2026-12-02T17:00:00Z)')).toBe(2);

    const mock = createInventoryMockPool({ initialWaterCartons: 15 });

    // DP saja (PARTIAL + CONFIRMED) -> belum memotong air
    const dpSkip = await deductBookingWaterInTx({
      client: mock.client,
      bookingId: 'bkg-1',
      bookingCode: 'SOB2JAM',
      timeRange: '[2026-12-02T15:00:00Z,2026-12-02T17:00:00Z)',
      bookingStatus: 'CONFIRMED',
      paymentStatus: 'PARTIAL',
      triggerEvent: 'PAID',
      actorId: adminUser.id,
      actorRole: 'admin',
    });
    expect(dpSkip.applied).toBe(false);
    expect(mock.waterState.current_cartons).toBe(15);

    // Pelunasan 2 jam -> memotong 2 dus
    const paidDeduct = await deductBookingWaterInTx({
      client: mock.client,
      bookingId: 'bkg-1',
      bookingCode: 'SOB2JAM',
      timeRange: '[2026-12-02T15:00:00Z,2026-12-02T17:00:00Z)',
      bookingStatus: 'CONFIRMED',
      paymentStatus: 'PAID',
      triggerEvent: 'PAID',
      actorId: adminUser.id,
      actorRole: 'admin',
    });
    expect(paidDeduct).toMatchObject({
      applied: true,
      alreadyDeducted: false,
      hours: 2,
      requestedCartons: 2,
      actualDeductedCartons: 2,
      shortfallCartons: 0,
      stockBefore: 15,
      stockAfter: 13,
    });
    expect(mock.waterState.current_cartons).toBe(13);

    // Pelanggan datang & Admin klik Check-in -> TIDAK memotong dua kali
    const checkinAgain = await deductBookingWaterInTx({
      client: mock.client,
      bookingId: 'bkg-1',
      bookingCode: 'SOB2JAM',
      timeRange: '[2026-12-02T15:00:00Z,2026-12-02T17:00:00Z)',
      bookingStatus: 'CHECKED_IN',
      paymentStatus: 'PAID',
      triggerEvent: 'CHECKED_IN',
      actorId: adminUser.id,
      actorRole: 'admin',
    });
    expect(checkinAgain).toMatchObject({ applied: false, alreadyDeducted: true });
    expect(mock.waterState.current_cartons).toBe(13);

    // Booking 1 jam hanya DP lalu Check-in langsung -> memotong 1 dus, dan pelunasan setelahnya idempoten
    const checkinFirst = await deductBookingWaterInTx({
      client: mock.client,
      bookingId: 'bkg-2',
      bookingCode: 'SOB1JAM',
      timeRange: '[2026-12-02T10:00:00Z,2026-12-02T11:00:00Z)',
      bookingStatus: 'CHECKED_IN',
      paymentStatus: 'PARTIAL',
      triggerEvent: 'CHECKED_IN',
      actorId: adminUser.id,
      actorRole: 'admin',
    });
    expect(checkinFirst).toMatchObject({
      applied: true,
      hours: 1,
      actualDeductedCartons: 1,
      stockBefore: 13,
      stockAfter: 12,
    });
    expect(mock.waterState.current_cartons).toBe(12);
  });

  it('mencatat kekurangan dus (shortfall) tanpa memblokir transaksi jika stok kurang saat pelunasan/check-in', async () => {
    const mock = createInventoryMockPool({ initialWaterCartons: 1 });
    const res = await deductBookingWaterInTx({
      client: mock.client,
      bookingId: 'bkg-short',
      bookingCode: 'SHORT02',
      timeRange: '[2026-12-02T10:00:00Z,2026-12-02T12:00:00Z)',
      bookingStatus: 'CHECKED_IN',
      paymentStatus: 'PAID',
      triggerEvent: 'CHECKED_IN',
      actorId: adminUser.id,
      actorRole: 'admin',
    });
    expect(res).toMatchObject({
      applied: true,
      hours: 2,
      requestedCartons: 2,
      actualDeductedCartons: 1,
      shortfallCartons: 1,
      stockBefore: 1,
      stockAfter: 0,
    });
    expect(mock.waterState.current_cartons).toBe(0);

    const added = await adjustWaterStock(
      adminUser,
      { movementType: 'IN', quantity: 10, notes: 'Restock siang' },
      {},
      mock.pool,
    );
    expect(added.ok).toBe(true);
    if (added.ok) {
      expect(added.data.state.currentCartons).toBe(10);
    }
  });
});

describe('CanteenInventoryPanel & WaterStockPanel UI', () => {
  it('merender Pengelolaan Kantin tanpa alur pembayaran dan mendukung barang masuk serta terjual/keluar', async () => {
    const overview: CanteenInventoryOverview = {
      items: [
        {
          id: 'item-1',
          name: 'Teh Pucuk Harum',
          category: 'Minuman',
          unit: 'botol',
          currentStock: 12,
          minStock: 5,
          notes: 'Kulkas depan',
          isActive: true,
          createdAt: '2026-12-02T01:00:00Z',
          updatedAt: '2026-12-02T01:00:00Z',
        },
      ],
      movements: [],
      summary: {
        totalItems: 1,
        activeItems: 1,
        totalUnits: 12,
        lowStockCount: 0,
        outOfStockCount: 0,
        todayInCount: 0,
        todayOutCount: 0,
      },
    };

    const adjustSpy = vi.spyOn(inventoryActions, 'adjustCanteenStockAction').mockResolvedValue({
      ok: true,
      data: {
        ...overview.items[0]!,
        currentStock: 9,
      },
      message: 'Stok berhasil dikurangi.',
    });

    render(<CanteenInventoryPanel overview={overview} />);

    expect(screen.getByText(/Tanpa Pembayaran/i)).toBeInTheDocument();
    expect(screen.getByText('Teh Pucuk Harum')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Harga|Nominal|Rp/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Terjual \/ Keluar/i }));
    const qtyInput = screen.getByLabelText(/Jumlah Terjual \/ Keluar/i);
    fireEvent.change(qtyInput, { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kurangi Stok' }));

    await waitFor(() => {
      expect(adjustSpy).toHaveBeenCalledWith({
        itemId: 'item-1',
        movementType: 'OUT',
        quantity: 3,
        reason: 'Terjual di Kantin',
        notes: undefined,
      });
    });

    await waitFor(() => {
      expect(screen.getAllByText('9').length).toBeGreaterThanOrEqual(2);
    });
  });

  it('merender Pengelolaan Stok Air per Dus dengan aturan 1 jam = 1 dus dan form restock', async () => {
    const overview: WaterStockOverview = {
      state: {
        itemName: 'Air Mineral (Dus)',
        currentCartons: 14,
        minAlertCartons: 5,
        updatedAt: '2026-12-02T01:00:00Z',
      },
      movements: [],
      recentBookings: [
        {
          bookingId: 'bkg-2h',
          bookingCode: 'DUAJAM1',
          customerName: 'Tim Garuda',
          status: 'CONFIRMED',
          paymentStatus: 'PAID',
          startAt: '2026-12-02T08:00:00Z',
          endAt: '2026-12-02T10:00:00Z',
          bookingHours: 2,
          requiredCartons: 2,
          deducted: true,
          triggerEvent: 'PAID',
          actualCartons: 2,
          shortfallCartons: 0,
          deductedAt: '2026-12-02T02:00:00Z',
        },
      ],
      summary: {
        currentCartons: 14,
        isLowStock: false,
        totalDeductedForBookings: 2,
        totalShortfallCartons: 0,
        totalRestocked: 16,
        pendingAllocationBookingsCount: 0,
        pendingAllocationCartons: 0,
      },
    };

    const waterSpy = vi.spyOn(inventoryActions, 'adjustWaterStockAction').mockResolvedValue({
      ok: true,
      data: {
        ...overview.state,
        currentCartons: 24,
      },
      message: 'Stok air ditambah 10 dus.',
    });

    render(<WaterStockPanel overview={overview} />);

    expect(screen.getByText(/1 Jam Booking = 1 Dus Air/i)).toBeInTheDocument();
    expect(screen.getByText('DUAJAM1')).toBeInTheDocument();
    expect(screen.getByText(/Terpotong 2 dus \(Saat Pelunasan\)/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Jumlah Dus Masuk/i), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: /Tambah Stok Air Masuk/i }));

    await waitFor(() => {
      expect(waterSpy).toHaveBeenCalledWith({
        movementType: 'IN',
        quantity: 10,
        notes: undefined,
      });
    });

    await waitFor(() => {
      expect(screen.getByText('24')).toBeInTheDocument();
    });
  });

  it('mereset stok barang kantin ke 0, mereset semua stok, menghapus barang, dan mereset stok air dengan aman', async () => {
    const mock = createInventoryMockPool({
      initialCanteenItems: [
        {
          id: '11111111-1111-4111-8111-000000000011',
          name: 'Teh Pucuk',
          category: 'Minuman',
          unit: 'botol',
          current_stock: 15,
          min_stock: 5,
          notes: null,
          is_active: true,
          created_at: new Date(),
          updated_at: new Date(),
        },
        {
          id: '11111111-1111-4111-8111-000000000012',
          name: 'Isoplus',
          category: 'Minuman',
          unit: 'botol',
          current_stock: 8,
          min_stock: 3,
          notes: null,
          is_active: true,
          created_at: new Date(),
          updated_at: new Date(),
        },
      ],
      initialWaterCartons: 12,
    });

    const deniedDelete = await deleteCanteenItem(
      customerUser,
      { itemId: '11111111-1111-4111-8111-000000000011' },
      {},
      mock.pool,
    );
    expect(deniedDelete).toMatchObject({ ok: false, status: 403 });

    const resetOne = await resetCanteenItemStock(
      adminUser,
      { itemId: '11111111-1111-4111-8111-000000000011', notes: 'Opname malam' },
      {},
      mock.pool,
    );
    expect(resetOne.ok).toBe(true);
    if (!resetOne.ok) return;
    expect(resetOne.data.previousStock).toBe(15);
    expect(resetOne.data.item.currentStock).toBe(0);
    expect(mock.canteenMovements).toHaveLength(1);
    expect(mock.canteenMovements[0]).toMatchObject({
      movement_type: 'OUT',
      quantity: 15,
      stock_before: 15,
      stock_after: 0,
      reason: 'RESET_STOK',
    });

    const resetAlreadyZero = await resetCanteenItemStock(
      adminUser,
      { itemId: '11111111-1111-4111-8111-000000000011' },
      {},
      mock.pool,
    );
    expect(resetAlreadyZero.ok).toBe(true);
    expect(mock.canteenMovements).toHaveLength(1);

    const resetAll = await resetAllCanteenStock(adminUser, { notes: 'Tutup buku' }, {}, mock.pool);
    expect(resetAll.ok).toBe(true);
    if (!resetAll.ok) return;
    expect(resetAll.data.resetCount).toBe(1);
    expect(mock.canteenItems.every((i) => i.current_stock === 0)).toBe(true);

    const deleted = await deleteCanteenItem(
      adminUser,
      { itemId: '11111111-1111-4111-8111-000000000011' },
      {},
      mock.pool,
    );
    expect(deleted.ok).toBe(true);
    expect(mock.canteenItems).toHaveLength(1);
    expect(
      mock.canteenMovements.some((m) => m.item_id === '11111111-1111-4111-8111-000000000011'),
    ).toBe(false);

    const waterReset = await resetWaterStock(
      adminUser,
      { notes: 'Reset stok akhir bulan' },
      {},
      mock.pool,
    );
    expect(waterReset.ok).toBe(true);
    if (!waterReset.ok) return;
    expect(waterReset.data.previousCartons).toBe(12);
    expect(waterReset.data.state.currentCartons).toBe(0);
    expect(mock.waterMovements).toHaveLength(1);
    expect(mock.waterMovements[0]).toMatchObject({
      movement_type: 'OUT',
      requested_cartons: 12,
      actual_cartons: 12,
      stock_before: 12,
      stock_after: 0,
    });

    const waterResetZero = await resetWaterStock(adminUser, {}, {}, mock.pool);
    expect(waterResetZero.ok).toBe(true);
    expect(mock.waterMovements).toHaveLength(1);
  });

  it('menampilkan pop-up konfirmasi terlebih dahulu saat reset atau hapus barang di Kantin dan Stok Air', async () => {
    const canteenOverview: CanteenInventoryOverview = {
      items: [
        {
          id: 'item-reset-1',
          name: 'Mizone Lychee',
          category: 'Minuman',
          unit: 'botol',
          currentStock: 7,
          minStock: 3,
          notes: null,
          isActive: true,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
        {
          id: 'item-delete-2',
          name: 'Chitato Mini',
          category: 'Snack',
          unit: 'bungkus',
          currentStock: 4,
          minStock: 2,
          notes: null,
          isActive: true,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ],
      movements: [],
      summary: {
        totalItems: 2,
        activeItems: 2,
        totalUnits: 11,
        lowStockCount: 0,
        outOfStockCount: 0,
        todayInCount: 0,
        todayOutCount: 0,
      },
    };

    const resetItemSpy = vi
      .spyOn(inventoryActions, 'resetCanteenItemStockAction')
      .mockResolvedValue({
        ok: true,
        data: {
          previousStock: 7,
          item: { ...canteenOverview.items[0]!, currentStock: 0 },
        },
        message: 'Stok "Mizone Lychee" berhasil direset menjadi 0.',
      });

    const deleteItemSpy = vi.spyOn(inventoryActions, 'deleteCanteenItemAction').mockResolvedValue({
      ok: true,
      data: { id: 'item-delete-2', name: 'Chitato Mini', previousStock: 4 },
      message: 'Barang dihapus.',
    });

    const resetAllSpy = vi.spyOn(inventoryActions, 'resetAllCanteenStockAction').mockResolvedValue({
      ok: true,
      data: {
        resetCount: 1,
        items: [{ ...canteenOverview.items[1]!, currentStock: 0 }],
      },
      message: 'Semua stok berhasil direset ke 0.',
    });

    const { unmount } = render(<CanteenInventoryPanel overview={canteenOverview} />);

    fireEvent.click(screen.getByRole('button', { name: 'Reset stok Mizone Lychee ke 0' }));
    expect(screen.getByText('Reset Stok Barang ke 0?')).toBeInTheDocument();
    expect(resetItemSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Catatan Reset/i), {
      target: { value: 'Mulai ulang dari 0' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ya, Reset ke 0' }));

    await waitFor(() => {
      expect(resetItemSpy).toHaveBeenCalledWith({
        itemId: 'item-reset-1',
        notes: 'Mulai ulang dari 0',
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Hapus Chitato Mini' }));
    expect(screen.getByText('Hapus Barang Kantin?')).toBeInTheDocument();
    expect(deleteItemSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Ya, Hapus Barang' }));

    await waitFor(() => {
      expect(deleteItemSpy).toHaveBeenCalledWith({ itemId: 'item-delete-2' });
    });
    await waitFor(() => {
      expect(screen.queryByText('Chitato Mini')).not.toBeInTheDocument();
    });

    // Reset Semua ke 0 pop-up check with fresh overview
    unmount();
    const { unmount: unmountBulk } = render(<CanteenInventoryPanel overview={canteenOverview} />);
    fireEvent.click(screen.getByRole('button', { name: /Reset Semua ke 0/i }));
    expect(screen.getByText('Reset Semua Stok Kantin ke 0?')).toBeInTheDocument();
    expect(resetAllSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Ya, Reset Semua ke 0' }));
    await waitFor(() => {
      expect(resetAllSpy).toHaveBeenCalledWith({ notes: undefined });
    });

    unmountBulk();

    const waterOverview: WaterStockOverview = {
      state: {
        itemName: 'Air Mineral (Dus)',
        currentCartons: 9,
        minAlertCartons: 5,
        updatedAt: '2026-12-02T01:00:00Z',
      },
      movements: [],
      recentBookings: [],
      summary: {
        currentCartons: 9,
        isLowStock: false,
        totalDeductedForBookings: 0,
        totalShortfallCartons: 0,
        totalRestocked: 9,
        pendingAllocationBookingsCount: 0,
        pendingAllocationCartons: 0,
      },
    };

    const waterResetSpy = vi.spyOn(inventoryActions, 'resetWaterStockAction').mockResolvedValue({
      ok: true,
      data: {
        previousCartons: 9,
        state: { ...waterOverview.state, currentCartons: 0 },
      },
      message: 'Stok air berhasil direset ke 0 dus.',
    });

    render(<WaterStockPanel overview={waterOverview} />);

    fireEvent.click(screen.getByRole('button', { name: /Reset ke 0/i }));
    expect(screen.getByText('Reset Stok Air ke 0 Dus?')).toBeInTheDocument();
    expect(waterResetSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Ya, Reset ke 0' }));

    await waitFor(() => {
      expect(waterResetSpy).toHaveBeenCalledWith({ notes: undefined });
    });
    await waitFor(() => {
      expect(screen.queryByText('9')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Reset ke 0/i })).toBeDisabled();
      expect(screen.getAllByText('0').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('dapat mengunggah, memvalidasi format, dan menghapus foto produk kantin di service', async () => {
    const itemId = '22222222-2222-4222-8222-000000000001';
    const mockDb = createInventoryMockPool({
      initialCanteenItems: [
        {
          id: itemId,
          name: 'Pocari Sweat 350ml',
          category: 'Minuman',
          unit: 'botol',
          current_stock: 15,
          min_stock: 5,
          notes: null,
          is_active: true,
          created_at: new Date(),
          updated_at: new Date(),
        },
      ],
    });

    const invalidRes = await uploadCanteenItemPhoto(
      adminUser,
      {
        itemId,
        fileName: 'catatan.txt',
        fileBytes: new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f]),
      },
      {},
      mockDb.pool,
    );
    expect(invalidRes.ok).toBe(false);
    if (!invalidRes.ok) {
      expect(invalidRes.code).toBe('INVALID_IMAGE_FORMAT');
    }

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
    const uploadRes = await uploadCanteenItemPhoto(
      adminUser,
      {
        itemId,
        fileName: 'pocari.png',
        fileBytes: pngBytes,
      },
      {},
      mockDb.pool,
    );
    expect(uploadRes.ok).toBe(true);
    if (uploadRes.ok) {
      expect(uploadRes.data.hasPhoto).toBe(true);
      expect(uploadRes.data.photoFileName).toBe('pocari.png');
      expect(uploadRes.data.photoUrl).toContain(`/api/admin/canteen/${itemId}/photo`);
    }

    const removeRes = await removeCanteenItemPhoto(adminUser, { itemId }, {}, mockDb.pool);
    expect(removeRes.ok).toBe(true);
    if (removeRes.ok) {
      expect(removeRes.data.hasPhoto).toBe(false);
      expect(removeRes.data.photoUrl).toBeNull();
    }
  });

  it('menampilkan thumbnail foto di tabel kantin dan mengunggah foto saat input barang baru', async () => {
    const existingItemId = '33333333-3333-4333-8333-000000000001';
    const createdItemId = '33333333-3333-4333-8333-000000000002';

    const canteenOverview: CanteenInventoryOverview = {
      items: [
        {
          id: existingItemId,
          name: 'Teh Pucuk Harum',
          category: 'Minuman',
          unit: 'botol',
          currentStock: 10,
          minStock: 4,
          notes: null,
          isActive: true,
          hasPhoto: true,
          photoUrl: `/api/admin/canteen/${existingItemId}/photo?v=1`,
          photoFileName: 'teh-pucuk.png',
          photoUpdatedAt: '2026-12-02T01:00:00Z',
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-02T01:00:00Z',
        },
      ],
      movements: [],
      summary: {
        totalItems: 1,
        activeItems: 1,
        totalUnits: 10,
        lowStockCount: 0,
        outOfStockCount: 0,
        todayInCount: 0,
        todayOutCount: 0,
      },
    };

    vi.spyOn(inventoryActions, 'createCanteenItemAction').mockResolvedValue({
      ok: true,
      data: {
        id: createdItemId,
        name: 'Le Minerale 600ml',
        category: 'Minuman',
        unit: 'botol',
        currentStock: 24,
        minStock: 6,
        notes: null,
        isActive: true,
        hasPhoto: false,
        photoUrl: null,
        photoFileName: null,
        photoUpdatedAt: null,
        createdAt: '2026-12-03T00:00:00Z',
        updatedAt: '2026-12-03T00:00:00Z',
      },
      message: 'Barang kantin berhasil ditambahkan.',
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        item: {
          id: createdItemId,
          name: 'Le Minerale 600ml',
          category: 'Minuman',
          unit: 'botol',
          currentStock: 24,
          minStock: 6,
          notes: null,
          isActive: true,
          hasPhoto: true,
          photoUrl: `/api/admin/canteen/${createdItemId}/photo?v=2`,
          photoFileName: 'le-minerale.png',
          photoUpdatedAt: '2026-12-03T00:00:01Z',
          createdAt: '2026-12-03T00:00:00Z',
          updatedAt: '2026-12-03T00:00:01Z',
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<CanteenInventoryPanel overview={canteenOverview} />);

    expect(screen.getByAltText('Foto Teh Pucuk Harum')).toHaveAttribute(
      'src',
      `/api/admin/canteen/${existingItemId}/photo?v=1`,
    );

    fireEvent.click(screen.getByRole('button', { name: /Input Barang Baru/i }));
    fireEvent.change(screen.getByLabelText(/Nama Barang/i), {
      target: { value: 'Le Minerale 600ml' },
    });
    fireEvent.change(screen.getByLabelText(/Stok Awal/i), {
      target: { value: '24' },
    });

    const fileInput = screen.getByLabelText(/Foto Produk/i) as HTMLInputElement;
    const sampleFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'le-minerale.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [sampleFile] } });

    fireEvent.click(screen.getByRole('button', { name: 'Simpan Barang' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/admin/canteen/${createdItemId}/photo`,
        expect.objectContaining({ method: 'POST' }),
      );
    });
    await waitFor(() => {
      expect(screen.getByAltText('Foto Le Minerale 600ml')).toHaveAttribute(
        'src',
        `/api/admin/canteen/${createdItemId}/photo?v=2`,
      );
    });
  });

  it('menghitung stok kantin harian yang berbeda per tanggal dan membangun PDF laporan penjualan kantin', async () => {
    const mock = createInventoryMockPool();
    const today = getJakartaParts(new Date()).localDate;
    const yesterday = addIsoDays(today, -1);

    const created = await createCanteenItem(
      adminUser,
      {
        name: 'Mizone Cranberry',
        category: 'Minuman',
        unit: 'botol',
        initialStock: 20,
        minStock: 5,
        stockDate: yesterday,
      },
      {},
      mock.pool,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    await adjustCanteenStock(
      adminUser,
      {
        itemId: created.data.id,
        movementType: 'OUT',
        quantity: 6,
        reason: 'Terjual di Kantin',
        stockDate: yesterday,
      },
      {},
      mock.pool,
    );

    await adjustCanteenStock(
      adminUser,
      {
        itemId: created.data.id,
        movementType: 'OUT',
        quantity: 4,
        reason: 'Terjual di Kantin',
        stockDate: today,
      },
      {},
      mock.pool,
    );

    const yesterdayOverview = await getCanteenInventoryOverview(
      adminUser,
      { date: yesterday },
      mock.pool,
    );
    expect(yesterdayOverview.ok).toBe(true);
    if (!yesterdayOverview.ok) return;
    expect(yesterdayOverview.data.items[0]).toMatchObject({
      openingStock: 0,
      dayIn: 20,
      dayOut: 6,
      closingStock: 14,
      currentStock: 10,
    });
    expect(yesterdayOverview.data.summary).toMatchObject({
      closingUnits: 14,
      todayInCount: 20,
      todayOutCount: 6,
    });

    const todayOverview = await getCanteenInventoryOverview(adminUser, { date: today }, mock.pool);
    expect(todayOverview.ok).toBe(true);
    if (!todayOverview.ok) return;
    expect(todayOverview.data.items[0]).toMatchObject({
      openingStock: 14,
      dayIn: 0,
      dayOut: 4,
      closingStock: 10,
      currentStock: 10,
    });
    expect(todayOverview.data.dailyRecap).toHaveLength(7);

    const pdfBuffer = buildCanteenSalesReportPdf(todayOverview.data, { exportedByRole: 'admin' });
    const pdfText = pdfBuffer.toString('latin1');
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText).toContain('LAPORAN PENJUALAN & STOK KANTIN');
    expect(pdfText).toContain('Mizone Cranberry');
    expect(pdfText).toContain('%%EOF');
  });

  it('menghitung laporan stok air dus harian setiap hari termasuk hari tanpa mutasi dan menampilkannya di UI', async () => {
    const mock = createInventoryMockPool({ initialWaterCartons: 0 });
    const today = getJakartaParts(new Date()).localDate;
    const yesterday = addIsoDays(today, -1);
    const twoDaysAgo = addIsoDays(today, -2);

    await adjustWaterStock(
      adminUser,
      { movementType: 'IN', quantity: 25, notes: 'Restock 2 hari lalu', stockDate: twoDaysAgo },
      {},
      mock.pool,
    );
    await adjustWaterStock(
      adminUser,
      { movementType: 'OUT', quantity: 5, notes: 'Terpakai turnamen', stockDate: yesterday },
      {},
      mock.pool,
    );
    // Hari ini sengaja TIDAK ada mutasi sama sekali ("meskipun ada yang berkurang atau tidak")

    const waterToday = await getWaterStockOverview(adminUser, { date: today }, mock.pool);
    expect(waterToday.ok).toBe(true);
    if (!waterToday.ok) return;

    expect(waterToday.data.dailyRecap).toHaveLength(7);
    const recapToday = waterToday.data.dailyRecap?.find((r) => r.date === today);
    const recapYesterday = waterToday.data.dailyRecap?.find((r) => r.date === yesterday);
    const recapTwoDaysAgo = waterToday.data.dailyRecap?.find((r) => r.date === twoDaysAgo);

    expect(recapTwoDaysAgo).toMatchObject({
      openingCartons: 0,
      inCartons: 25,
      totalOutCartons: 0,
      closingCartons: 25,
    });
    expect(recapYesterday).toMatchObject({
      openingCartons: 25,
      inCartons: 0,
      manualOutCartons: 5,
      closingCartons: 20,
    });
    expect(recapToday).toMatchObject({
      openingCartons: 20,
      inCartons: 0,
      totalOutCartons: 0,
      closingCartons: 20,
    });

    const { unmount } = render(<WaterStockPanel overview={waterToday.data} />);
    expect(screen.getByText(/Laporan Stok Air Harian \(7 Hari Terakhir\)/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Tidak ada mutasi/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Ada mutasi/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByLabelText('Pilih tanggal stok')).toHaveValue(today);
    unmount();

    const canteenToday = await getCanteenInventoryOverview(adminUser, { date: today }, mock.pool);
    expect(canteenToday.ok).toBe(true);
    if (!canteenToday.ok) return;
    render(<CanteenInventoryPanel overview={canteenToday.data} />);
    expect(screen.getByRole('link', { name: /Export PDF Harian/i })).toHaveAttribute(
      'href',
      `/api/admin/canteen/export?date=${today}`,
    );
    expect(screen.getByRole('link', { name: /Export PDF 7 Hari/i })).toBeInTheDocument();
  });
});
