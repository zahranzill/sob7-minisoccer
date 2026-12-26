import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import type { AuthUser } from '@/modules/auth/session';
import * as inventoryActions from '@/modules/inventory/actions';
import { addIsoDays } from '@/lib/format';
import { getJakartaParts } from '@/modules/booking/pricing';
import {
  buildCanteenSalesReportCsv,
  buildCanteenSalesReportXlsx,
} from '@/modules/inventory/canteen-export';
import { buildCanteenSalesReportPdf } from '@/modules/inventory/canteen-pdf';
import {
  buildWaterStockReportCsv,
  buildWaterStockReportXlsx,
} from '@/modules/inventory/water-export';
import { buildWaterStockReportPdf } from '@/modules/inventory/water-pdf';
import {
  adjustCanteenStock,
  adjustWaterStock,
  computeBookingWaterCartons,
  createCanteenItem,
  createCanteenSale,
  deductBookingWaterInTx,
  deleteCanteenItem,
  getCanteenInventoryOverview,
  getWaterStockOverview,
  removeCanteenItemPhoto,
  resetAllCanteenStock,
  resetCanteenItemStock,
  resetWaterStock,
  updateCanteenItem,
  updateCanteenSalePaymentMethod,
  uploadCanteenItemPhoto,
  type CanteenInventoryOverview,
  type WaterStockOverview,
} from '@/modules/inventory/service';
import { CanteenInventoryPanel } from '@/components/admin/canteen-inventory-panel';
import { OwnerCanteenStockPanel } from '@/components/admin/owner-canteen-stock-panel';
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
    unit_price?: number;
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
  const canteenItems = [...(options?.initialCanteenItems ?? [])].map((i) => ({
    ...i,
    unit_price: i.unit_price ?? 0,
  }));
  const canteenSales: Array<{
    id: string;
    receipt_code: string;
    customer_name: string;
    payment_method: 'cash' | 'transfer' | 'qris';
    total_amount: number;
    paid_amount: number;
    change_amount: number;
    notes: string | null;
    sale_date: string;
    cashier_id: string | null;
    cashier_name: string | null;
    created_at: Date;
  }> = [];
  const canteenSaleItems: Array<{
    id: string;
    sale_id: string;
    item_id: string | null;
    item_name: string;
    item_unit: string;
    unit_price: number;
    quantity: number;
    subtotal: number;
    created_at: Date;
  }> = [];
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
    sale_id?: string | null;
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
      if (norm.includes('AND id <> $2')) {
        const [name, itemId] = params as [string, string];
        const dup = canteenItems.find(
          (item) =>
            item.id !== itemId && item.name.trim().toLowerCase() === name.trim().toLowerCase(),
        );
        return ok(dup ? [{ id: dup.id }] : [], dup ? 1 : 0);
      }
      const [name] = params as [string];
      const dup = canteenItems.find(
        (item) => item.name.trim().toLowerCase() === name.trim().toLowerCase(),
      );
      return ok(dup ? [{ id: dup.id }] : [], dup ? 1 : 0);
    }

    if (norm.startsWith('INSERT INTO canteen_items')) {
      const [name, category, unit, unitPrice, currentStock, minStock, notes] = params as [
        string,
        string,
        string,
        number,
        number,
        number,
        string | null,
      ];
      const row = {
        id: `11111111-1111-4111-8111-00000000000${canteenItems.length + 1}`,
        name,
        category,
        unit,
        unit_price: unitPrice,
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

    if (norm.includes('FROM canteen_items WHERE id = ANY($1::uuid[])')) {
      const [ids] = params as [string[]];
      const rows = canteenItems
        .filter((item) => ids.includes(item.id))
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((item) => ({ ...item }));
      return ok(rows, rows.length);
    }

    if (norm.startsWith('UPDATE canteen_items SET name = $1')) {
      const [name, category, unit, unitPrice, minStock, notes, isActive, itemId] = params as [
        string,
        string,
        string,
        number,
        number,
        string | null,
        boolean,
        string,
      ];
      const found = canteenItems.find((item) => item.id === itemId);
      if (found) {
        found.name = name;
        found.category = category;
        found.unit = unit;
        found.unit_price = unitPrice;
        found.min_stock = minStock;
        found.notes = notes;
        found.is_active = isActive;
        found.updated_at = new Date();
      }
      return ok(found ? [{ ...found }] : [], found ? 1 : 0);
    }

    if (norm.startsWith('INSERT INTO canteen_sales')) {
      const [
        receiptCode,
        customerName,
        paymentMethod,
        totalAmount,
        paidAmount,
        changeAmount,
        notes,
        saleDate,
        cashierId,
        cashierName,
      ] = params as [
        string,
        string,
        'cash' | 'transfer' | 'qris',
        number,
        number,
        number,
        string | null,
        string,
        string | null,
        string | null,
      ];
      const saleRow = {
        id: `22222222-2222-4222-8222-00000000000${canteenSales.length + 1}`,
        receipt_code: receiptCode,
        customer_name: customerName,
        payment_method: paymentMethod,
        total_amount: totalAmount,
        paid_amount: paidAmount,
        change_amount: changeAmount,
        notes,
        sale_date: saleDate,
        cashier_id: cashierId,
        cashier_name: cashierName,
        created_at: new Date(),
      };
      canteenSales.push(saleRow);
      return ok([saleRow], 1);
    }

    if (norm.startsWith('INSERT INTO canteen_sale_items')) {
      const [saleId, itemId, itemName, itemUnit, unitPrice, quantity, subtotal] = params as [
        string,
        string | null,
        string,
        string,
        number,
        number,
        number,
      ];
      const lineRow = {
        id: `sline-${canteenSaleItems.length + 1}`,
        sale_id: saleId,
        item_id: itemId,
        item_name: itemName,
        item_unit: itemUnit,
        unit_price: unitPrice,
        quantity,
        subtotal,
        created_at: new Date(),
      };
      canteenSaleItems.push(lineRow);
      return ok([lineRow], 1);
    }

    if (norm.includes('FROM canteen_sales WHERE id = $1 FOR UPDATE')) {
      const [saleId] = params as [string];
      const found = canteenSales.find((s) => s.id === saleId);
      return ok(found ? [{ ...found }] : [], found ? 1 : 0);
    }

    if (norm.startsWith('UPDATE canteen_sales SET payment_method = $1')) {
      const [paymentMethod, paidAmount, changeAmount, saleId] = params as [
        'cash' | 'transfer' | 'qris',
        number,
        number,
        string,
      ];
      const found = canteenSales.find((s) => s.id === saleId);
      if (found) {
        found.payment_method = paymentMethod;
        found.paid_amount = paidAmount;
        found.change_amount = changeAmount;
      }
      return ok(found ? [{ ...found }] : [], found ? 1 : 0);
    }

    if (norm.includes('FROM canteen_sales WHERE sale_date >= $1::date AND sale_date <= $2::date')) {
      const [fromDate, toDate] = params as [string, string];
      const rows = canteenSales.filter((s) => s.sale_date >= fromDate && s.sale_date <= toDate);
      return ok(rows, rows.length);
    }

    if (norm.includes('FROM canteen_sales WHERE sale_date >= $1::date GROUP BY sale_date')) {
      const [sinceDate] = params as [string];
      const buckets = new Map<string, { sale_date: string; revenue: number; transactions_count: number }>();
      for (const s of canteenSales) {
        if (s.sale_date < sinceDate) continue;
        const cur = buckets.get(s.sale_date) ?? {
          sale_date: s.sale_date,
          revenue: 0,
          transactions_count: 0,
        };
        cur.revenue += s.total_amount;
        cur.transactions_count += 1;
        buckets.set(s.sale_date, cur);
      }
      const rows = Array.from(buckets.values());
      return ok(rows, rows.length);
    }

    if (norm.includes('FROM canteen_sale_items WHERE sale_id = ANY($1::uuid[])')) {
      const [saleIds] = params as [string[]];
      const rows = canteenSaleItems.filter((l) => saleIds.includes(l.sale_id));
      return ok(rows, rows.length);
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
          sale_id: (params[9] as string | null | undefined) ?? null,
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
      const [fromDate, toDate] = params as [string, string | undefined];
      const effectiveTo = toDate ?? fromDate;
      const filtered = waterMovements
        .filter((m) => m.stock_date >= fromDate && m.stock_date <= effectiveTo)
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

  it('menampilkan Pengelolaan Kantin dan Stok Air per Dus di bawah Laporan pada sidebar Admin, dan menampilkan Pengelolaan Kantin di Owner tanpa Stok Air per Dus', () => {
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

    expect(screen.getByRole('link', { name: /Pengelolaan Kantin/i })).toHaveAttribute(
      'href',
      '/admin/kantin',
    );
    expect(screen.queryByRole('link', { name: /Stok Air per Dus/i })).not.toBeInTheDocument();
  });

  it('merender OwnerCanteenStockPanel dengan filter harian, bulanan, dan rentang tanggal serta stok periode historis tanpa tombol kasir/ubah stok', () => {
    const nowIso = new Date().toISOString();
    render(
      <OwnerCanteenStockPanel
        items={[
          {
            id: 'item-1',
            name: 'Air Mineral 600ml',
            category: 'Minuman',
            unit: 'botol',
            unitPrice: 5000,
            currentStock: 24,
            openingStock: 10,
            dayIn: 20,
            dayOut: 6,
            closingStock: 24,
            minStock: 5,
            notes: null,
            isActive: true,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          {
            id: 'item-2',
            name: 'Kacang Panggang',
            category: 'Makanan Ringan',
            unit: 'bungkus',
            unitPrice: 8000,
            currentStock: 10,
            openingStock: 8,
            dayIn: 0,
            dayOut: 5,
            closingStock: 3,
            minStock: 5,
            notes: null,
            isActive: true,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          {
            id: 'item-3',
            name: 'Pocari Sweat',
            category: 'Minuman',
            unit: 'botol',
            unitPrice: 9000,
            currentStock: 0,
            openingStock: 4,
            dayIn: 0,
            dayOut: 4,
            closingStock: 0,
            minStock: 4,
            notes: null,
            isActive: true,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        ]}
        period={{
          mode: 'daily',
          fromDate: '2026-12-10',
          toDate: '2026-12-10',
          label: 'Harian (2026-12-10)',
          selectedDate: '2026-12-10',
          selectedMonth: '2026-12',
          selectedFrom: '2026-12-04',
          selectedTo: '2026-12-10',
        }}
      />,
    );

    expect(screen.getByText('Air Mineral 600ml')).toBeInTheDocument();
    expect(screen.getByText('Kacang Panggang')).toBeInTheDocument();
    expect(screen.getByText('Pocari Sweat')).toBeInTheDocument();
    expect(screen.getByText('Tanggal: 2026-12-10')).toBeInTheDocument();
    expect(screen.getByText('Stok Akhir Periode')).toBeInTheDocument();

    // Ubah filter periode ke Bulanan & Rentang Tanggal
    const modeSelect = screen.getByLabelText('Periode Stok');
    fireEvent.change(modeSelect, { target: { value: 'monthly' } });
    expect(screen.getByLabelText('Bulan')).toHaveValue('2026-12');
    fireEvent.change(modeSelect, { target: { value: 'range' } });
    expect(screen.getByLabelText('Dari')).toHaveValue('2026-12-04');
    expect(screen.getByLabelText('Sampai')).toHaveValue('2026-12-10');

    // Filter status stok menggunakan closingStock periode historis: Menipis (Kacang Panggang = 3)
    fireEvent.click(screen.getByRole('button', { name: /Menipis \(1\)/i }));
    expect(screen.getByText('Kacang Panggang')).toBeInTheDocument();
    expect(screen.queryByText('Air Mineral 600ml')).not.toBeInTheDocument();

    // Reset ke Semua lalu filter kategori Minuman
    fireEvent.click(screen.getByRole('button', { name: /Semua \(3\)/i }));
    fireEvent.change(screen.getByLabelText('Filter kategori barang'), {
      target: { value: 'Minuman' },
    });
    expect(screen.getByText('Air Mineral 600ml')).toBeInTheDocument();
    expect(screen.queryByText('Kacang Panggang')).not.toBeInTheDocument();

    // Tidak ada kontrol kasir/mutasi pada halaman Owner
    expect(screen.queryByText(/Input Barang Baru/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Bayar & Cetak Struk/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Reset Semua/i)).not.toBeInTheDocument();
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
  it('merender Kasir Penjualan Kantin beserta harga produk, penjumlahan otomatis, nama pelanggan, pembayaran, dan struk thermal', async () => {
    const overview: CanteenInventoryOverview = {
      items: [
        {
          id: '11111111-1111-4111-8111-000000000001',
          name: 'Teh Pucuk Harum',
          category: 'Minuman',
          unit: 'botol',
          unitPrice: 6_000,
          currentStock: 12,
          minStock: 5,
          notes: 'Kulkas depan',
          isActive: true,
          createdAt: '2026-12-02T01:00:00Z',
          updatedAt: '2026-12-02T01:00:00Z',
        },
        {
          id: '11111111-1111-4111-8111-000000000002',
          name: 'Pocari Sweat',
          category: 'Minuman',
          unit: 'botol',
          unitPrice: 9_000,
          currentStock: 8,
          minStock: 3,
          notes: null,
          isActive: true,
          createdAt: '2026-12-02T01:00:00Z',
          updatedAt: '2026-12-02T01:00:00Z',
        },
      ],
      movements: [],
      sales: [],
      summary: {
        totalItems: 2,
        activeItems: 2,
        totalUnits: 20,
        lowStockCount: 0,
        outOfStockCount: 0,
        todayInCount: 0,
        todayOutCount: 0,
        todayRevenue: 0,
        todayTransactionsCount: 0,
      },
    };

    const saleSpy = vi.spyOn(inventoryActions, 'createCanteenSaleAction').mockResolvedValue({
      ok: true,
      data: {
        sale: {
          id: 'sale-ui-1',
          receiptCode: 'KNT-POS001',
          customerName: 'Tim Garuda FC',
          paymentMethod: 'cash',
          totalAmount: 21_000,
          paidAmount: 50_000,
          changeAmount: 29_000,
          notes: null,
          saleDate: '2026-12-13',
          cashierName: 'Admin Kasir',
          createdAt: '2026-12-13T06:00:00Z',
          items: [
            {
              id: 'line-1',
              saleId: 'sale-ui-1',
              itemId: '11111111-1111-4111-8111-000000000001',
              itemName: 'Teh Pucuk Harum',
              itemUnit: 'botol',
              unitPrice: 6_000,
              quantity: 2,
              subtotal: 12_000,
            },
            {
              id: 'line-2',
              saleId: 'sale-ui-1',
              itemId: '11111111-1111-4111-8111-000000000002',
              itemName: 'Pocari Sweat',
              itemUnit: 'botol',
              unitPrice: 9_000,
              quantity: 1,
              subtotal: 9_000,
            },
          ],
        },
        updatedItems: [
          { ...overview.items[0]!, currentStock: 10 },
          { ...overview.items[1]!, currentStock: 7 },
        ],
      },
      message: 'Pembayaran struk KNT-POS001 (Tim Garuda FC) berhasil dicatat.',
    });

    const adjustSpy = vi.spyOn(inventoryActions, 'adjustCanteenStockAction').mockResolvedValue({
      ok: true,
      data: {
        ...overview.items[0]!,
        currentStock: 9,
      },
      message: 'Stok berhasil dikurangi.',
    });

    render(<CanteenInventoryPanel overview={overview} />);

    expect(screen.getByText(/Kasir Penjualan & Pembayaran Kantin/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Pilih Produk & Keranjang Belanja' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Data Pelanggan & Pembayaran' })).toBeInTheDocument();
    expect(screen.queryByTestId('canteen-stock-table-section')).not.toBeInTheDocument();
    expect(screen.getByText(/Total Tagihan Kantin/i)).toBeInTheDocument();
    expect(screen.getAllByText('Teh Pucuk Harum').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Rp\s*6\.000/).length).toBeGreaterThanOrEqual(1);

    // Pastikan urutan tata letak di tab Penjualan Barang: 1. Card Produk -> 2. Data Pelanggan & Pembayaran
    const cardGrid = screen.getByTestId('canteen-product-card-grid');
    const paymentSection = screen.getByTestId('canteen-payment-section');
    expect(
      Boolean(cardGrid.compareDocumentPosition(paymentSection) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(cardGrid.querySelector('button[aria-label="Jual Teh Pucuk Harum"]')).not.toBeNull();

    // Tambah 2 Teh Pucuk (Rp12.000) + 1 Pocari Sweat (Rp9.000) dari card produk => otomatis total Rp 21.000
    fireEvent.click(screen.getByRole('button', { name: 'Jual Teh Pucuk Harum' }));
    fireEvent.click(screen.getByRole('button', { name: 'Jual Teh Pucuk Harum' }));
    fireEvent.click(screen.getByRole('button', { name: 'Jual Pocari Sweat' }));

    expect(screen.getByTestId('canteen-pos-total')).toHaveTextContent(/Rp\s*21\.000/);
    expect(screen.getByRole('button', { name: /Kosongkan/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nama Pelanggan/i), {
      target: { value: 'Tim Garuda FC' },
    });
    fireEvent.change(screen.getByLabelText(/Uang Diterima/i), {
      target: { value: '50000' },
    });
    expect(screen.getByText(/Rp\s*29\.000/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Bayar & Cetak Struk/i }));

    await waitFor(() => {
      expect(saleSpy).toHaveBeenCalledWith({
        customerName: 'Tim Garuda FC',
        paymentMethod: 'cash',
        paidAmount: 50_000,
        notes: undefined,
        items: [
          { itemId: '11111111-1111-4111-8111-000000000001', quantity: 2 },
          { itemId: '11111111-1111-4111-8111-000000000002', quantity: 1 },
        ],
      });
    });

    // Dialog cetak struk thermal kantin otomatis terbuka dengan nama pelanggan
    await waitFor(() => {
      expect(screen.getByTestId('thermal-receipt-preview')).toHaveTextContent('Tim Garuda FC');
      expect(screen.getByTestId('thermal-receipt-preview')).toHaveTextContent('KNT-POS001');
      expect(screen.getByRole('button', { name: /Cetak Struk \(Printer Desktop\)/i })).toBeInTheDocument();
    });

    // Tutup dialog struk, buka tab Daftar Barang & Stok, pastikan tombol Jual tidak ada di tabel Kelola Stok, lalu uji Keluar manual
    fireEvent.click(screen.getByRole('button', { name: /Close/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Daftar Barang & Stok/i }));
    const stockTableSection = screen.getByTestId('canteen-stock-table-section');
    expect(screen.getByRole('heading', { name: 'Daftar Barang & Kelola Stok' })).toBeInTheDocument();
    expect(stockTableSection.querySelector('button[aria-label^="Jual "]')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Keluar' })[0]!);
    expect(screen.queryByRole('option', { name: 'Terjual di Kantin' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Rusak / Kedaluwarsa' })).toBeInTheDocument();
    const qtyInput = screen.getByLabelText(/Jumlah Keluar/i);
    fireEvent.change(qtyInput, { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kurangi Stok' }));

    await waitFor(() => {
      expect(adjustSpy).toHaveBeenCalledWith({
        itemId: '11111111-1111-4111-8111-000000000001',
        movementType: 'OUT',
        quantity: 1,
        reason: 'Rusak / Kedaluwarsa',
        notes: undefined,
      });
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

    fireEvent.click(screen.getByRole('tab', { name: /Daftar Barang & Stok/i }));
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

    // Foto produk tampil pada card produk persegi di etalase penjualan
    expect(screen.getByAltText('Produk Teh Pucuk Harum')).toHaveAttribute(
      'src',
      `/api/admin/canteen/${existingItemId}/photo?v=1`,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Daftar Barang & Stok/i }));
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
    expect(screen.getByRole('link', { name: /Export PDF/i })).toHaveAttribute(
      'href',
      `/api/admin/water-stock/export?format=pdf&mode=daily&date=${today}`,
    );
    expect(screen.getByRole('link', { name: /Export Excel/i })).toHaveAttribute(
      'href',
      `/api/admin/water-stock/export?format=xlsx&mode=daily&date=${today}`,
    );
    expect(screen.getByRole('link', { name: /Export CSV/i })).toHaveAttribute(
      'href',
      `/api/admin/water-stock/export?format=csv&mode=daily&date=${today}`,
    );
    expect(screen.getAllByText(/Tidak ada mutasi/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Ada mutasi/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByLabelText('Pilih tanggal stok')).toHaveValue(today);

    const waterPeriodSelect = screen.getByLabelText(/^Periode$/i) as HTMLSelectElement;
    expect(waterPeriodSelect.value).toBe('daily');
    fireEvent.change(waterPeriodSelect, { target: { value: 'monthly' } });
    expect(screen.getByLabelText(/^Bulan$/i)).toHaveValue(today.slice(0, 7));
    fireEvent.change(waterPeriodSelect, { target: { value: 'range' } });
    expect(screen.getByLabelText(/Dari Tanggal/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Sampai Tanggal/i)).toBeInTheDocument();
    unmount();

    const waterRangeRes = await getWaterStockOverview(
      adminUser,
      { date: today, fromDate: twoDaysAgo, toDate: today },
      mock.pool,
    );
    expect(waterRangeRes.ok).toBe(true);
    if (!waterRangeRes.ok) return;
    expect(waterRangeRes.data.fromDate).toBe(twoDaysAgo);
    expect(waterRangeRes.data.toDate).toBe(today);
    expect(waterRangeRes.data.selectedDaySummary).toMatchObject({
      openingCartons: 0,
      inCartons: 25,
      manualOutCartons: 5,
      closingCartons: 20,
    });

    const { unmount: unmountWaterRange } = render(
      <WaterStockPanel
        overview={waterRangeRes.data}
        period={{
          mode: 'range',
          fromDate: twoDaysAgo,
          toDate: today,
          selectedDate: today,
          selectedMonth: today.slice(0, 7),
          selectedFrom: twoDaysAgo,
          selectedTo: today,
        }}
      />,
    );
    expect(screen.getByRole('link', { name: /Export PDF/i })).toHaveAttribute(
      'href',
      `/api/admin/water-stock/export?format=pdf&mode=range&from=${twoDaysAgo}&to=${today}`,
    );
    expect(screen.getByRole('link', { name: /Export Excel/i })).toHaveAttribute(
      'href',
      `/api/admin/water-stock/export?format=xlsx&mode=range&from=${twoDaysAgo}&to=${today}`,
    );
    expect(screen.getByRole('link', { name: /Export CSV/i })).toHaveAttribute(
      'href',
      `/api/admin/water-stock/export?format=csv&mode=range&from=${twoDaysAgo}&to=${today}`,
    );
    unmountWaterRange();

    const waterPdf = buildWaterStockReportPdf(waterRangeRes.data, {
      exportedByRole: 'admin',
      now: new Date('2026-12-10T10:00:00Z'),
    });
    const waterPdfText = waterPdf.toString('latin1');
    expect(waterPdfText.startsWith('%PDF-1.4\n')).toBe(true);
    expect(waterPdfText.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(waterPdfText).toContain('LAPORAN STOK AIR MINERAL PER DUS');
    expect(waterPdfText).toContain('Rekapitulasi Harian Stok Air per Dus');
    expect(waterPdfText).toContain('Alokasi Air Mineral per Booking');

    const waterCsv = buildWaterStockReportCsv(waterRangeRes.data);
    expect(waterCsv).toContain('Laporan Pengelolaan Stok Air per Dus SOB.7 Mini Soccer');
    expect(waterCsv).toContain(`${twoDaysAgo} s/d ${today}`);
    const waterXlsx = buildWaterStockReportXlsx(waterRangeRes.data);
    expect(waterXlsx.subarray(0, 2).toString('ascii')).toBe('PK');

    const canteenToday = await getCanteenInventoryOverview(adminUser, { date: today }, mock.pool);
    expect(canteenToday.ok).toBe(true);
    if (!canteenToday.ok) return;
    render(
      <CanteenInventoryPanel
        overview={canteenToday.data}
        period={{
          mode: 'monthly',
          fromDate: `${today.slice(0, 7)}-01`,
          toDate: today,
          selectedDate: today,
          selectedMonth: today.slice(0, 7),
          selectedFrom: twoDaysAgo,
          selectedTo: today,
        }}
      />,
    );
    const canteenPeriodSelect = screen.getByLabelText(/^Periode$/i) as HTMLSelectElement;
    expect(canteenPeriodSelect.value).toBe('monthly');
    expect(screen.getByRole('link', { name: /Export PDF/i })).toHaveAttribute(
      'href',
      `/api/admin/canteen/export?format=pdf&mode=monthly&month=${today.slice(0, 7)}`,
    );
    expect(screen.getByRole('link', { name: /Export Excel/i })).toHaveAttribute(
      'href',
      `/api/admin/canteen/export?format=xlsx&mode=monthly&month=${today.slice(0, 7)}`,
    );
    expect(screen.getByRole('link', { name: /Export CSV/i })).toHaveAttribute(
      'href',
      `/api/admin/canteen/export?format=csv&mode=monthly&month=${today.slice(0, 7)}`,
    );

    const canteenCsv = buildCanteenSalesReportCsv(canteenToday.data);
    expect(canteenCsv).toContain('Laporan Pengelolaan Kantin & Kasir SOB.7 Mini Soccer');
    const canteenXlsx = buildCanteenSalesReportXlsx(canteenToday.data);
    expect(canteenXlsx.subarray(0, 2).toString('ascii')).toBe('PK');
  });

  it('menyimpan harga produk kantin dan memproses transaksi penjualan kasir multi-item dengan total otomatis & potongan stok', async () => {
    const mock = createInventoryMockPool();

    const p1 = await createCanteenItem(
      adminUser,
      {
        name: 'Aqua 600ml',
        category: 'Minuman',
        unit: 'botol',
        unitPrice: 5_000,
        initialStock: 10,
        minStock: 3,
      },
      {},
      mock.pool,
    );
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;
    expect(p1.data.unitPrice).toBe(5_000);

    const p1Updated = await updateCanteenItem(
      adminUser,
      {
        itemId: p1.data.id,
        name: 'Aqua 600ml',
        category: 'Minuman',
        unit: 'botol',
        unitPrice: 6_000,
        minStock: 3,
        isActive: true,
      },
      {},
      mock.pool,
    );
    expect(p1Updated.ok).toBe(true);
    if (p1Updated.ok) {
      expect(p1Updated.data.unitPrice).toBe(6_000);
    }

    const p2 = await createCanteenItem(
      adminUser,
      {
        name: 'Kopi Cup',
        category: 'Minuman',
        unit: 'gelas',
        unitPrice: 8_000,
        initialStock: 5,
        minStock: 2,
      },
      {},
      mock.pool,
    );
    expect(p2.ok).toBe(true);
    if (!p2.ok) return;

    const sale = await createCanteenSale(
      adminUser,
      {
        customerName: 'Tim Persib Legend',
        paymentMethod: 'cash',
        paidAmount: 50_000,
        items: [
          { itemId: p1.data.id, quantity: 3 },
          { itemId: p2.data.id, quantity: 2 },
        ],
      },
      {},
      mock.pool,
    );
    expect(sale.ok).toBe(true);
    if (!sale.ok) return;

    // 3 * 6000 + 2 * 8000 = 18000 + 16000 = 34000; kembalian 16000
    expect(sale.data.sale.totalAmount).toBe(34_000);
    expect(sale.data.sale.paidAmount).toBe(50_000);
    expect(sale.data.sale.changeAmount).toBe(16_000);
    expect(sale.data.sale.customerName).toBe('Tim Persib Legend');
    expect(sale.data.sale.receiptCode).toMatch(/^KNT-/);

    const ov = await getCanteenInventoryOverview(adminUser, {}, mock.pool);
    expect(ov.ok).toBe(true);
    if (!ov.ok) return;
    expect(ov.data.summary.todayRevenue).toBe(34_000);
    expect(ov.data.summary.todayTransactionsCount).toBe(1);
    expect(ov.data.sales).toHaveLength(1);
    expect(ov.data.items.find((i) => i.id === p1.data.id)?.currentStock).toBe(7);
    expect(ov.data.items.find((i) => i.id === p2.data.id)?.currentStock).toBe(3);

    const overSale = await createCanteenSale(
      adminUser,
      {
        customerName: 'Pembeli Lebih',
        paymentMethod: 'cash',
        items: [{ itemId: p2.data.id, quantity: 10 }],
      },
      {},
      mock.pool,
    );
    expect(overSale).toMatchObject({ ok: false, status: 409, code: 'INSUFFICIENT_STOCK' });
  });

  it('memungkinkan hanya Admin mengubah metode bayar transaksi kantin dan menyinkronkan ringkasan omzet', async () => {
    const mock = createInventoryMockPool();
    const ownerUser: AuthUser = {
      ...adminUser,
      id: 'owner-1',
      role: 'owner',
      name: 'Owner',
    };

    const itemRes = await createCanteenItem(
      adminUser,
      {
        name: 'Pocari 500ml',
        category: 'Minuman',
        unit: 'botol',
        unitPrice: 10_000,
        initialStock: 10,
        minStock: 2,
      },
      {},
      mock.pool,
    );
    expect(itemRes.ok).toBe(true);
    if (!itemRes.ok) return;

    const saleRes = await createCanteenSale(
      adminUser,
      {
        customerName: 'Tim Kilat',
        paymentMethod: 'cash',
        paidAmount: 50_000,
        items: [{ itemId: itemRes.data.id, quantity: 3 }], // total 30.000, kembali 20.000
      },
      {},
      mock.pool,
    );
    expect(saleRes.ok).toBe(true);
    if (!saleRes.ok) return;
    const saleId = saleRes.data.sale.id;

    // Owner dan Customer ditolak (hanya Admin)
    await expect(
      updateCanteenSalePaymentMethod(
        ownerUser,
        { saleId, paymentMethod: 'qris' },
        {},
        mock.pool,
      ),
    ).resolves.toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });

    await expect(
      updateCanteenSalePaymentMethod(
        customerUser,
        { saleId, paymentMethod: 'qris' },
        {},
        mock.pool,
      ),
    ).resolves.toMatchObject({ ok: false, status: 403, code: 'FORBIDDEN' });

    // Metode sama ditolak
    await expect(
      updateCanteenSalePaymentMethod(
        adminUser,
        { saleId, paymentMethod: 'cash' },
        {},
        mock.pool,
      ),
    ).resolves.toMatchObject({ ok: false, status: 400, code: 'SAME_PAYMENT_METHOD' });

    // Ubah Tunai -> QRIS (kembalian di-reset ke 0)
    const toQris = await updateCanteenSalePaymentMethod(
      adminUser,
      { saleId, paymentMethod: 'qris', reason: 'Salah pencet tunai' },
      {},
      mock.pool,
    );
    expect(toQris).toMatchObject({
      ok: true,
      data: {
        fromMethod: 'cash',
        sale: {
          id: saleId,
          paymentMethod: 'qris',
          totalAmount: 30_000,
          paidAmount: 30_000,
          changeAmount: 0,
        },
      },
    });

    const ovQris = await getCanteenInventoryOverview(adminUser, {}, mock.pool);
    expect(ovQris.ok).toBe(true);
    if (!ovQris.ok) return;
    expect(ovQris.data.summary.todayCashRevenue).toBe(0);
    expect(ovQris.data.summary.todayQrisRevenue).toBe(30_000);
    expect(ovQris.data.summary.todayTransferRevenue).toBe(0);

    // Ubah QRIS -> Transfer Bank
    const toTransfer = await updateCanteenSalePaymentMethod(
      adminUser,
      { saleId, paymentMethod: 'transfer' },
      {},
      mock.pool,
    );
    expect(toTransfer).toMatchObject({
      ok: true,
      data: {
        fromMethod: 'qris',
        sale: { paymentMethod: 'transfer', paidAmount: 30_000, changeAmount: 0 },
      },
    });

    // Ubah Transfer -> Tunai dengan nominal kurang ditolak
    await expect(
      updateCanteenSalePaymentMethod(
        adminUser,
        { saleId, paymentMethod: 'cash', paidAmount: 10_000 },
        {},
        mock.pool,
      ),
    ).resolves.toMatchObject({ ok: false, status: 400, code: 'INSUFFICIENT_PAYMENT' });

    // Ubah Transfer -> Tunai dengan uang 50.000 -> kembalian 20.000
    const backCash = await updateCanteenSalePaymentMethod(
      adminUser,
      { saleId, paymentMethod: 'cash', paidAmount: 50_000 },
      {},
      mock.pool,
    );
    expect(backCash).toMatchObject({
      ok: true,
      data: {
        fromMethod: 'transfer',
        sale: { paymentMethod: 'cash', paidAmount: 50_000, changeAmount: 20_000 },
      },
    });

    expect(
      mock.auditLogs.filter((l) => l.action === 'CANTEEN_SALE_PAYMENT_METHOD_UPDATED'),
    ).toHaveLength(3);
  });

  it('menampilkan tombol dan modal Ubah Metode di tab Riwayat Transaksi kantin dan langsung menyinkronkan ringkasan', async () => {
    const saleId = '33333333-3333-4333-8333-000000000001';
    const baseSale = {
      id: saleId,
      receiptCode: 'KNT-CHG01',
      customerName: 'Tim Bintang',
      paymentMethod: 'qris' as const,
      totalAmount: 15_000,
      paidAmount: 15_000,
      changeAmount: 0,
      notes: null,
      saleDate: '2026-12-26',
      cashierName: 'Admin',
      createdAt: '2026-12-26T04:00:00Z',
      items: [
        {
          id: 'sl-chg-1',
          saleId,
          itemId: 'item-tab-1',
          itemName: 'Le Minerale 600ml',
          itemUnit: 'botol',
          unitPrice: 5_000,
          quantity: 3,
          subtotal: 15_000,
        },
      ],
    };

    const updateSpy = vi
      .spyOn(inventoryActions, 'updateCanteenSalePaymentMethodAction')
      .mockResolvedValue({
        ok: true,
        data: {
          fromMethod: 'qris',
          sale: {
            ...baseSale,
            paymentMethod: 'cash',
            paidAmount: 20_000,
            changeAmount: 5_000,
          },
        },
        message: 'Metode pembayaran struk KNT-CHG01 diubah menjadi Tunai.',
      });

    render(
      <CanteenInventoryPanel
        overview={{
          selectedDate: '2026-12-26',
          todayDate: '2026-12-26',
          items: [
            {
              id: 'item-tab-1',
              name: 'Le Minerale 600ml',
              category: 'Minuman',
              unit: 'botol',
              unitPrice: 5_000,
              currentStock: 18,
              minStock: 5,
              notes: null,
              isActive: true,
              createdAt: '2026-12-26T01:00:00Z',
              updatedAt: '2026-12-26T01:00:00Z',
            },
          ],
          sales: [baseSale],
          dailyRecap: [],
          movements: [],
          summary: {
            totalItems: 1,
            activeItems: 1,
            totalUnits: 18,
            lowStockCount: 0,
            outOfStockCount: 0,
            todayInCount: 0,
            todayOutCount: 3,
            todayRevenue: 15_000,
            todayCashRevenue: 0,
            todayTransferRevenue: 0,
            todayQrisRevenue: 15_000,
            todayTransactionsCount: 1,
          },
        }}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Riwayat Transaksi & Struk \(1\)/i }));
    expect(screen.getByText(/QRIS: Rp\s*15\.000/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ubah metode bayar KNT-CHG01' }));
    expect(screen.getByText(/Ubah Metode Bayar \(KNT-CHG01\)/i)).toBeInTheDocument();
    const saveBtn = screen.getByRole('button', { name: /Simpan Perubahan Metode/i });
    expect(saveBtn).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /^Tunai$/i }));
    expect(screen.getByTestId('canteen-edit-method-preview')).toHaveTextContent('Tunai');
    fireEvent.change(screen.getByLabelText(/Uang Tunai Diterima/i), {
      target: { value: '20000' },
    });
    expect(screen.getByText(/Kembalian: Rp\s*5\.000/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Alasan Perubahan/i), {
      target: { value: 'Salah input QRIS' },
    });

    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({
        saleId,
        paymentMethod: 'cash',
        paidAmount: 20_000,
        reason: 'Salah input QRIS',
      });
    });

    // Ringkasan metode bayar & baris transaksi langsung berubah ke Tunai
    await waitFor(() => {
      expect(screen.getByText(/Tunai: Rp\s*15\.000/)).toBeInTheDocument();
      expect(screen.getByText(/QRIS: Rp\s*0/)).toBeInTheDocument();
      expect(screen.getByText(/Bayar Rp\s*20\.000 · Kembali Rp\s*5\.000/)).toBeInTheDocument();
    });
  });

  it('memisahkan halaman pengelolaan kantin menjadi 5 tab (Penjualan Barang, Daftar Barang & Stok, Riwayat Transaksi, Rekap Stok, Riwayat Mutasi)', () => {
    render(
      <CanteenInventoryPanel
        overview={{
          selectedDate: '2026-12-19',
          todayDate: '2026-12-19',
          items: [
            {
              id: 'item-tab-1',
              name: 'Le Minerale 600ml',
              category: 'Minuman',
              unit: 'botol',
              unitPrice: 5_000,
              currentStock: 18,
              minStock: 5,
              notes: null,
              isActive: true,
              createdAt: '2026-12-19T01:00:00Z',
              updatedAt: '2026-12-19T01:00:00Z',
            },
          ],
          sales: [
            {
              id: 'sale-tab-1',
              receiptCode: 'KNT-TAB01',
              customerName: 'Tim Bintang',
              paymentMethod: 'qris',
              totalAmount: 15_000,
              paidAmount: 15_000,
              changeAmount: 0,
              notes: null,
              saleDate: '2026-12-19',
              cashierName: 'Admin',
              createdAt: '2026-12-19T04:00:00Z',
              items: [
                {
                  id: 'sl-1',
                  saleId: 'sale-tab-1',
                  itemId: 'item-tab-1',
                  itemName: 'Le Minerale 600ml',
                  itemUnit: 'botol',
                  unitPrice: 5_000,
                  quantity: 3,
                  subtotal: 15_000,
                },
              ],
            },
          ],
          dailyRecap: [
            {
              date: '2026-12-19',
              openingUnits: 21,
              inUnits: 0,
              outUnits: 3,
              closingUnits: 18,
              soldItemsCount: 1,
              movementCount: 1,
            },
          ],
          movements: [
            {
              id: 'mov-tab-1',
              itemId: 'item-tab-1',
              itemName: 'Le Minerale 600ml',
              itemUnit: 'botol',
              movementType: 'OUT',
              quantity: 3,
              stockBefore: 21,
              stockAfter: 18,
              reason: 'Penjualan Kasir (KNT-TAB01)',
              notes: null,
              stockDate: '2026-12-19',
              createdByName: 'Admin',
              createdAt: '2026-12-19T04:00:00Z',
            },
          ],
          summary: {
            totalItems: 1,
            activeItems: 1,
            totalUnits: 18,
            openingUnits: 21,
            closingUnits: 18,
            lowStockCount: 0,
            outOfStockCount: 0,
            todayInCount: 0,
            todayOutCount: 3,
            todayRevenue: 15_000,
            todayCashRevenue: 0,
            todayTransferRevenue: 0,
            todayQrisRevenue: 15_000,
            todayTransactionsCount: 1,
          },
        }}
      />,
    );

    // Tab 1 aktif secara default: menampilkan card produk & form pelanggan/pembayaran tanpa tabel kelola stok
    expect(screen.getByTestId('canteen-product-card-grid')).toBeInTheDocument();
    expect(screen.getByTestId('canteen-payment-section')).toBeInTheDocument();
    expect(screen.queryByTestId('canteen-stock-table-section')).not.toBeInTheDocument();

    // Pindah ke Tab 2: Daftar Barang & Stok
    fireEvent.click(screen.getByRole('tab', { name: /Daftar Barang & Stok \(1\)/i }));
    expect(screen.getByTestId('canteen-stock-table-section')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Daftar Barang & Kelola Stok' })).toBeInTheDocument();
    expect(screen.queryByTestId('canteen-product-card-grid')).not.toBeInTheDocument();

    // Pindah ke Tab 3: Riwayat Transaksi & Struk
    fireEvent.click(screen.getByRole('tab', { name: /Riwayat Transaksi & Struk \(1\)/i }));
    expect(screen.getByText('KNT-TAB01')).toBeInTheDocument();
    expect(screen.getByText('Tim Bintang')).toBeInTheDocument();

    // Pindah ke Tab 4: Rekap Stok
    fireEvent.click(screen.getByRole('tab', { name: /Rekap Stok \(1\)/i }));
    expect(
      screen.getByText(/Rekap Stok & Penjualan Kantin Per Hari \(7 Hari Terakhir\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText('21 unit')).toBeInTheDocument();

    // Pindah ke Tab 5: Riwayat Mutasi
    fireEvent.click(screen.getByRole('tab', { name: /Riwayat Mutasi \(1\)/i }));
    expect(screen.getByText('Penjualan Kasir (KNT-TAB01)')).toBeInTheDocument();
    expect(screen.getByText('-3 botol')).toBeInTheDocument();
  });
});
