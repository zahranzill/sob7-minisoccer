import { randomBytes } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { getAppPool } from '@/db/pool';
import { withDbContext } from '@/db/context';
import type { BookingStatus, PaymentStatus } from '@/db/types';
import { writeAuditLog } from '@/lib/audit';
import { addIsoDays, formatIdr } from '@/lib/format';
import {
  detectSupportedImageMimeType,
  MAX_IMAGE_UPLOAD_BYTES,
  sanitizeImageFileName,
} from '@/lib/image-upload';
import type { AuthUser } from '@/modules/auth/session';
import { getJakartaParts } from '@/modules/booking/pricing';
import { jakartaDateHourToDate, parseTstzrangeBounds } from '@/modules/booking/schedule';

export interface InventoryRequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export type InventoryServiceResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
      fieldErrors?: Record<string, string[]>;
    };

export type CanteenMovementType = 'IN' | 'OUT';

export interface CanteenItemRecord {
  id: string;
  name: string;
  category: string;
  unit: string;
  unitPrice?: number;
  currentStock: number;
  openingStock?: number;
  dayIn?: number;
  dayOut?: number;
  closingStock?: number;
  minStock: number;
  notes: string | null;
  isActive: boolean;
  hasPhoto?: boolean;
  photoUrl?: string | null;
  photoFileName?: string | null;
  photoUpdatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CanteenSalePaymentMethod = 'cash' | 'transfer' | 'qris';

export interface CanteenSaleItemRecord {
  id: string;
  saleId: string;
  itemId: string | null;
  itemName: string;
  itemUnit: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export interface CanteenSaleRecord {
  id: string;
  receiptCode: string;
  customerName: string;
  paymentMethod: CanteenSalePaymentMethod;
  totalAmount: number;
  paidAmount: number;
  changeAmount: number;
  notes: string | null;
  saleDate: string;
  cashierName: string | null;
  createdAt: string;
  items: CanteenSaleItemRecord[];
}

export interface CanteenMovementRecord {
  id: string;
  itemId: string;
  itemName: string;
  itemUnit: string;
  movementType: CanteenMovementType;
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  reason: string;
  notes: string | null;
  stockDate?: string;
  createdByName: string | null;
  createdAt: string;
}

export interface CanteenDailyRecapRow {
  date: string;
  openingUnits: number;
  inUnits: number;
  outUnits: number;
  closingUnits: number;
  movementCount: number;
  soldItemsCount: number;
  revenue?: number;
  transactionsCount?: number;
}

export interface CanteenInventoryOverview {
  selectedDate?: string;
  fromDate?: string;
  toDate?: string;
  todayDate?: string;
  items: CanteenItemRecord[];
  movements: CanteenMovementRecord[];
  sales?: CanteenSaleRecord[];
  dailyRecap?: CanteenDailyRecapRow[];
  summary: {
    totalItems: number;
    activeItems: number;
    totalUnits: number;
    openingUnits?: number;
    closingUnits?: number;
    lowStockCount: number;
    outOfStockCount: number;
    todayInCount: number;
    todayOutCount: number;
    todayRevenue?: number;
    todayCashRevenue?: number;
    todayTransferRevenue?: number;
    todayQrisRevenue?: number;
    todayTransactionsCount?: number;
  };
}

export type WaterMovementType = 'IN' | 'OUT' | 'BOOKING_DEDUCTION';
export type WaterTriggerEvent = 'PAID' | 'CHECKED_IN' | 'MANUAL';

export interface WaterStockState {
  itemName: string;
  currentCartons: number;
  minAlertCartons: number;
  updatedAt: string;
}

export interface WaterMovementRecord {
  id: string;
  movementType: WaterMovementType;
  triggerEvent: WaterTriggerEvent | null;
  bookingId: string | null;
  bookingCode: string | null;
  bookingHours: number | null;
  requestedCartons: number;
  actualCartons: number;
  shortfallCartons: number;
  stockBefore: number;
  stockAfter: number;
  notes: string | null;
  stockDate?: string;
  createdByName: string | null;
  createdAt: string;
}

export interface WaterDailyRecapRow {
  date: string;
  openingCartons: number;
  inCartons: number;
  bookingDeductedCartons: number;
  manualOutCartons: number;
  totalOutCartons: number;
  shortfallCartons: number;
  closingCartons: number;
  bookingsCount: number;
}

export interface BookingWaterAllocationItem {
  bookingId: string;
  bookingCode: string;
  customerName: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  startAt: string;
  endAt: string;
  bookingHours: number;
  requiredCartons: number;
  deducted: boolean;
  triggerEvent: WaterTriggerEvent | null;
  actualCartons: number;
  shortfallCartons: number;
  deductedAt: string | null;
}

export interface WaterStockOverview {
  selectedDate?: string;
  fromDate?: string;
  toDate?: string;
  todayDate?: string;
  state: WaterStockState;
  selectedDaySummary?: WaterDailyRecapRow;
  dailyRecap?: WaterDailyRecapRow[];
  movements: WaterMovementRecord[];
  recentBookings: BookingWaterAllocationItem[];
  summary: {
    currentCartons: number;
    isLowStock: boolean;
    totalDeductedForBookings: number;
    totalShortfallCartons: number;
    totalRestocked: number;
    pendingAllocationBookingsCount: number;
    pendingAllocationCartons: number;
  };
}

export interface WaterDeductionResult {
  applied: boolean;
  alreadyDeducted: boolean;
  bookingId: string;
  bookingCode: string;
  hours: number;
  requestedCartons: number;
  actualDeductedCartons: number;
  shortfallCartons: number;
  stockBefore: number;
  stockAfter: number;
}

export interface InventoryDateFilterOptions {
  date?: string;
  fromDate?: string;
  toDate?: string;
}

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function resolveValidIsoDate(rawDate: string | undefined, fallbackDate: string): string {
  if (!rawDate || !ISO_DATE_REGEX.test(rawDate)) return fallbackDate;
  const [y, m, d] = rawDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    return fallbackDate;
  }
  return rawDate;
}

function resolveMutationStockDate(
  rawStockDate: string | undefined,
  now: Date = new Date(),
): { ok: true; stockDate: string; todayDate: string } | { ok: false; error: string } {
  const todayDate = getJakartaParts(now).localDate;
  if (!rawStockDate) {
    return { ok: true, stockDate: todayDate, todayDate };
  }
  const valid = resolveValidIsoDate(rawStockDate, '');
  if (!valid) {
    return { ok: false, error: 'Format tanggal stok harus YYYY-MM-DD.' };
  }
  if (valid > todayDate) {
    return {
      ok: false,
      error: 'Tidak dapat mencatat mutasi stok untuk tanggal yang akan datang.',
    };
  }
  return { ok: true, stockDate: valid, todayDate };
}

function enumerateIsoDatesDescending(endDate: string, days: number): string[] {
  const result: string[] = [];
  for (let i = 0; i < days; i += 1) {
    result.push(addIsoDays(endDate, -i));
  }
  return result;
}

function enumerateIsoDatesDescendingRange(
  fromDate: string,
  toDate: string,
  minDaysForSingleDay = 7,
  maxDays = 62,
): string[] {
  if (fromDate === toDate) {
    return enumerateIsoDatesDescending(toDate, minDaysForSingleDay);
  }
  const result: string[] = [];
  let cursor = toDate;
  while (cursor >= fromDate && result.length < maxDays) {
    result.push(cursor);
    cursor = addIsoDays(cursor, -1);
  }
  return result;
}

const optionalStockDateField = z
  .string()
  .regex(ISO_DATE_REGEX, 'Format tanggal harus YYYY-MM-DD')
  .optional();

const createCanteenItemSchema = z.object({
  name: z.string().trim().min(2, 'Nama barang minimal 2 karakter').max(120),
  category: z.string().trim().min(2, 'Kategori minimal 2 karakter').max(60).default('Minuman'),
  unit: z.string().trim().min(1, 'Satuan barang wajib diisi').max(30).default('pcs'),
  unitPrice: z.coerce
    .number()
    .int('Harga satuan harus bilangan bulat')
    .min(0, 'Harga produk tidak boleh negatif')
    .max(100_000_000)
    .default(0),
  initialStock: z.coerce
    .number()
    .int('Stok awal harus bilangan bulat')
    .min(0, 'Stok awal tidak boleh negatif')
    .max(100_000),
  minStock: z.coerce
    .number()
    .int('Batas minimum harus bilangan bulat')
    .min(0, 'Batas stok minimum tidak boleh negatif')
    .max(10_000)
    .default(5),
  notes: z.string().trim().max(240).optional(),
  stockDate: optionalStockDateField,
});

const adjustCanteenStockSchema = z.object({
  itemId: z.string().uuid('ID barang tidak valid'),
  movementType: z.enum(['IN', 'OUT']),
  quantity: z.coerce
    .number()
    .int('Jumlah harus bilangan bulat')
    .min(1, 'Jumlah barang minimal 1')
    .max(100_000),
  reason: z.string().trim().min(2, 'Alasan mutasi wajib diisi').max(80).default('MANUAL'),
  notes: z.string().trim().max(240).optional(),
  stockDate: optionalStockDateField,
});

const updateCanteenItemSchema = z.object({
  itemId: z.string().uuid('ID barang tidak valid'),
  name: z.string().trim().min(2, 'Nama barang minimal 2 karakter').max(120),
  category: z.string().trim().min(2, 'Kategori minimal 2 karakter').max(60),
  unit: z.string().trim().min(1, 'Satuan barang wajib diisi').max(30),
  unitPrice: z.coerce
    .number()
    .int('Harga satuan harus bilangan bulat')
    .min(0, 'Harga produk tidak boleh negatif')
    .max(100_000_000)
    .default(0),
  minStock: z.coerce
    .number()
    .int('Batas minimum harus bilangan bulat')
    .min(0, 'Batas stok minimum tidak boleh negatif')
    .max(10_000),
  notes: z.string().trim().max(240).optional(),
  isActive: z.boolean().optional(),
});

const createCanteenSaleSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(1, 'Nama pelanggan wajib diisi agar tampil di struk')
    .max(120, 'Nama pelanggan maksimal 120 karakter'),
  paymentMethod: z.enum(['cash', 'transfer', 'qris']).default('cash'),
  paidAmount: z.coerce
    .number()
    .int('Nominal bayar harus bilangan bulat')
    .min(0, 'Nominal bayar tidak boleh negatif')
    .max(1_000_000_000)
    .optional(),
  notes: z.string().trim().max(240).optional(),
  stockDate: optionalStockDateField,
  items: z
    .array(
      z.object({
        itemId: z.string().uuid('ID produk kantin tidak valid'),
        quantity: z.coerce
          .number()
          .int('Jumlah beli harus bilangan bulat')
          .min(1, 'Jumlah beli minimal 1')
          .max(100_000),
      }),
    )
    .min(1, 'Pilih minimal 1 produk untuk dijual'),
});

const updateCanteenSalePaymentMethodSchema = z.object({
  saleId: z.string().uuid('ID transaksi kantin tidak valid'),
  paymentMethod: z.enum(['cash', 'transfer', 'qris']),
  paidAmount: z.preprocess(
    (v) => (v === undefined || v === null || v === '' ? undefined : v),
    z.coerce
      .number()
      .int('Nominal bayar harus bilangan bulat')
      .min(0, 'Nominal bayar tidak boleh negatif')
      .max(1_000_000_000)
      .optional(),
  ),
  reason: z.string().trim().max(240).optional(),
});

function formatCanteenMethodLabel(method: CanteenSalePaymentMethod): string {
  if (method === 'cash') return 'Tunai';
  if (method === 'qris') return 'QRIS';
  return 'Transfer Bank';
}

const adjustWaterStockSchema = z.object({
  movementType: z.enum(['IN', 'OUT']),
  quantity: z.coerce
    .number()
    .int('Jumlah dus harus bilangan bulat')
    .min(1, 'Jumlah minimal 1 dus')
    .max(100_000),
  notes: z.string().trim().max(240).optional(),
  stockDate: optionalStockDateField,
});

const updateWaterSettingsSchema = z.object({
  itemName: z.string().trim().min(2, 'Nama label air minimal 2 karakter').max(120),
  minAlertCartons: z.coerce
    .number()
    .int('Batas peringatan harus bilangan bulat')
    .min(0, 'Batas peringatan tidak boleh negatif')
    .max(10_000),
});

function assertAdminOnlyInventory(actor: AuthUser): InventoryServiceResult<never> | null {
  if (actor.role !== 'admin') {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Fitur ubah metode pembayaran kantin hanya dapat diakses oleh Admin.',
    };
  }
  return null;
}

function assertInventoryAccess(actor: AuthUser): InventoryServiceResult<never> | null {
  if (actor.role !== 'admin' && actor.role !== 'owner') {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Fitur pengelolaan stok hanya dapat diakses oleh staf Admin.',
    };
  }
  return null;
}

/**
 * Menghitung jumlah dus air minum untuk 1 booking:
 * Aturan venue: 1 dus air = 1 jam booking (2 jam = 2 dus).
 */
export function computeBookingWaterCartons(timeRange: string): number {
  const bounds = parseTstzrangeBounds(timeRange);
  if (!bounds) return 1;
  const hours = Math.round((bounds.endAt.getTime() - bounds.startAt.getTime()) / 3_600_000);
  return Math.max(1, hours);
}

/**
 * Memotong stok air per dus secara idempoten (sekali per booking) di dalam transaksi database
 * ketika pelanggan melakukan pelunasan (PAID) atau check-in (CHECKED_IN).
 * Tidak pernah memblokir transaksi check-in / pelunasan apabila stok fisik belum sempat di-input (0);
 * kekurangan dicatat di `shortfall_cartons` agar Admin segera melakukan restock.
 */
export async function deductBookingWaterInTx(params: {
  client: PoolClient;
  bookingId: string;
  bookingCode: string;
  timeRange: string;
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  triggerEvent: 'PAID' | 'CHECKED_IN';
  actorId: string | null;
  actorRole: 'admin' | 'owner' | 'system' | 'customer';
}): Promise<WaterDeductionResult> {
  const hours = computeBookingWaterCartons(params.timeRange);
  const requestedCartons = hours;

  const isBookingActive =
    params.bookingStatus !== 'EXPIRED' &&
    params.bookingStatus !== 'CANCELLED' &&
    params.bookingStatus !== 'NO_SHOW';
  const shouldDeduct =
    isBookingActive && (params.paymentStatus === 'PAID' || params.bookingStatus === 'CHECKED_IN');

  if (!shouldDeduct) {
    return {
      applied: false,
      alreadyDeducted: false,
      bookingId: params.bookingId,
      bookingCode: params.bookingCode,
      hours,
      requestedCartons,
      actualDeductedCartons: 0,
      shortfallCartons: 0,
      stockBefore: 0,
      stockAfter: 0,
    };
  }

  const existingRes = await params.client.query<{ id: string }>(
    `SELECT id
     FROM water_stock_movements
     WHERE booking_id = $1 AND movement_type = 'BOOKING_DEDUCTION'
     LIMIT 1`,
    [params.bookingId],
  );
  if (existingRes.rows[0]) {
    return {
      applied: false,
      alreadyDeducted: true,
      bookingId: params.bookingId,
      bookingCode: params.bookingCode,
      hours,
      requestedCartons,
      actualDeductedCartons: 0,
      shortfallCartons: 0,
      stockBefore: 0,
      stockAfter: 0,
    };
  }

  await params.client.query(
    `INSERT INTO water_stock_state (id, item_name, current_cartons, min_alert_cartons)
     VALUES (1, 'Air Mineral (Dus)', 0, 10)
     ON CONFLICT (id) DO NOTHING`,
  );

  const stateRes = await params.client.query<{ current_cartons: number }>(
    `SELECT current_cartons
     FROM water_stock_state
     WHERE id = 1
     FOR UPDATE`,
  );
  const stockBefore = Math.max(0, stateRes.rows[0]?.current_cartons ?? 0);
  const actualDeductedCartons = Math.min(stockBefore, requestedCartons);
  const shortfallCartons = requestedCartons - actualDeductedCartons;
  const stockAfter = stockBefore - actualDeductedCartons;

  if (actualDeductedCartons > 0) {
    await params.client.query(
      `UPDATE water_stock_state
       SET current_cartons = $1,
           updated_by = $2
       WHERE id = 1`,
      [stockAfter, params.actorId],
    );
  }

  const noteParts = [
    `Booking ${params.bookingCode} (${hours} jam = ${requestedCartons} dus)`,
    params.triggerEvent === 'PAID' ? 'Saat Pelunasan' : 'Saat Check-in',
  ];
  if (shortfallCartons > 0) {
    noteParts.push(`Stok kurang ${shortfallCartons} dus saat pemotongan`);
  }

  const todayStockDate = getJakartaParts(new Date()).localDate;
  const insertRes = await params.client.query<{ id: string }>(
    `INSERT INTO water_stock_movements (
       movement_type, trigger_event, booking_id, booking_code, booking_hours,
       requested_cartons, actual_cartons, shortfall_cartons,
       stock_before, stock_after, notes, created_by, stock_date
     )
     VALUES (
       'BOOKING_DEDUCTION', $1, $2, $3, $4,
       $5, $6, $7,
       $8, $9, $10, $11, $12
     )
     ON CONFLICT (booking_id) WHERE movement_type = 'BOOKING_DEDUCTION' AND booking_id IS NOT NULL DO NOTHING
     RETURNING id`,
    [
      params.triggerEvent,
      params.bookingId,
      params.bookingCode,
      hours,
      requestedCartons,
      actualDeductedCartons,
      shortfallCartons,
      stockBefore,
      stockAfter,
      noteParts.join(' · '),
      params.actorId,
      todayStockDate,
    ],
  );

  const movementId = insertRes.rows[0]?.id;
  if (!movementId) {
    return {
      applied: false,
      alreadyDeducted: true,
      bookingId: params.bookingId,
      bookingCode: params.bookingCode,
      hours,
      requestedCartons,
      actualDeductedCartons: 0,
      shortfallCartons: 0,
      stockBefore,
      stockAfter: stockBefore,
    };
  }

  await writeAuditLog(
    {
      actorId: params.actorId,
      actorRole: params.actorRole,
      action: 'WATER_BOOKING_DEDUCTED',
      entity: 'water_stock_movements',
      entityId: movementId,
      beforeData: { currentCartons: stockBefore },
      afterData: {
        bookingId: params.bookingId,
        bookingCode: params.bookingCode,
        bookingHours: hours,
        requestedCartons,
        actualDeductedCartons,
        shortfallCartons,
        triggerEvent: params.triggerEvent,
        currentCartons: stockAfter,
      },
    },
    params.client,
  );

  return {
    applied: true,
    alreadyDeducted: false,
    bookingId: params.bookingId,
    bookingCode: params.bookingCode,
    hours,
    requestedCartons,
    actualDeductedCartons,
    shortfallCartons,
    stockBefore,
    stockAfter,
  };
}

export async function getCanteenInventoryOverview(
  actor: AuthUser,
  options: InventoryDateFilterOptions = {},
  pool: Pool = getAppPool(),
  now: Date = new Date(),
): Promise<InventoryServiceResult<CanteenInventoryOverview>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const todayDate = getJakartaParts(now).localDate;
  const selectedDate = resolveValidIsoDate(options.date, todayDate);
  const rawFrom = resolveValidIsoDate(options.fromDate, selectedDate);
  const rawTo = resolveValidIsoDate(options.toDate, selectedDate);
  const fromDate = rawFrom <= rawTo ? rawFrom : rawTo;
  const toDate = rawFrom <= rawTo ? rawTo : rawFrom;
  const recapStartDate = addIsoDays(toDate, -6);
  const querySinceDate = recapStartDate < fromDate ? recapStartDate : fromDate;

  const data = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const [itemsRes, movementsRes, dailyAggRes, salesRes, saleDailyAggRes] = await Promise.all([
        client.query<CanteenItemDbRow>(
          `SELECT ${CANTEEN_ITEM_SELECT_COLUMNS}
           FROM canteen_items
           ORDER BY is_active DESC, lower(name) ASC`,
        ),
        client.query<{
          id: string;
          item_id: string;
          item_name: string;
          item_unit: string;
          movement_type: CanteenMovementType;
          quantity: number;
          stock_before: number;
          stock_after: number;
          reason: string;
          notes: string | null;
          stock_date: string;
          created_by_name: string | null;
          created_at: Date;
        }>(
          `SELECT
             m.id, m.item_id,
             i.name AS item_name,
             i.unit AS item_unit,
             m.movement_type, m.quantity, m.stock_before, m.stock_after,
             m.reason, m.notes, m.stock_date::text AS stock_date,
             u.name AS created_by_name,
             m.created_at
           FROM canteen_stock_movements m
           INNER JOIN canteen_items i ON i.id = m.item_id
           LEFT JOIN users u ON u.id = m.created_by
           WHERE m.stock_date >= $1::date AND m.stock_date <= $2::date
           ORDER BY m.stock_date DESC, m.created_at DESC
           LIMIT 300`,
          [fromDate, toDate],
        ),
        client.query<{
          item_id: string;
          stock_date: string;
          in_qty: number;
          out_qty: number;
          movement_count: number;
        }>(
          `SELECT
             item_id,
             stock_date::text AS stock_date,
             COALESCE(SUM(quantity) FILTER (WHERE movement_type = 'IN'), 0)::int AS in_qty,
             COALESCE(SUM(quantity) FILTER (WHERE movement_type = 'OUT'), 0)::int AS out_qty,
             COUNT(*)::int AS movement_count
           FROM canteen_stock_movements
           WHERE stock_date >= $1::date
           GROUP BY item_id, stock_date`,
          [querySinceDate],
        ),
        client.query<{
          id: string;
          receipt_code: string;
          customer_name: string;
          payment_method: CanteenSalePaymentMethod;
          total_amount: number;
          paid_amount: number;
          change_amount: number;
          notes: string | null;
          sale_date: string;
          cashier_name: string | null;
          created_at: Date;
        }>(
          `SELECT
             id, receipt_code, customer_name, payment_method,
             total_amount, paid_amount, change_amount, notes,
             sale_date::text AS sale_date, cashier_name, created_at
           FROM canteen_sales
           WHERE sale_date >= $1::date AND sale_date <= $2::date
           ORDER BY sale_date DESC, created_at DESC
           LIMIT 200`,
          [fromDate, toDate],
        ),
        client.query<{
          sale_date: string;
          revenue: number;
          transactions_count: number;
        }>(
          `SELECT
             sale_date::text AS sale_date,
             COALESCE(SUM(total_amount), 0)::int AS revenue,
             COUNT(*)::int AS transactions_count
           FROM canteen_sales
           WHERE sale_date >= $1::date
           GROUP BY sale_date`,
          [querySinceDate],
        ),
      ]);

      const saleIds = salesRes.rows.map((s) => s.id);
      const saleItemsBySaleId = new Map<string, CanteenSaleItemRecord[]>();
      if (saleIds.length > 0) {
        const saleItemsRes = await client.query<{
          id: string;
          sale_id: string;
          item_id: string | null;
          item_name: string;
          item_unit: string;
          unit_price: number;
          quantity: number;
          subtotal: number;
        }>(
          `SELECT id, sale_id, item_id, item_name, item_unit, unit_price, quantity, subtotal
           FROM canteen_sale_items
           WHERE sale_id = ANY($1::uuid[])
           ORDER BY created_at ASC, item_name ASC`,
          [saleIds],
        );
        for (const line of saleItemsRes.rows) {
          const list = saleItemsBySaleId.get(line.sale_id) ?? [];
          list.push({
            id: line.id,
            saleId: line.sale_id,
            itemId: line.item_id,
            itemName: line.item_name,
            itemUnit: line.item_unit,
            unitPrice: Number(line.unit_price),
            quantity: Number(line.quantity),
            subtotal: Number(line.subtotal),
          });
          saleItemsBySaleId.set(line.sale_id, list);
        }
      }

      const sales: CanteenSaleRecord[] = salesRes.rows.map((s) => ({
        id: s.id,
        receiptCode: s.receipt_code,
        customerName: s.customer_name,
        paymentMethod: s.payment_method,
        totalAmount: Number(s.total_amount),
        paidAmount: Number(s.paid_amount),
        changeAmount: Number(s.change_amount),
        notes: s.notes,
        saleDate: s.sale_date,
        cashierName: s.cashier_name,
        createdAt: s.created_at.toISOString(),
        items: saleItemsBySaleId.get(s.id) ?? [],
      }));

      const salesDayMap = new Map<string, { revenue: number; transactionsCount: number }>();
      for (const agg of saleDailyAggRes.rows) {
        salesDayMap.set(agg.sale_date, {
          revenue: Number(agg.revenue),
          transactionsCount: Number(agg.transactions_count),
        });
      }

      const rawItems: CanteenItemRecord[] = itemsRes.rows.map(toCanteenItemRecord);

      type ItemDayStat = { inQty: number; outQty: number; movementCount: number };
      const itemDateMap = new Map<string, Map<string, ItemDayStat>>();
      const globalDayMap = new Map<
        string,
        { inUnits: number; outUnits: number; movementCount: number; soldItems: Set<string> }
      >();

      for (const agg of dailyAggRes.rows) {
        let perItem = itemDateMap.get(agg.item_id);
        if (!perItem) {
          perItem = new Map<string, ItemDayStat>();
          itemDateMap.set(agg.item_id, perItem);
        }
        perItem.set(agg.stock_date, {
          inQty: Number(agg.in_qty),
          outQty: Number(agg.out_qty),
          movementCount: Number(agg.movement_count),
        });

        let perDay = globalDayMap.get(agg.stock_date);
        if (!perDay) {
          perDay = { inUnits: 0, outUnits: 0, movementCount: 0, soldItems: new Set<string>() };
          globalDayMap.set(agg.stock_date, perDay);
        }
        perDay.inUnits += Number(agg.in_qty);
        perDay.outUnits += Number(agg.out_qty);
        perDay.movementCount += Number(agg.movement_count);
        if (Number(agg.out_qty) > 0) {
          perDay.soldItems.add(agg.item_id);
        }
      }

      const items: CanteenItemRecord[] = rawItems.map((item) => {
        const perItem = itemDateMap.get(item.id);
        let netAfterToDate = 0;
        let periodIn = 0;
        let periodOut = 0;

        if (perItem) {
          for (const [d, stat] of perItem.entries()) {
            if (d > toDate) {
              netAfterToDate += stat.inQty - stat.outQty;
            } else if (d >= fromDate && d <= toDate) {
              periodIn += stat.inQty;
              periodOut += stat.outQty;
            }
          }
        }

        const closingStock = Math.max(0, item.currentStock - netAfterToDate);
        const openingStock = Math.max(0, closingStock - (periodIn - periodOut));

        return {
          ...item,
          openingStock,
          dayIn: periodIn,
          dayOut: periodOut,
          closingStock,
        };
      });

      const movements: CanteenMovementRecord[] = movementsRes.rows.map((m) => ({
        id: m.id,
        itemId: m.item_id,
        itemName: m.item_name,
        itemUnit: m.item_unit,
        movementType: m.movement_type,
        quantity: m.quantity,
        stockBefore: m.stock_before,
        stockAfter: m.stock_after,
        reason: m.reason,
        notes: m.notes,
        stockDate: m.stock_date,
        createdByName: m.created_by_name,
        createdAt: m.created_at.toISOString(),
      }));

      const totalLiveUnitsAll = items.reduce((sum, item) => sum + item.currentStock, 0);
      let netGlobalAfterToDate = 0;
      for (const [d, dayStat] of globalDayMap.entries()) {
        if (d > toDate) {
          netGlobalAfterToDate += dayStat.inUnits - dayStat.outUnits;
        }
      }
      let cursorClosingUnits = Math.max(0, totalLiveUnitsAll - netGlobalAfterToDate);
      const dailyRecap: CanteenDailyRecapRow[] = [];
      for (const d of enumerateIsoDatesDescendingRange(fromDate, toDate, 7, 62)) {
        const dayStat = globalDayMap.get(d);
        const saleStat = salesDayMap.get(d);
        const inUnits = dayStat?.inUnits ?? 0;
        const outUnits = dayStat?.outUnits ?? 0;
        const closingUnits = Math.max(0, cursorClosingUnits);
        const openingUnits = Math.max(0, closingUnits - (inUnits - outUnits));
        dailyRecap.push({
          date: d,
          openingUnits,
          inUnits,
          outUnits,
          closingUnits,
          movementCount: dayStat?.movementCount ?? 0,
          soldItemsCount: dayStat?.soldItems.size ?? 0,
          revenue: saleStat?.revenue ?? 0,
          transactionsCount: saleStat?.transactionsCount ?? 0,
        });
        cursorClosingUnits = openingUnits;
      }

      const activeItems = items.filter((item) => item.isActive);
      const totalUnits = activeItems.reduce((sum, item) => sum + item.currentStock, 0);
      const openingUnits = activeItems.reduce(
        (sum, item) => sum + (item.openingStock ?? item.currentStock),
        0,
      );
      const closingUnits = activeItems.reduce(
        (sum, item) => sum + (item.closingStock ?? item.currentStock),
        0,
      );
      const lowStockCount = activeItems.filter((item) => {
        const effective = item.closingStock ?? item.currentStock;
        return effective > 0 && effective <= item.minStock;
      }).length;
      const outOfStockCount = activeItems.filter(
        (item) => (item.closingStock ?? item.currentStock) === 0,
      ).length;

      const todayInCount = items.reduce((sum, item) => sum + (item.dayIn ?? 0), 0);
      const todayOutCount = items.reduce((sum, item) => sum + (item.dayOut ?? 0), 0);
      const todayRevenue = sales.reduce((sum, s) => sum + s.totalAmount, 0);
      const todayCashRevenue = sales
        .filter((s) => s.paymentMethod === 'cash')
        .reduce((sum, s) => sum + s.totalAmount, 0);
      const todayTransferRevenue = sales
        .filter((s) => s.paymentMethod === 'transfer')
        .reduce((sum, s) => sum + s.totalAmount, 0);
      const todayQrisRevenue = sales
        .filter((s) => s.paymentMethod === 'qris')
        .reduce((sum, s) => sum + s.totalAmount, 0);
      const todayTransactionsCount = sales.length;

      return {
        selectedDate,
        fromDate,
        toDate,
        todayDate,
        items,
        movements,
        sales,
        dailyRecap,
        summary: {
          totalItems: items.length,
          activeItems: activeItems.length,
          totalUnits,
          openingUnits,
          closingUnits,
          lowStockCount,
          outOfStockCount,
          todayInCount,
          todayOutCount,
          todayRevenue,
          todayCashRevenue,
          todayTransferRevenue,
          todayQrisRevenue,
          todayTransactionsCount,
        },
      };
    },
    pool,
  );

  return { ok: true, data };
}

export async function createCanteenItem(
  actor: AuthUser,
  input: unknown,
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<CanteenItemRecord>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const parsed = createCanteenItemSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data barang kantin tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const {
    name,
    category,
    unit,
    unitPrice,
    initialStock,
    minStock,
    notes,
    stockDate: rawStockDate,
  } = parsed.data;
  const dateCheck = resolveMutationStockDate(rawStockDate);
  if (!dateCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: dateCheck.error,
    };
  }
  const effectiveStockDate = dateCheck.stockDate;

  try {
    const item = await withDbContext(
      { userId: actor.id, role: actor.role },
      async (client) => {
        const dupRes = await client.query<{ id: string }>(
          `SELECT id FROM canteen_items WHERE lower(trim(name)) = lower(trim($1)) LIMIT 1`,
          [name],
        );
        if (dupRes.rows[0]) {
          return {
            conflict: true as const,
          };
        }

        const insRes = await client.query<CanteenItemDbRow>(
          `INSERT INTO canteen_items (
             name, category, unit, unit_price, current_stock, min_stock, notes, is_active, created_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8)
           RETURNING ${CANTEEN_ITEM_SELECT_COLUMNS}`,
          [name, category, unit, unitPrice, initialStock, minStock, notes || null, actor.id],
        );
        const row = insRes.rows[0]!;

        if (initialStock > 0) {
          await client.query(
            `INSERT INTO canteen_stock_movements (
               item_id, movement_type, quantity, stock_before, stock_after,
               reason, notes, created_by, stock_date
             )
             VALUES ($1, 'IN', $2, 0, $2, 'STOK_AWAL', $3, $4, $5)`,
            [
              row.id,
              initialStock,
              notes || 'Input barang baru dengan stok awal',
              actor.id,
              effectiveStockDate,
            ],
          );
        }

        await writeAuditLog(
          {
            actorId: actor.id,
            actorRole: actor.role,
            action: 'CANTEEN_ITEM_CREATED',
            entity: 'canteen_items',
            entityId: row.id,
            afterData: {
              name: row.name,
              category: row.category,
              unit: row.unit,
              unitPrice: row.unit_price,
              initialStock: row.current_stock,
              minStock: row.min_stock,
            },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          client,
        );

        return {
          conflict: false as const,
          item: toCanteenItemRecord(row),
        };
      },
      pool,
    );

    if (item.conflict) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_ITEM',
        error: `Barang dengan nama "${name}" sudah terdaftar di daftar kantin.`,
      };
    }

    return { ok: true, data: item.item };
  } catch (error) {
    const pgErr = error as { code?: string };
    if (pgErr.code === '23505') {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_ITEM',
        error: `Barang dengan nama "${name}" sudah terdaftar di daftar kantin.`,
      };
    }
    throw error;
  }
}

export async function adjustCanteenStock(
  actor: AuthUser,
  input: unknown,
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<{ item: CanteenItemRecord; movementId: string }>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const parsed = adjustCanteenStockSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data pembaruan stok tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { itemId, movementType, quantity, reason, notes, stockDate: rawStockDate } = parsed.data;
  const dateCheck = resolveMutationStockDate(rawStockDate);
  if (!dateCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: dateCheck.error,
    };
  }
  const effectiveStockDate = dateCheck.stockDate;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const itemRes = await client.query<{
        id: string;
        name: string;
        category: string;
        unit: string;
        current_stock: number;
        min_stock: number;
        notes: string | null;
        is_active: boolean;
        created_at: Date;
        updated_at: Date;
      }>(
        `SELECT id, name, category, unit, current_stock, min_stock, notes, is_active, created_at, updated_at
         FROM canteen_items
         WHERE id = $1
         FOR UPDATE`,
        [itemId],
      );

      const existing = itemRes.rows[0];
      if (!existing) {
        return {
          ok: false as const,
          status: 404,
          code: 'ITEM_NOT_FOUND',
          error: 'Barang kantin tidak ditemukan.',
        };
      }

      const stockBefore = existing.current_stock;
      if (movementType === 'OUT' && quantity > stockBefore) {
        return {
          ok: false as const,
          status: 409,
          code: 'INSUFFICIENT_STOCK',
          error: `Stok "${existing.name}" hanya tersisa ${stockBefore} ${existing.unit}. Tidak dapat dikurangi ${quantity} ${existing.unit}.`,
        };
      }

      const stockAfter = movementType === 'IN' ? stockBefore + quantity : stockBefore - quantity;

      const updatedRes = await client.query<CanteenItemDbRow>(
        `UPDATE canteen_items
         SET current_stock = $1
         WHERE id = $2
         RETURNING ${CANTEEN_ITEM_SELECT_COLUMNS}`,
        [stockAfter, existing.id],
      );
      const updated = updatedRes.rows[0]!;

      const movRes = await client.query<{ id: string }>(
        `INSERT INTO canteen_stock_movements (
           item_id, movement_type, quantity, stock_before, stock_after,
           reason, notes, created_by, stock_date
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          existing.id,
          movementType,
          quantity,
          stockBefore,
          stockAfter,
          reason,
          notes || null,
          actor.id,
          effectiveStockDate,
        ],
      );
      const movementId = movRes.rows[0]!.id;

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: movementType === 'IN' ? 'CANTEEN_STOCK_IN' : 'CANTEEN_STOCK_OUT',
          entity: 'canteen_items',
          entityId: existing.id,
          beforeData: { currentStock: stockBefore },
          afterData: {
            movementId,
            movementType,
            quantity,
            reason,
            notes: notes || null,
            currentStock: stockAfter,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: {
          movementId,
          item: toCanteenItemRecord(updated),
        },
      };
    },
    pool,
  );
}

export async function updateCanteenItem(
  actor: AuthUser,
  input: unknown,
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<CanteenItemRecord>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const parsed = updateCanteenItemSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data ubah barang tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { itemId, name, category, unit, unitPrice, minStock, notes, isActive } = parsed.data;

  try {
    return await withDbContext(
      { userId: actor.id, role: actor.role },
      async (client) => {
        const curRes = await client.query<{
          id: string;
          name: string;
          category: string;
          unit: string;
          unit_price: number;
          current_stock: number;
          min_stock: number;
          notes: string | null;
          is_active: boolean;
        }>(
          `SELECT id, name, category, unit, unit_price, current_stock, min_stock, notes, is_active
           FROM canteen_items
           WHERE id = $1
           FOR UPDATE`,
          [itemId],
        );
        const cur = curRes.rows[0];
        if (!cur) {
          return {
            ok: false as const,
            status: 404,
            code: 'ITEM_NOT_FOUND',
            error: 'Barang kantin tidak ditemukan.',
          };
        }

        const dupRes = await client.query<{ id: string }>(
          `SELECT id FROM canteen_items WHERE lower(trim(name)) = lower(trim($1)) AND id <> $2 LIMIT 1`,
          [name, itemId],
        );
        if (dupRes.rows[0]) {
          return {
            ok: false as const,
            status: 409,
            code: 'DUPLICATE_ITEM',
            error: `Nama barang "${name}" sudah digunakan item lain.`,
          };
        }

        const updRes = await client.query<CanteenItemDbRow>(
          `UPDATE canteen_items
           SET name = $1,
               category = $2,
               unit = $3,
               unit_price = $4,
               min_stock = $5,
               notes = $6,
               is_active = $7
           WHERE id = $8
           RETURNING ${CANTEEN_ITEM_SELECT_COLUMNS}`,
          [
            name,
            category,
            unit,
            unitPrice,
            minStock,
            notes ?? null,
            isActive ?? cur.is_active,
            itemId,
          ],
        );
        const updated = updRes.rows[0]!;

        await writeAuditLog(
          {
            actorId: actor.id,
            actorRole: actor.role,
            action: 'CANTEEN_ITEM_UPDATED',
            entity: 'canteen_items',
            entityId: updated.id,
            beforeData: {
              name: cur.name,
              category: cur.category,
              unit: cur.unit,
              unitPrice: cur.unit_price,
              minStock: cur.min_stock,
              isActive: cur.is_active,
            },
            afterData: {
              name: updated.name,
              category: updated.category,
              unit: updated.unit,
              unitPrice: updated.unit_price,
              minStock: updated.min_stock,
              isActive: updated.is_active,
            },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          client,
        );

        return {
          ok: true as const,
          data: toCanteenItemRecord(updated),
        };
      },
      pool,
    );
  } catch (error) {
    const pgErr = error as { code?: string };
    if (pgErr.code === '23505') {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_ITEM',
        error: `Nama barang "${name}" sudah digunakan item lain.`,
      };
    }
    throw error;
  }
}

export async function getWaterStockOverview(
  actor: AuthUser,
  options: InventoryDateFilterOptions = {},
  pool: Pool = getAppPool(),
  now: Date = new Date(),
): Promise<InventoryServiceResult<WaterStockOverview>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const todayDate = getJakartaParts(now).localDate;
  const selectedDate = resolveValidIsoDate(options.date, todayDate);
  const rawFrom = resolveValidIsoDate(options.fromDate, selectedDate);
  const rawTo = resolveValidIsoDate(options.toDate, selectedDate);
  const fromDate = rawFrom <= rawTo ? rawFrom : rawTo;
  const toDate = rawFrom <= rawTo ? rawTo : rawFrom;
  const recapStartDate = addIsoDays(toDate, -6);
  const querySinceDate = recapStartDate < fromDate ? recapStartDate : fromDate;
  const periodStart = jakartaDateHourToDate(fromDate, 0);
  const periodEnd = jakartaDateHourToDate(toDate, 24);

  const data = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query(
        `INSERT INTO water_stock_state (id, item_name, current_cartons, min_alert_cartons)
         VALUES (1, 'Air Mineral (Dus)', 0, 10)
         ON CONFLICT (id) DO NOTHING`,
      );

      const [stateRes, movementsRes, dailyAggRes, bookingsRes] = await Promise.all([
        client.query<{
          item_name: string;
          current_cartons: number;
          min_alert_cartons: number;
          updated_at: Date;
        }>(
          `SELECT item_name, current_cartons, min_alert_cartons, updated_at
           FROM water_stock_state
           WHERE id = 1
           LIMIT 1`,
        ),
        client.query<{
          id: string;
          movement_type: WaterMovementType;
          trigger_event: WaterTriggerEvent | null;
          booking_id: string | null;
          booking_code: string | null;
          booking_hours: number | null;
          requested_cartons: number;
          actual_cartons: number;
          shortfall_cartons: number;
          stock_before: number;
          stock_after: number;
          notes: string | null;
          stock_date: string;
          created_by_name: string | null;
          created_at: Date;
        }>(
          `SELECT
             m.id, m.movement_type, m.trigger_event,
             m.booking_id, m.booking_code, m.booking_hours,
             m.requested_cartons, m.actual_cartons, m.shortfall_cartons,
             m.stock_before, m.stock_after, m.notes, m.stock_date::text AS stock_date,
             u.name AS created_by_name,
             m.created_at
           FROM water_stock_movements m
           LEFT JOIN users u ON u.id = m.created_by
           WHERE m.stock_date >= $1::date AND m.stock_date <= $2::date
           ORDER BY m.stock_date DESC, m.created_at DESC
           LIMIT 300`,
          [fromDate, toDate],
        ),
        client.query<{
          stock_date: string;
          in_cartons: number;
          booking_out_cartons: number;
          manual_out_cartons: number;
          shortfall_cartons: number;
          bookings_count: number;
        }>(
          `SELECT
             stock_date::text AS stock_date,
             COALESCE(SUM(actual_cartons) FILTER (WHERE movement_type = 'IN'), 0)::int AS in_cartons,
             COALESCE(SUM(actual_cartons) FILTER (WHERE movement_type = 'BOOKING_DEDUCTION'), 0)::int AS booking_out_cartons,
             COALESCE(SUM(actual_cartons) FILTER (WHERE movement_type = 'OUT'), 0)::int AS manual_out_cartons,
             COALESCE(SUM(shortfall_cartons) FILTER (WHERE movement_type = 'BOOKING_DEDUCTION'), 0)::int AS shortfall_cartons,
             COUNT(*) FILTER (WHERE movement_type = 'BOOKING_DEDUCTION')::int AS bookings_count
           FROM water_stock_movements
           WHERE stock_date >= $1::date
           GROUP BY stock_date`,
          [querySinceDate],
        ),
        client.query<{
          id: string;
          code: string;
          customer_name: string;
          status: BookingStatus;
          payment_status: PaymentStatus;
          time_range: string;
          wm_id: string | null;
          wm_trigger_event: WaterTriggerEvent | null;
          wm_actual_cartons: number | null;
          wm_shortfall_cartons: number | null;
          wm_created_at: Date | null;
        }>(
          `SELECT
             b.id, b.code, b.customer_name, b.status, b.payment_status, b.time_range::text,
             wm.id AS wm_id,
             wm.trigger_event AS wm_trigger_event,
             wm.actual_cartons AS wm_actual_cartons,
             wm.shortfall_cartons AS wm_shortfall_cartons,
             wm.created_at AS wm_created_at
           FROM bookings b
           LEFT JOIN water_stock_movements wm
             ON wm.booking_id = b.id AND wm.movement_type = 'BOOKING_DEDUCTION'
           WHERE b.field_id = 1
             AND b.status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED')
             AND b.time_range && tstzrange($1::timestamptz, $2::timestamptz, '[)')
           ORDER BY lower(b.time_range) ASC
           LIMIT 200`,
          [periodStart.toISOString(), periodEnd.toISOString()],
        ),
      ]);

      const stateRow = stateRes.rows[0];
      const state: WaterStockState = stateRow
        ? {
            itemName: stateRow.item_name,
            currentCartons: stateRow.current_cartons,
            minAlertCartons: stateRow.min_alert_cartons,
            updatedAt: stateRow.updated_at.toISOString(),
          }
        : {
            itemName: 'Air Mineral (Dus)',
            currentCartons: 0,
            minAlertCartons: 10,
            updatedAt: new Date().toISOString(),
          };

      const movements: WaterMovementRecord[] = movementsRes.rows.map((m) => ({
        id: m.id,
        movementType: m.movement_type,
        triggerEvent: m.trigger_event,
        bookingId: m.booking_id,
        bookingCode: m.booking_code,
        bookingHours: m.booking_hours,
        requestedCartons: m.requested_cartons,
        actualCartons: m.actual_cartons,
        shortfallCartons: m.shortfall_cartons,
        stockBefore: m.stock_before,
        stockAfter: m.stock_after,
        notes: m.notes,
        stockDate: m.stock_date,
        createdByName: m.created_by_name,
        createdAt: m.created_at.toISOString(),
      }));

      const dayAggMap = new Map<
        string,
        {
          inCartons: number;
          bookingOutCartons: number;
          manualOutCartons: number;
          shortfallCartons: number;
          bookingsCount: number;
        }
      >();
      let netAfterToDate = 0;
      for (const agg of dailyAggRes.rows) {
        const entry = {
          inCartons: Number(agg.in_cartons),
          bookingOutCartons: Number(agg.booking_out_cartons),
          manualOutCartons: Number(agg.manual_out_cartons),
          shortfallCartons: Number(agg.shortfall_cartons),
          bookingsCount: Number(agg.bookings_count),
        };
        dayAggMap.set(agg.stock_date, entry);
        if (agg.stock_date > toDate) {
          netAfterToDate += entry.inCartons - (entry.bookingOutCartons + entry.manualOutCartons);
        }
      }

      let cursorClosing = Math.max(0, state.currentCartons - netAfterToDate);
      const dailyRecap: WaterDailyRecapRow[] = [];
      for (const d of enumerateIsoDatesDescendingRange(fromDate, toDate, 7, 62)) {
        const row = dayAggMap.get(d);
        const inCartons = row?.inCartons ?? 0;
        const bookingDeductedCartons = row?.bookingOutCartons ?? 0;
        const manualOutCartons = row?.manualOutCartons ?? 0;
        const totalOutCartons = bookingDeductedCartons + manualOutCartons;
        const closingCartons = Math.max(0, cursorClosing);
        const openingCartons = Math.max(0, closingCartons - (inCartons - totalOutCartons));
        dailyRecap.push({
          date: d,
          openingCartons,
          inCartons,
          bookingDeductedCartons,
          manualOutCartons,
          totalOutCartons,
          shortfallCartons: row?.shortfallCartons ?? 0,
          closingCartons,
          bookingsCount: row?.bookingsCount ?? 0,
        });
        cursorClosing = openingCartons;
      }

      let periodIn = 0;
      let periodBookingOut = 0;
      let periodManualOut = 0;
      let periodShortfall = 0;
      let periodBookingsCount = 0;
      for (const [d, entry] of dayAggMap.entries()) {
        if (d >= fromDate && d <= toDate) {
          periodIn += entry.inCartons;
          periodBookingOut += entry.bookingOutCartons;
          periodManualOut += entry.manualOutCartons;
          periodShortfall += entry.shortfallCartons;
          periodBookingsCount += entry.bookingsCount;
        }
      }
      const periodClosing = dailyRecap[0]?.closingCartons ?? Math.max(0, state.currentCartons - netAfterToDate);
      const periodTotalOut = periodBookingOut + periodManualOut;
      const periodOpening = Math.max(0, periodClosing - (periodIn - periodTotalOut));

      const selectedDaySummary: WaterDailyRecapRow =
        fromDate === toDate
          ? dailyRecap[0]!
          : {
              date: toDate,
              openingCartons: periodOpening,
              inCartons: periodIn,
              bookingDeductedCartons: periodBookingOut,
              manualOutCartons: periodManualOut,
              totalOutCartons: periodTotalOut,
              shortfallCartons: periodShortfall,
              closingCartons: periodClosing,
              bookingsCount: periodBookingsCount,
            };

      const recentBookings: BookingWaterAllocationItem[] = bookingsRes.rows.map((b) => {
        const bounds = parseTstzrangeBounds(b.time_range);
        const bookingHours = computeBookingWaterCartons(b.time_range);
        return {
          bookingId: b.id,
          bookingCode: b.code,
          customerName: b.customer_name,
          status: b.status,
          paymentStatus: b.payment_status,
          startAt: bounds ? bounds.startAt.toISOString() : '',
          endAt: bounds ? bounds.endAt.toISOString() : '',
          bookingHours,
          requiredCartons: bookingHours,
          deducted: Boolean(b.wm_id),
          triggerEvent: b.wm_trigger_event,
          actualCartons: b.wm_actual_cartons ?? 0,
          shortfallCartons: b.wm_shortfall_cartons ?? 0,
          deductedAt: b.wm_created_at ? b.wm_created_at.toISOString() : null,
        };
      });

      const pendingBookings = recentBookings.filter(
        (b) => !b.deducted && (b.status === 'CONFIRMED' || b.status === 'PENDING_PAYMENT'),
      );

      return {
        selectedDate: toDate,
        fromDate,
        toDate,
        todayDate,
        state,
        selectedDaySummary,
        dailyRecap,
        movements,
        recentBookings,
        summary: {
          currentCartons: state.currentCartons,
          isLowStock: state.currentCartons <= state.minAlertCartons,
          totalDeductedForBookings: selectedDaySummary.bookingDeductedCartons,
          totalShortfallCartons: selectedDaySummary.shortfallCartons,
          totalRestocked: selectedDaySummary.inCartons,
          pendingAllocationBookingsCount: pendingBookings.length,
          pendingAllocationCartons: pendingBookings.reduce((sum, b) => sum + b.requiredCartons, 0),
        },
      };
    },
    pool,
  );

  return { ok: true, data };
}

export async function adjustWaterStock(
  actor: AuthUser,
  input: unknown,
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<{ state: WaterStockState; movementId: string }>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const parsed = adjustWaterStockSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data pembaruan stok air dus tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { movementType, quantity, notes, stockDate: rawStockDate } = parsed.data;
  const dateCheck = resolveMutationStockDate(rawStockDate);
  if (!dateCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: dateCheck.error,
    };
  }
  const effectiveStockDate = dateCheck.stockDate;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query(
        `INSERT INTO water_stock_state (id, item_name, current_cartons, min_alert_cartons)
         VALUES (1, 'Air Mineral (Dus)', 0, 10)
         ON CONFLICT (id) DO NOTHING`,
      );

      const curRes = await client.query<{
        item_name: string;
        current_cartons: number;
        min_alert_cartons: number;
      }>(
        `SELECT item_name, current_cartons, min_alert_cartons
         FROM water_stock_state
         WHERE id = 1
         FOR UPDATE`,
      );
      const cur = curRes.rows[0]!;
      const stockBefore = cur.current_cartons;

      if (movementType === 'OUT' && quantity > stockBefore) {
        return {
          ok: false as const,
          status: 409,
          code: 'INSUFFICIENT_STOCK',
          error: `Stok air saat ini hanya tersisa ${stockBefore} dus. Tidak dapat dikurangi ${quantity} dus.`,
        };
      }

      const stockAfter = movementType === 'IN' ? stockBefore + quantity : stockBefore - quantity;

      const updRes = await client.query<{
        item_name: string;
        current_cartons: number;
        min_alert_cartons: number;
        updated_at: Date;
      }>(
        `UPDATE water_stock_state
         SET current_cartons = $1,
             updated_by = $2
         WHERE id = 1
         RETURNING item_name, current_cartons, min_alert_cartons, updated_at`,
        [stockAfter, actor.id],
      );
      const updated = updRes.rows[0]!;

      const movRes = await client.query<{ id: string }>(
        `INSERT INTO water_stock_movements (
           movement_type, trigger_event, booking_id, booking_code, booking_hours,
           requested_cartons, actual_cartons, shortfall_cartons,
           stock_before, stock_after, notes, created_by, stock_date
         )
         VALUES (
           $1, 'MANUAL', NULL, NULL, NULL,
           $2, $2, 0,
           $3, $4, $5, $6, $7
         )
         RETURNING id`,
        [
          movementType,
          quantity,
          stockBefore,
          stockAfter,
          notes ||
            (movementType === 'IN'
              ? 'Penambahan stok air dus (barang masuk)'
              : 'Pengurangan / penyesuaian manual stok air dus'),
          actor.id,
          effectiveStockDate,
        ],
      );
      const movementId = movRes.rows[0]!.id;

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: movementType === 'IN' ? 'WATER_STOCK_IN' : 'WATER_STOCK_OUT',
          entity: 'water_stock_state',
          entityId: '1',
          beforeData: { currentCartons: stockBefore },
          afterData: {
            movementId,
            movementType,
            quantity,
            notes: notes || null,
            currentCartons: stockAfter,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: {
          movementId,
          state: {
            itemName: updated.item_name,
            currentCartons: updated.current_cartons,
            minAlertCartons: updated.min_alert_cartons,
            updatedAt: updated.updated_at.toISOString(),
          },
        },
      };
    },
    pool,
  );
}

export async function updateWaterStockSettings(
  actor: AuthUser,
  input: unknown,
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<WaterStockState>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const parsed = updateWaterSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Pengaturan stok air dus tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { itemName, minAlertCartons } = parsed.data;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query(
        `INSERT INTO water_stock_state (id, item_name, current_cartons, min_alert_cartons)
         VALUES (1, 'Air Mineral (Dus)', 0, 10)
         ON CONFLICT (id) DO NOTHING`,
      );

      const updRes = await client.query<{
        item_name: string;
        current_cartons: number;
        min_alert_cartons: number;
        updated_at: Date;
      }>(
        `UPDATE water_stock_state
         SET item_name = $1,
             min_alert_cartons = $2,
             updated_by = $3
         WHERE id = 1
         RETURNING item_name, current_cartons, min_alert_cartons, updated_at`,
        [itemName, minAlertCartons, actor.id],
      );
      const updated = updRes.rows[0]!;

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'WATER_SETTINGS_UPDATED',
          entity: 'water_stock_state',
          entityId: '1',
          afterData: {
            itemName: updated.item_name,
            minAlertCartons: updated.min_alert_cartons,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: {
          itemName: updated.item_name,
          currentCartons: updated.current_cartons,
          minAlertCartons: updated.min_alert_cartons,
          updatedAt: updated.updated_at.toISOString(),
        },
      };
    },
    pool,
  );
}

const resetCanteenItemSchema = z.object({
  itemId: z.string().uuid('ID barang kantin tidak valid.'),
  notes: z.string().trim().max(300, 'Catatan maksimal 300 karakter.').optional(),
  stockDate: optionalStockDateField,
});

const resetAllCanteenSchema = z
  .object({
    notes: z.string().trim().max(300, 'Catatan maksimal 300 karakter.').optional(),
    stockDate: optionalStockDateField,
  })
  .optional()
  .default({});

const deleteCanteenItemSchema = z.object({
  itemId: z.string().uuid('ID barang kantin tidak valid.'),
});

const resetWaterStockSchema = z
  .object({
    notes: z.string().trim().max(300, 'Catatan maksimal 300 karakter.').optional(),
    stockDate: optionalStockDateField,
  })
  .optional()
  .default({});

const CANTEEN_ITEM_SELECT_COLUMNS =
  'id, name, category, unit, unit_price, current_stock, min_stock, notes, is_active, (photo_data IS NOT NULL) AS has_photo, photo_file_name, photo_updated_at, created_at, updated_at';

type CanteenItemDbRow = {
  id: string;
  name: string;
  category: string;
  unit: string;
  unit_price?: number | null;
  current_stock: number;
  min_stock: number;
  notes: string | null;
  is_active: boolean;
  has_photo?: boolean | null;
  photo_file_name?: string | null;
  photo_updated_at?: Date | null;
  created_at: Date;
  updated_at: Date;
};

function buildCanteenItemPhotoUrl(id: string, updatedAt?: Date | null): string {
  const version = updatedAt ? `?v=${updatedAt.getTime()}` : '';
  return `/api/admin/canteen/${id}/photo${version}`;
}

function toCanteenItemRecord(row: CanteenItemDbRow): CanteenItemRecord {
  const hasPhoto = Boolean(row.has_photo);
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    unit: row.unit,
    unitPrice: Math.max(0, Number(row.unit_price ?? 0)),
    currentStock: row.current_stock,
    minStock: row.min_stock,
    notes: row.notes,
    isActive: row.is_active,
    hasPhoto,
    photoUrl: hasPhoto ? buildCanteenItemPhotoUrl(row.id, row.photo_updated_at) : null,
    photoFileName: row.photo_file_name ?? null,
    photoUpdatedAt: row.photo_updated_at ? row.photo_updated_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function generateCanteenReceiptCode(): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[bytes[i]! % alphabet.length];
  }
  return `KNT-${suffix}`;
}

export async function createCanteenSale(
  actor: AuthUser,
  input: unknown,
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<{ sale: CanteenSaleRecord; updatedItems: CanteenItemRecord[] }>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const parsed = createCanteenSaleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data transaksi penjualan kantin tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const {
    customerName,
    paymentMethod,
    paidAmount: rawPaidAmount,
    notes,
    stockDate: rawStockDate,
    items: requestedLines,
  } = parsed.data;

  const dateCheck = resolveMutationStockDate(rawStockDate);
  if (!dateCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: dateCheck.error,
    };
  }
  const effectiveStockDate = dateCheck.stockDate;

  const mergedQtyByItemId = new Map<string, number>();
  for (const line of requestedLines) {
    mergedQtyByItemId.set(line.itemId, (mergedQtyByItemId.get(line.itemId) ?? 0) + line.quantity);
  }
  const sortedItemIds = Array.from(mergedQtyByItemId.keys()).sort();

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const itemsRes = await client.query<CanteenItemDbRow>(
        `SELECT ${CANTEEN_ITEM_SELECT_COLUMNS}
         FROM canteen_items
         WHERE id = ANY($1::uuid[])
         ORDER BY id ASC
         FOR UPDATE`,
        [sortedItemIds],
      );

      const itemById = new Map(itemsRes.rows.map((r) => [r.id, r]));
      const linePlans: Array<{
        row: CanteenItemDbRow;
        quantity: number;
        unitPrice: number;
        subtotal: number;
        stockBefore: number;
        stockAfter: number;
      }> = [];

      for (const itemId of sortedItemIds) {
        const row = itemById.get(itemId);
        const qty = mergedQtyByItemId.get(itemId) ?? 0;
        if (!row) {
          return {
            ok: false as const,
            status: 404,
            code: 'ITEM_NOT_FOUND',
            error: 'Salah satu produk kantin tidak ditemukan.',
          };
        }
        if (!row.is_active) {
          return {
            ok: false as const,
            status: 409,
            code: 'ITEM_INACTIVE',
            error: `Produk "${row.name}" sedang nonaktif dan tidak dapat dijual.`,
          };
        }
        if (qty > row.current_stock) {
          return {
            ok: false as const,
            status: 409,
            code: 'INSUFFICIENT_STOCK',
            error: `Stok "${row.name}" hanya tersisa ${row.current_stock} ${row.unit}, tidak cukup untuk ${qty} ${row.unit}.`,
          };
        }

        const unitPrice = Math.max(0, Number(row.unit_price ?? 0));
        const subtotal = unitPrice * qty;
        linePlans.push({
          row,
          quantity: qty,
          unitPrice,
          subtotal,
          stockBefore: row.current_stock,
          stockAfter: row.current_stock - qty,
        });
      }

      const totalAmount = linePlans.reduce((sum, l) => sum + l.subtotal, 0);
      const effectivePaidAmount =
        paymentMethod === 'cash' && rawPaidAmount !== undefined ? rawPaidAmount : totalAmount;

      if (effectivePaidAmount < totalAmount) {
        return {
          ok: false as const,
          status: 400,
          code: 'INSUFFICIENT_PAYMENT',
          error: `Nominal bayar (${formatIdr(effectivePaidAmount)}) kurang dari total belanja (${formatIdr(totalAmount)}).`,
        };
      }

      const changeAmount = Math.max(0, effectivePaidAmount - totalAmount);
      const receiptCode = generateCanteenReceiptCode();
      const cleanNotes = notes?.trim() || null;

      const saleRes = await client.query<{
        id: string;
        receipt_code: string;
        customer_name: string;
        payment_method: CanteenSalePaymentMethod;
        total_amount: number;
        paid_amount: number;
        change_amount: number;
        notes: string | null;
        sale_date: string;
        cashier_name: string | null;
        created_at: Date;
      }>(
        `INSERT INTO canteen_sales (
           receipt_code, customer_name, payment_method,
           total_amount, paid_amount, change_amount,
           notes, sale_date, cashier_id, cashier_name
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id, receipt_code, customer_name, payment_method,
                   total_amount, paid_amount, change_amount, notes,
                   sale_date::text AS sale_date, cashier_name, created_at`,
        [
          receiptCode,
          customerName,
          paymentMethod,
          totalAmount,
          effectivePaidAmount,
          changeAmount,
          cleanNotes,
          effectiveStockDate,
          actor.id,
          actor.name,
        ],
      );
      const saleRow = saleRes.rows[0]!;

      const saleItems: CanteenSaleItemRecord[] = [];
      const updatedItems: CanteenItemRecord[] = [];
      const movementNote = cleanNotes
        ? `Struk ${saleRow.receipt_code} · ${customerName} (${cleanNotes})`
        : `Struk ${saleRow.receipt_code} · Pelanggan: ${customerName}`;

      for (const plan of linePlans) {
        const lineRes = await client.query<{
          id: string;
          sale_id: string;
          item_id: string | null;
          item_name: string;
          item_unit: string;
          unit_price: number;
          quantity: number;
          subtotal: number;
        }>(
          `INSERT INTO canteen_sale_items (
             sale_id, item_id, item_name, item_unit, unit_price, quantity, subtotal
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, sale_id, item_id, item_name, item_unit, unit_price, quantity, subtotal`,
          [
            saleRow.id,
            plan.row.id,
            plan.row.name,
            plan.row.unit,
            plan.unitPrice,
            plan.quantity,
            plan.subtotal,
          ],
        );
        const insertedLine = lineRes.rows[0]!;
        saleItems.push({
          id: insertedLine.id,
          saleId: insertedLine.sale_id,
          itemId: insertedLine.item_id,
          itemName: insertedLine.item_name,
          itemUnit: insertedLine.item_unit,
          unitPrice: Number(insertedLine.unit_price),
          quantity: Number(insertedLine.quantity),
          subtotal: Number(insertedLine.subtotal),
        });

        const updItemRes = await client.query<CanteenItemDbRow>(
          `UPDATE canteen_items
           SET current_stock = $1
           WHERE id = $2
           RETURNING ${CANTEEN_ITEM_SELECT_COLUMNS}`,
          [plan.stockAfter, plan.row.id],
        );
        updatedItems.push(toCanteenItemRecord(updItemRes.rows[0]!));

        await client.query(
          `INSERT INTO canteen_stock_movements (
             item_id, movement_type, quantity, stock_before, stock_after,
             reason, notes, created_by, stock_date, sale_id
           )
           VALUES ($1, 'OUT', $2, $3, $4, 'PENJUALAN', $5, $6, $7, $8)`,
          [
            plan.row.id,
            plan.quantity,
            plan.stockBefore,
            plan.stockAfter,
            movementNote,
            actor.id,
            effectiveStockDate,
            saleRow.id,
          ],
        );
      }

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'CANTEEN_SALE_CREATED',
          entity: 'canteen_sales',
          entityId: saleRow.id,
          afterData: {
            receiptCode: saleRow.receipt_code,
            customerName: saleRow.customer_name,
            paymentMethod: saleRow.payment_method,
            totalAmount: saleRow.total_amount,
            paidAmount: saleRow.paid_amount,
            changeAmount: saleRow.change_amount,
            itemCount: saleItems.length,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: {
          sale: {
            id: saleRow.id,
            receiptCode: saleRow.receipt_code,
            customerName: saleRow.customer_name,
            paymentMethod: saleRow.payment_method,
            totalAmount: Number(saleRow.total_amount),
            paidAmount: Number(saleRow.paid_amount),
            changeAmount: Number(saleRow.change_amount),
            notes: saleRow.notes,
            saleDate: saleRow.sale_date,
            cashierName: saleRow.cashier_name,
            createdAt: saleRow.created_at.toISOString(),
            items: saleItems,
          },
          updatedItems,
        },
      };
    },
    pool,
  );
}

export async function updateCanteenSalePaymentMethod(
  actor: AuthUser,
  input: unknown,
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<
  InventoryServiceResult<{
    sale: CanteenSaleRecord;
    fromMethod: CanteenSalePaymentMethod;
  }>
> {
  const denied = assertAdminOnlyInventory(actor);
  if (denied) return denied;

  const parsed = updateCanteenSalePaymentMethodSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data perubahan metode pembayaran tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { saleId, paymentMethod: nextMethod, paidAmount: rawPaidAmount, reason } = parsed.data;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const saleRes = await client.query<{
        id: string;
        receipt_code: string;
        customer_name: string;
        payment_method: CanteenSalePaymentMethod;
        total_amount: number;
        paid_amount: number;
        change_amount: number;
        notes: string | null;
        sale_date: string;
        cashier_name: string | null;
        created_at: Date;
      }>(
        `SELECT id, receipt_code, customer_name, payment_method,
                total_amount, paid_amount, change_amount, notes,
                sale_date::text AS sale_date, cashier_name, created_at
         FROM canteen_sales
         WHERE id = $1
         FOR UPDATE`,
        [saleId],
      );

      const currentSale = saleRes.rows[0];
      if (!currentSale) {
        return {
          ok: false as const,
          status: 404,
          code: 'SALE_NOT_FOUND',
          error: 'Transaksi penjualan kantin tidak ditemukan.',
        };
      }

      const fromMethod = currentSale.payment_method;
      if (fromMethod === nextMethod) {
        return {
          ok: false as const,
          status: 400,
          code: 'SAME_PAYMENT_METHOD',
          error: `Metode pembayaran transaksi ${currentSale.receipt_code} sudah tercatat sebagai ${formatCanteenMethodLabel(nextMethod)}.`,
        };
      }

      const totalAmount = Number(currentSale.total_amount);
      const nextPaidAmount =
        nextMethod === 'cash' && rawPaidAmount !== undefined ? rawPaidAmount : totalAmount;

      if (nextPaidAmount < totalAmount) {
        return {
          ok: false as const,
          status: 400,
          code: 'INSUFFICIENT_PAYMENT',
          error: `Nominal uang diterima (${formatIdr(nextPaidAmount)}) kurang dari total belanja (${formatIdr(totalAmount)}).`,
        };
      }

      const nextChangeAmount =
        nextMethod === 'cash' ? Math.max(0, nextPaidAmount - totalAmount) : 0;

      const updatedRes = await client.query<{
        id: string;
        receipt_code: string;
        customer_name: string;
        payment_method: CanteenSalePaymentMethod;
        total_amount: number;
        paid_amount: number;
        change_amount: number;
        notes: string | null;
        sale_date: string;
        cashier_name: string | null;
        created_at: Date;
      }>(
        `UPDATE canteen_sales
         SET payment_method = $1,
             paid_amount = $2,
             change_amount = $3
         WHERE id = $4
         RETURNING id, receipt_code, customer_name, payment_method,
                   total_amount, paid_amount, change_amount, notes,
                   sale_date::text AS sale_date, cashier_name, created_at`,
        [nextMethod, nextPaidAmount, nextChangeAmount, currentSale.id],
      );
      const updatedSale = updatedRes.rows[0]!;

      const lineRes = await client.query<{
        id: string;
        sale_id: string;
        item_id: string | null;
        item_name: string;
        item_unit: string;
        unit_price: number;
        quantity: number;
        subtotal: number;
      }>(
        `SELECT id, sale_id, item_id, item_name, item_unit, unit_price, quantity, subtotal
         FROM canteen_sale_items
         WHERE sale_id = ANY($1::uuid[])
         ORDER BY created_at ASC, item_name ASC`,
        [[updatedSale.id]],
      );

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'CANTEEN_SALE_PAYMENT_METHOD_UPDATED',
          entity: 'canteen_sales',
          entityId: updatedSale.id,
          beforeData: {
            receiptCode: currentSale.receipt_code,
            paymentMethod: fromMethod,
            paidAmount: Number(currentSale.paid_amount),
            changeAmount: Number(currentSale.change_amount),
          },
          afterData: {
            receiptCode: updatedSale.receipt_code,
            paymentMethod: nextMethod,
            paidAmount: nextPaidAmount,
            changeAmount: nextChangeAmount,
            reason: reason?.trim() || null,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: {
          fromMethod,
          sale: {
            id: updatedSale.id,
            receiptCode: updatedSale.receipt_code,
            customerName: updatedSale.customer_name,
            paymentMethod: updatedSale.payment_method,
            totalAmount: Number(updatedSale.total_amount),
            paidAmount: Number(updatedSale.paid_amount),
            changeAmount: Number(updatedSale.change_amount),
            notes: updatedSale.notes,
            saleDate: updatedSale.sale_date,
            cashierName: updatedSale.cashier_name,
            createdAt: updatedSale.created_at.toISOString(),
            items: lineRes.rows.map((l) => ({
              id: l.id,
              saleId: l.sale_id,
              itemId: l.item_id,
              itemName: l.item_name,
              itemUnit: l.item_unit,
              unitPrice: Number(l.unit_price),
              quantity: Number(l.quantity),
              subtotal: Number(l.subtotal),
            })),
          },
        },
      };
    },
    pool,
  );
}

async function resetCanteenRowToZeroInTx(
  client: PoolClient,
  item: CanteenItemDbRow,
  actorId: string,
  reasonNote: string,
  stockDate: string,
): Promise<{ previousStock: number; item: CanteenItemRecord }> {
  const stockBefore = Math.max(0, item.current_stock);
  const updRes = await client.query<CanteenItemDbRow>(
    `UPDATE canteen_items SET current_stock = $1 WHERE id = $2
     RETURNING ${CANTEEN_ITEM_SELECT_COLUMNS}`,
    [0, item.id],
  );
  const updated = updRes.rows[0]!;

  if (stockBefore > 0) {
    await client.query(
      `INSERT INTO canteen_stock_movements (
         item_id, movement_type, quantity, stock_before, stock_after, reason, notes, created_by, stock_date
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [item.id, 'OUT', stockBefore, stockBefore, 0, 'RESET_STOK', reasonNote, actorId, stockDate],
    );
  }

  return {
    previousStock: stockBefore,
    item: toCanteenItemRecord(updated),
  };
}

export async function resetCanteenItemStock(
  actor: AuthUser,
  input: unknown,
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<{ previousStock: number; item: CanteenItemRecord }>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const parsed = resetCanteenItemSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data reset stok barang tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { itemId, notes, stockDate: rawStockDate } = parsed.data;
  const dateCheck = resolveMutationStockDate(rawStockDate);
  if (!dateCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: dateCheck.error,
    };
  }
  const cleanNotes = notes?.trim() || null;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const itemRes = await client.query<CanteenItemDbRow>(
        `SELECT id, name, category, unit, current_stock, min_stock, notes, is_active, created_at, updated_at
         FROM canteen_items
         WHERE id = $1
         FOR UPDATE`,
        [itemId],
      );
      const item = itemRes.rows[0];
      if (!item) {
        return {
          ok: false as const,
          status: 404,
          code: 'NOT_FOUND',
          error: 'Barang kantin tidak ditemukan.',
        };
      }

      const resetResult = await resetCanteenRowToZeroInTx(
        client,
        item,
        actor.id,
        cleanNotes ?? 'Reset stok barang kembali ke 0',
        dateCheck.stockDate,
      );

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'CANTEEN_STOCK_RESET',
          entity: 'canteen_items',
          entityId: item.id,
          beforeData: { name: item.name, currentStock: resetResult.previousStock },
          afterData: { name: resetResult.item.name, currentStock: 0, notes: cleanNotes },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: resetResult,
      };
    },
    pool,
  );
}

export async function resetAllCanteenStock(
  actor: AuthUser,
  input: unknown = {},
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<{ resetCount: number; items: CanteenItemRecord[] }>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const parsed = resetAllCanteenSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data reset semua stok kantin tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const dateCheck = resolveMutationStockDate(parsed.data.stockDate);
  if (!dateCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: dateCheck.error,
    };
  }
  const cleanNotes = parsed.data.notes?.trim() || null;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const rowsRes = await client.query<CanteenItemDbRow>(
        `SELECT id, name, category, unit, current_stock, min_stock, notes, is_active, created_at, updated_at
         FROM canteen_items
         WHERE current_stock > 0
         ORDER BY lower(name) ASC
         FOR UPDATE`,
      );

      const updatedItems: CanteenItemRecord[] = [];
      for (const item of rowsRes.rows) {
        const resetResult = await resetCanteenRowToZeroInTx(
          client,
          item,
          actor.id,
          cleanNotes ?? 'Reset semua stok kantin kembali ke 0',
          dateCheck.stockDate,
        );
        updatedItems.push(resetResult.item);
      }

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'CANTEEN_ALL_STOCK_RESET',
          entity: 'canteen_items',
          entityId: 'bulk-reset',
          afterData: {
            resetCount: updatedItems.length,
            itemIds: updatedItems.map((i) => i.id),
            notes: cleanNotes,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: {
          resetCount: updatedItems.length,
          items: updatedItems,
        },
      };
    },
    pool,
  );
}

export async function deleteCanteenItem(
  actor: AuthUser,
  input: unknown,
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<{ id: string; name: string; previousStock: number }>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const parsed = deleteCanteenItemSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'ID barang kantin tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { itemId } = parsed.data;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const itemRes = await client.query<{
        id: string;
        name: string;
        category: string;
        unit: string;
        current_stock: number;
      }>(
        `SELECT id, name, category, unit, current_stock
         FROM canteen_items
         WHERE id = $1
         FOR UPDATE`,
        [itemId],
      );
      const item = itemRes.rows[0];
      if (!item) {
        return {
          ok: false as const,
          status: 404,
          code: 'NOT_FOUND',
          error: 'Barang kantin tidak ditemukan.',
        };
      }

      await client.query(`DELETE FROM canteen_items WHERE id = $1`, [item.id]);

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'CANTEEN_ITEM_DELETED',
          entity: 'canteen_items',
          entityId: item.id,
          beforeData: {
            name: item.name,
            category: item.category,
            unit: item.unit,
            currentStock: item.current_stock,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: {
          id: item.id,
          name: item.name,
          previousStock: item.current_stock,
        },
      };
    },
    pool,
  );
}

export async function resetWaterStock(
  actor: AuthUser,
  input: unknown = {},
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<{ previousCartons: number; state: WaterStockState }>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const parsed = resetWaterStockSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsed.error.issues[0]?.message ?? 'Data reset stok air tidak valid.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const dateCheck = resolveMutationStockDate(parsed.data.stockDate);
  if (!dateCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: dateCheck.error,
    };
  }
  const cleanNotes = parsed.data.notes?.trim() || null;

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query(
        `INSERT INTO water_stock_state (id, item_name, current_cartons, min_alert_cartons)
         VALUES (1, 'Air Mineral (Dus)', 0, 10)
         ON CONFLICT (id) DO NOTHING`,
      );

      const stateRes = await client.query<{
        item_name: string;
        current_cartons: number;
        min_alert_cartons: number;
        updated_at: Date;
      }>(
        `SELECT item_name, current_cartons, min_alert_cartons, updated_at
         FROM water_stock_state
         WHERE id = 1
         FOR UPDATE`,
      );
      const stockBefore = Math.max(0, stateRes.rows[0]?.current_cartons ?? 0);

      const updRes = await client.query<{
        item_name: string;
        current_cartons: number;
        min_alert_cartons: number;
        updated_at: Date;
      }>(
        `UPDATE water_stock_state
         SET current_cartons = $1,
             updated_by = $2
         WHERE id = 1
         RETURNING item_name, current_cartons, min_alert_cartons, updated_at`,
        [0, actor.id],
      );
      const updated = updRes.rows[0]!;

      if (stockBefore > 0) {
        await client.query(
          `INSERT INTO water_stock_movements (
             movement_type, trigger_event, requested_cartons, actual_cartons,
             shortfall_cartons, stock_before, stock_after, notes, created_by, stock_date
           )
           VALUES ($1, 'MANUAL', $2, $2, 0, $3, $4, $5, $6, $7)`,
          [
            'OUT',
            stockBefore,
            stockBefore,
            0,
            cleanNotes ?? 'Reset stok air dus kembali ke 0',
            actor.id,
            dateCheck.stockDate,
          ],
        );
      }

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'WATER_STOCK_RESET',
          entity: 'water_stock_state',
          entityId: '1',
          beforeData: {
            itemName: updated.item_name,
            currentCartons: stockBefore,
          },
          afterData: {
            itemName: updated.item_name,
            currentCartons: 0,
            notes: cleanNotes,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: {
          previousCartons: stockBefore,
          state: {
            itemName: updated.item_name,
            currentCartons: updated.current_cartons,
            minAlertCartons: updated.min_alert_cartons,
            updatedAt: updated.updated_at.toISOString(),
          },
        },
      };
    },
    pool,
  );
}

const canteenItemIdSchema = z.string().uuid('ID barang kantin tidak valid');

export async function uploadCanteenItemPhoto(
  actor: AuthUser,
  input: {
    itemId: string;
    fileName: string;
    fileBytes: Uint8Array;
  },
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<CanteenItemRecord>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const parsedId = canteenItemIdSchema.safeParse(input.itemId);
  if (!parsedId.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsedId.error.issues[0]?.message ?? 'ID barang kantin tidak valid.',
    };
  }

  if (input.fileBytes.byteLength === 0) {
    return {
      ok: false,
      status: 400,
      code: 'EMPTY_FILE',
      error: 'Pilih foto produk terlebih dahulu.',
    };
  }

  if (input.fileBytes.byteLength > MAX_IMAGE_UPLOAD_BYTES) {
    return {
      ok: false,
      status: 400,
      code: 'FILE_TOO_LARGE',
      error: 'Ukuran foto produk maksimal 5 MB.',
    };
  }

  const detectedMime = detectSupportedImageMimeType(input.fileBytes);
  if (!detectedMime) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_IMAGE_FORMAT',
      error: 'Format foto tidak didukung. Unggah gambar PNG, JPG/JPEG, atau WebP.',
    };
  }

  const safeFileName = sanitizeImageFileName(input.fileName, 'produk-kantin');

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const existingRes = await client.query<{
        id: string;
        name: string;
        photo_file_name: string | null;
      }>(
        `SELECT id, name, photo_file_name
         FROM canteen_items
         WHERE id = $1
         FOR UPDATE`,
        [parsedId.data],
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        return {
          ok: false as const,
          status: 404,
          code: 'NOT_FOUND',
          error: 'Barang kantin tidak ditemukan.',
        };
      }

      const updRes = await client.query<CanteenItemDbRow>(
        `UPDATE canteen_items
         SET photo_file_name = $1,
             photo_mime_type = $2,
             photo_file_size = $3,
             photo_data = $4,
             photo_updated_at = NOW()
         WHERE id = $5
         RETURNING ${CANTEEN_ITEM_SELECT_COLUMNS}`,
        [
          safeFileName,
          detectedMime,
          input.fileBytes.byteLength,
          Buffer.from(input.fileBytes),
          existing.id,
        ],
      );
      const updated = updRes.rows[0]!;

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'CANTEEN_ITEM_PHOTO_UPDATED',
          entity: 'canteen_items',
          entityId: existing.id,
          beforeData: {
            name: existing.name,
            photoFileName: existing.photo_file_name,
          },
          afterData: {
            name: updated.name,
            photoFileName: safeFileName,
            photoMimeType: detectedMime,
            photoFileSize: input.fileBytes.byteLength,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: toCanteenItemRecord(updated),
      };
    },
    pool,
  );
}

export async function removeCanteenItemPhoto(
  actor: AuthUser,
  input: { itemId: string },
  meta: InventoryRequestMeta = {},
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<CanteenItemRecord>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const parsedId = canteenItemIdSchema.safeParse(input.itemId);
  if (!parsedId.success) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      error: parsedId.error.issues[0]?.message ?? 'ID barang kantin tidak valid.',
    };
  }

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const existingRes = await client.query<{
        id: string;
        name: string;
        photo_file_name: string | null;
      }>(
        `SELECT id, name, photo_file_name
         FROM canteen_items
         WHERE id = $1
         FOR UPDATE`,
        [parsedId.data],
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        return {
          ok: false as const,
          status: 404,
          code: 'NOT_FOUND',
          error: 'Barang kantin tidak ditemukan.',
        };
      }

      const updRes = await client.query<CanteenItemDbRow>(
        `UPDATE canteen_items
         SET photo_file_name = NULL,
             photo_mime_type = NULL,
             photo_file_size = NULL,
             photo_data = NULL,
             photo_updated_at = NULL
         WHERE id = $1
         RETURNING ${CANTEEN_ITEM_SELECT_COLUMNS}`,
        [existing.id],
      );
      const updated = updRes.rows[0]!;

      await writeAuditLog(
        {
          actorId: actor.id,
          actorRole: actor.role,
          action: 'CANTEEN_ITEM_PHOTO_REMOVED',
          entity: 'canteen_items',
          entityId: existing.id,
          beforeData: {
            name: existing.name,
            photoFileName: existing.photo_file_name,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        client,
      );

      return {
        ok: true as const,
        data: toCanteenItemRecord(updated),
      };
    },
    pool,
  );
}

export async function getCanteenItemPhotoBinary(
  actor: AuthUser,
  itemId: string,
  pool: Pool = getAppPool(),
): Promise<{
  fileName: string;
  mimeType: string;
  bytes: Buffer;
} | null> {
  if (assertInventoryAccess(actor)) {
    return null;
  }

  const parsedId = canteenItemIdSchema.safeParse(itemId);
  if (!parsedId.success) {
    return null;
  }

  return withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const res = await client.query<{
        photo_file_name: string | null;
        photo_mime_type: string | null;
        photo_data: Buffer | null;
      }>(
        `SELECT photo_file_name, photo_mime_type, photo_data
         FROM canteen_items
         WHERE id = $1
         LIMIT 1`,
        [parsedId.data],
      );
      const row = res.rows[0];
      if (!row?.photo_data || !row.photo_mime_type) {
        return null;
      }
      return {
        fileName: row.photo_file_name ?? 'produk-kantin',
        mimeType: row.photo_mime_type,
        bytes: Buffer.from(row.photo_data),
      };
    },
    pool,
  );
}
