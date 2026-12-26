'use server';

import { revalidatePath } from 'next/cache';
import { getRequestMetadata } from '@/lib/request-meta';
import { isAuthError, requireRole } from '@/modules/auth/guards';
import {
  adjustCanteenStock,
  adjustWaterStock,
  createCanteenItem,
  createCanteenSale,
  updateCanteenItem,
  updateCanteenSalePaymentMethod,
  updateWaterStockSettings,
  resetCanteenItemStock,
  resetAllCanteenStock,
  deleteCanteenItem,
  resetWaterStock,
  type CanteenItemRecord,
  type CanteenSalePaymentMethod,
  type CanteenSaleRecord,
  type WaterStockState,
} from './service';

export interface InventoryActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  message?: string;
  data?: T;
  fieldErrors?: Record<string, string[]>;
}

function revalidateInventoryPaths() {
  revalidatePath('/admin/kantin');
  revalidatePath('/admin/stok-air');
  revalidatePath('/admin/laporan');
  revalidatePath('/admin');
}

export async function createCanteenItemAction(input: {
  name: string;
  category: string;
  unit: string;
  unitPrice?: number;
  initialStock: number;
  minStock: number;
  notes?: string;
  stockDate?: string;
}): Promise<InventoryActionResult<CanteenItemRecord>> {
  try {
    const actor = await requireRole(['admin']);
    const meta = await getRequestMetadata();
    const res = await createCanteenItem(actor, input, meta);

    if (!res.ok) {
      return {
        ok: false,
        error: res.error,
        fieldErrors: res.fieldErrors,
      };
    }

    revalidateInventoryPaths();
    return {
      ok: true,
      data: res.data,
      message: `Barang "${res.data.name}" ditambahkan ke kantin (stok awal ${res.data.currentStock} ${res.data.unit}).`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function adjustCanteenStockAction(input: {
  itemId: string;
  movementType: 'IN' | 'OUT';
  quantity: number;
  reason: string;
  notes?: string;
  stockDate?: string;
}): Promise<InventoryActionResult<CanteenItemRecord>> {
  try {
    const actor = await requireRole(['admin']);
    const meta = await getRequestMetadata();
    const res = await adjustCanteenStock(actor, input, meta);

    if (!res.ok) {
      return {
        ok: false,
        error: res.error,
        fieldErrors: res.fieldErrors,
      };
    }

    revalidateInventoryPaths();
    const verb = input.movementType === 'IN' ? 'ditambah' : 'dikurangi';
    return {
      ok: true,
      data: res.data.item,
      message: `Stok "${res.data.item.name}" berhasil ${verb} ${input.quantity} ${res.data.item.unit} (sisa ${res.data.item.currentStock} ${res.data.item.unit}).`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function updateCanteenItemAction(input: {
  itemId: string;
  name: string;
  category: string;
  unit: string;
  unitPrice?: number;
  minStock: number;
  notes?: string;
  isActive?: boolean;
}): Promise<InventoryActionResult<CanteenItemRecord>> {
  try {
    const actor = await requireRole(['admin']);
    const meta = await getRequestMetadata();
    const res = await updateCanteenItem(actor, input, meta);

    if (!res.ok) {
      return {
        ok: false,
        error: res.error,
        fieldErrors: res.fieldErrors,
      };
    }

    revalidateInventoryPaths();
    return {
      ok: true,
      data: res.data,
      message: `Informasi barang "${res.data.name}" berhasil diperbarui.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function adjustWaterStockAction(input: {
  movementType: 'IN' | 'OUT';
  quantity: number;
  notes?: string;
  stockDate?: string;
}): Promise<InventoryActionResult<WaterStockState>> {
  try {
    const actor = await requireRole(['admin']);
    const meta = await getRequestMetadata();
    const res = await adjustWaterStock(actor, input, meta);

    if (!res.ok) {
      return {
        ok: false,
        error: res.error,
        fieldErrors: res.fieldErrors,
      };
    }

    revalidateInventoryPaths();
    const verb = input.movementType === 'IN' ? 'ditambahkan' : 'dikurangi';
    return {
      ok: true,
      data: res.data.state,
      message: `Stok air per dus berhasil ${verb} ${input.quantity} dus (total sekarang ${res.data.state.currentCartons} dus).`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function updateWaterStockSettingsAction(input: {
  itemName: string;
  minAlertCartons: number;
}): Promise<InventoryActionResult<WaterStockState>> {
  try {
    const actor = await requireRole(['admin']);
    const meta = await getRequestMetadata();
    const res = await updateWaterStockSettings(actor, input, meta);

    if (!res.ok) {
      return {
        ok: false,
        error: res.error,
        fieldErrors: res.fieldErrors,
      };
    }

    revalidateInventoryPaths();
    return {
      ok: true,
      data: res.data,
      message: `Pengaturan stok "${res.data.itemName}" disimpan (batas pengingat ${res.data.minAlertCartons} dus).`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

type InventoryActionServiceOutcome<T> =
  { ok: true; data: T } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

async function executeInventoryMutation<T>(
  run: (
    actor: Awaited<ReturnType<typeof requireRole>>,
    meta: Awaited<ReturnType<typeof getRequestMetadata>>,
  ) => Promise<InventoryActionServiceOutcome<T>>,
  formatMessage: (data: T) => string,
): Promise<InventoryActionResult<T>> {
  try {
    const actor = await requireRole(['admin']);
    const meta = await getRequestMetadata();
    const res = await run(actor, meta);

    if (!res.ok) {
      return {
        ok: false,
        error: res.error,
        fieldErrors: res.fieldErrors,
      };
    }

    revalidateInventoryPaths();
    return {
      ok: true,
      data: res.data,
      message: formatMessage(res.data),
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function resetCanteenItemStockAction(input: {
  itemId: string;
  notes?: string;
  stockDate?: string;
}): Promise<InventoryActionResult<{ previousStock: number; item: CanteenItemRecord }>> {
  return executeInventoryMutation(
    (actor, meta) => resetCanteenItemStock(actor, input, meta),
    (data) =>
      data.previousStock > 0
        ? `Stok "${data.item.name}" berhasil direset dari ${data.previousStock} ${data.item.unit} menjadi 0.`
        : `Stok "${data.item.name}" sudah berada di 0 ${data.item.unit}.`,
  );
}

export async function resetAllCanteenStockAction(input?: {
  notes?: string;
  stockDate?: string;
}): Promise<InventoryActionResult<{ resetCount: number; items: CanteenItemRecord[] }>> {
  return executeInventoryMutation(
    (actor, meta) => resetAllCanteenStock(actor, input ?? {}, meta),
    (data) =>
      data.resetCount > 0
        ? `${data.resetCount} barang kantin berhasil direset stoknya ke 0.`
        : 'Semua stok barang kantin sudah berada di 0.',
  );
}

export async function deleteCanteenItemAction(input: {
  itemId: string;
}): Promise<InventoryActionResult<{ id: string; name: string; previousStock: number }>> {
  return executeInventoryMutation(
    (actor, meta) => deleteCanteenItem(actor, input, meta),
    (data) => `Barang "${data.name}" berhasil dihapus dari daftar kantin.`,
  );
}

export async function createCanteenSaleAction(input: {
  customerName: string;
  paymentMethod: CanteenSalePaymentMethod;
  paidAmount?: number;
  notes?: string;
  stockDate?: string;
  items: Array<{ itemId: string; quantity: number }>;
}): Promise<
  InventoryActionResult<{
    sale: CanteenSaleRecord;
    updatedItems: CanteenItemRecord[];
  }>
> {
  return executeInventoryMutation(
    (actor, meta) => createCanteenSale(actor, input, meta),
    (data) =>
      `Pembayaran struk ${data.sale.receiptCode} (${data.sale.customerName}) berhasil dicatat.`,
  );
}

export async function updateCanteenSalePaymentMethodAction(input: {
  saleId: string;
  paymentMethod: CanteenSalePaymentMethod;
  paidAmount?: number;
  reason?: string;
}): Promise<
  InventoryActionResult<{
    sale: CanteenSaleRecord;
    fromMethod: CanteenSalePaymentMethod;
  }>
> {
  return executeInventoryMutation(
    (actor, meta) => updateCanteenSalePaymentMethod(actor, input, meta),
    (data) => {
      const label =
        data.sale.paymentMethod === 'cash'
          ? 'Tunai'
          : data.sale.paymentMethod === 'qris'
            ? 'QRIS'
            : 'Transfer Bank';
      return `Metode pembayaran struk ${data.sale.receiptCode} diubah menjadi ${label}. Laporan otomatis disinkronkan.`;
    },
  );
}

export async function resetWaterStockAction(input?: {
  notes?: string;
  stockDate?: string;
}): Promise<InventoryActionResult<{ previousCartons: number; state: WaterStockState }>> {
  return executeInventoryMutation(
    (actor, meta) => resetWaterStock(actor, input ?? {}, meta),
    (data) =>
      data.previousCartons > 0
        ? `Stok "${data.state.itemName}" berhasil direset dari ${data.previousCartons} dus menjadi 0 dus.`
        : `Stok "${data.state.itemName}" sudah berada di 0 dus.`,
  );
}
