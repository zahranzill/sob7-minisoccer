import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { getAppPool } from '@/db/pool';
import { withDbContext } from '@/db/context';
import type { BookingStatus, PaymentStatus } from '@/db/types';
import { writeAuditLog } from '@/lib/audit';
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
  currentStock: number;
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
  createdByName: string | null;
  createdAt: string;
}

export interface CanteenInventoryOverview {
  items: CanteenItemRecord[];
  movements: CanteenMovementRecord[];
  summary: {
    totalItems: number;
    activeItems: number;
    totalUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
    todayInCount: number;
    todayOutCount: number;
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
  createdByName: string | null;
  createdAt: string;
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
  state: WaterStockState;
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

const createCanteenItemSchema = z.object({
  name: z.string().trim().min(2, 'Nama barang minimal 2 karakter').max(120),
  category: z.string().trim().min(2, 'Kategori minimal 2 karakter').max(60).default('Minuman'),
  unit: z.string().trim().min(1, 'Satuan barang wajib diisi').max(30).default('pcs'),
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
});

const updateCanteenItemSchema = z.object({
  itemId: z.string().uuid('ID barang tidak valid'),
  name: z.string().trim().min(2, 'Nama barang minimal 2 karakter').max(120),
  category: z.string().trim().min(2, 'Kategori minimal 2 karakter').max(60),
  unit: z.string().trim().min(1, 'Satuan barang wajib diisi').max(30),
  minStock: z.coerce
    .number()
    .int('Batas minimum harus bilangan bulat')
    .min(0, 'Batas stok minimum tidak boleh negatif')
    .max(10_000),
  notes: z.string().trim().max(240).optional(),
  isActive: z.boolean().optional(),
});

const adjustWaterStockSchema = z.object({
  movementType: z.enum(['IN', 'OUT']),
  quantity: z.coerce
    .number()
    .int('Jumlah dus harus bilangan bulat')
    .min(1, 'Jumlah minimal 1 dus')
    .max(100_000),
  notes: z.string().trim().max(240).optional(),
});

const updateWaterSettingsSchema = z.object({
  itemName: z.string().trim().min(2, 'Nama label air minimal 2 karakter').max(120),
  minAlertCartons: z.coerce
    .number()
    .int('Batas peringatan harus bilangan bulat')
    .min(0, 'Batas peringatan tidak boleh negatif')
    .max(10_000),
});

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

  const insertRes = await params.client.query<{ id: string }>(
    `INSERT INTO water_stock_movements (
       movement_type, trigger_event, booking_id, booking_code, booking_hours,
       requested_cartons, actual_cartons, shortfall_cartons,
       stock_before, stock_after, notes, created_by
     )
     VALUES (
       'BOOKING_DEDUCTION', $1, $2, $3, $4,
       $5, $6, $7,
       $8, $9, $10, $11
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
  pool: Pool = getAppPool(),
  now: Date = new Date(),
): Promise<InventoryServiceResult<CanteenInventoryOverview>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const todayDate = getJakartaParts(now).localDate;
  const todayStart = jakartaDateHourToDate(todayDate, 0);
  const todayEnd = jakartaDateHourToDate(todayDate, 24);

  const data = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      const [itemsRes, movementsRes] = await Promise.all([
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
          created_by_name: string | null;
          created_at: Date;
        }>(
          `SELECT
             m.id, m.item_id,
             i.name AS item_name,
             i.unit AS item_unit,
             m.movement_type, m.quantity, m.stock_before, m.stock_after,
             m.reason, m.notes,
             u.name AS created_by_name,
             m.created_at
           FROM canteen_stock_movements m
           INNER JOIN canteen_items i ON i.id = m.item_id
           LEFT JOIN users u ON u.id = m.created_by
           ORDER BY m.created_at DESC
           LIMIT 80`,
        ),
      ]);

      const items: CanteenItemRecord[] = itemsRes.rows.map(toCanteenItemRecord);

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
        createdByName: m.created_by_name,
        createdAt: m.created_at.toISOString(),
      }));

      const activeItems = items.filter((item) => item.isActive);
      const totalUnits = activeItems.reduce((sum, item) => sum + item.currentStock, 0);
      const lowStockCount = activeItems.filter(
        (item) => item.currentStock > 0 && item.currentStock <= item.minStock,
      ).length;
      const outOfStockCount = activeItems.filter((item) => item.currentStock === 0).length;

      let todayInCount = 0;
      let todayOutCount = 0;
      const startMs = todayStart.getTime();
      const endMs = todayEnd.getTime();
      for (const m of movements) {
        const ts = new Date(m.createdAt).getTime();
        if (ts >= startMs && ts < endMs) {
          if (m.movementType === 'IN') todayInCount += m.quantity;
          if (m.movementType === 'OUT') todayOutCount += m.quantity;
        }
      }

      return {
        items,
        movements,
        summary: {
          totalItems: items.length,
          activeItems: activeItems.length,
          totalUnits,
          lowStockCount,
          outOfStockCount,
          todayInCount,
          todayOutCount,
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

  const { name, category, unit, initialStock, minStock, notes } = parsed.data;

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
             name, category, unit, current_stock, min_stock, notes, is_active, created_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, true, $7)
           RETURNING ${CANTEEN_ITEM_SELECT_COLUMNS}`,
          [name, category, unit, initialStock, minStock, notes || null, actor.id],
        );
        const row = insRes.rows[0]!;

        if (initialStock > 0) {
          await client.query(
            `INSERT INTO canteen_stock_movements (
               item_id, movement_type, quantity, stock_before, stock_after,
               reason, notes, created_by
             )
             VALUES ($1, 'IN', $2, 0, $2, 'STOK_AWAL', $3, $4)`,
            [row.id, initialStock, notes || 'Input barang baru dengan stok awal', actor.id],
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

  const { itemId, movementType, quantity, reason, notes } = parsed.data;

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
           reason, notes, created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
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

  const { itemId, name, category, unit, minStock, notes, isActive } = parsed.data;

  try {
    return await withDbContext(
      { userId: actor.id, role: actor.role },
      async (client) => {
        const curRes = await client.query<{
          id: string;
          name: string;
          category: string;
          unit: string;
          current_stock: number;
          min_stock: number;
          notes: string | null;
          is_active: boolean;
        }>(
          `SELECT id, name, category, unit, current_stock, min_stock, notes, is_active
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
               min_stock = $4,
               notes = $5,
               is_active = $6
           WHERE id = $7
           RETURNING ${CANTEEN_ITEM_SELECT_COLUMNS}`,
          [name, category, unit, minStock, notes ?? null, isActive ?? cur.is_active, itemId],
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
              minStock: cur.min_stock,
              isActive: cur.is_active,
            },
            afterData: {
              name: updated.name,
              category: updated.category,
              unit: updated.unit,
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
  pool: Pool = getAppPool(),
): Promise<InventoryServiceResult<WaterStockOverview>> {
  const denied = assertInventoryAccess(actor);
  if (denied) return denied;

  const data = await withDbContext(
    { userId: actor.id, role: actor.role },
    async (client) => {
      await client.query(
        `INSERT INTO water_stock_state (id, item_name, current_cartons, min_alert_cartons)
         VALUES (1, 'Air Mineral (Dus)', 0, 10)
         ON CONFLICT (id) DO NOTHING`,
      );

      const [stateRes, movementsRes, bookingsRes] = await Promise.all([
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
          created_by_name: string | null;
          created_at: Date;
        }>(
          `SELECT
             m.id, m.movement_type, m.trigger_event,
             m.booking_id, m.booking_code, m.booking_hours,
             m.requested_cartons, m.actual_cartons, m.shortfall_cartons,
             m.stock_before, m.stock_after, m.notes,
             u.name AS created_by_name,
             m.created_at
           FROM water_stock_movements m
           LEFT JOIN users u ON u.id = m.created_by
           ORDER BY m.created_at DESC
           LIMIT 100`,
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
           ORDER BY lower(b.time_range) DESC
           LIMIT 30`,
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
        createdByName: m.created_by_name,
        createdAt: m.created_at.toISOString(),
      }));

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

      const totalDeductedForBookings = movements
        .filter((m) => m.movementType === 'BOOKING_DEDUCTION')
        .reduce((sum, m) => sum + m.actualCartons, 0);
      const totalShortfallCartons = movements
        .filter((m) => m.movementType === 'BOOKING_DEDUCTION')
        .reduce((sum, m) => sum + m.shortfallCartons, 0);
      const totalRestocked = movements
        .filter((m) => m.movementType === 'IN')
        .reduce((sum, m) => sum + m.actualCartons, 0);
      const pendingBookings = recentBookings.filter(
        (b) => !b.deducted && (b.status === 'CONFIRMED' || b.status === 'PENDING_PAYMENT'),
      );

      return {
        state,
        movements,
        recentBookings,
        summary: {
          currentCartons: state.currentCartons,
          isLowStock: state.currentCartons <= state.minAlertCartons,
          totalDeductedForBookings,
          totalShortfallCartons,
          totalRestocked,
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

  const { movementType, quantity, notes } = parsed.data;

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
           stock_before, stock_after, notes, created_by
         )
         VALUES (
           $1, 'MANUAL', NULL, NULL, NULL,
           $2, $2, 0,
           $3, $4, $5, $6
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
});

const resetAllCanteenSchema = z
  .object({
    notes: z.string().trim().max(300, 'Catatan maksimal 300 karakter.').optional(),
  })
  .optional()
  .default({});

const deleteCanteenItemSchema = z.object({
  itemId: z.string().uuid('ID barang kantin tidak valid.'),
});

const resetWaterStockSchema = z
  .object({
    notes: z.string().trim().max(300, 'Catatan maksimal 300 karakter.').optional(),
  })
  .optional()
  .default({});

const CANTEEN_ITEM_SELECT_COLUMNS =
  'id, name, category, unit, current_stock, min_stock, notes, is_active, (photo_data IS NOT NULL) AS has_photo, photo_file_name, photo_updated_at, created_at, updated_at';

type CanteenItemDbRow = {
  id: string;
  name: string;
  category: string;
  unit: string;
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

async function resetCanteenRowToZeroInTx(
  client: PoolClient,
  item: CanteenItemDbRow,
  actorId: string,
  reasonNote: string,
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
         item_id, movement_type, quantity, stock_before, stock_after, reason, notes, created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [item.id, 'OUT', stockBefore, stockBefore, 0, 'RESET_STOK', reasonNote, actorId],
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

  const { itemId, notes } = parsed.data;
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
             shortfall_cartons, stock_before, stock_after, notes, created_by
           )
           VALUES ($1, 'MANUAL', $2, $2, 0, $3, $4, $5, $6)`,
          [
            'OUT',
            stockBefore,
            stockBefore,
            0,
            cleanNotes ?? 'Reset stok air dus kembali ke 0',
            actor.id,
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
