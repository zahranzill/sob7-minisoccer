'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpCircle,
  Banknote,
  CalendarDays,
  Camera,
  CreditCard,
  Download,
  FileDown,
  FileSpreadsheet,
  History,
  ImageIcon,
  Minus,
  Package,
  Pencil,
  Printer,
  QrCode,
  Receipt,
  RotateCcw,
  ShoppingCart,
  Trash2,
  Plus,
  Search,
  Sparkles,
  Store,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatIdr, formatJakartaDate, formatJakartaDateTime } from '@/lib/format';
import { MAX_IMAGE_UPLOAD_BYTES } from '@/lib/image-upload';
import { cn } from '@/lib/utils';
import {
  buildInventoryExportQuery,
  InventoryDateBar,
  resolveInventoryPeriodSelection,
  type InventoryPeriodSelection,
} from '@/components/admin/inventory-date-bar';
import { CanteenThermalReceiptDialog } from '@/components/admin/thermal-receipt-dialog';
import {
  adjustCanteenStockAction,
  createCanteenItemAction,
  createCanteenSaleAction,
  updateCanteenItemAction,
  updateCanteenSalePaymentMethodAction,
  resetCanteenItemStockAction,
  resetAllCanteenStockAction,
  deleteCanteenItemAction,
} from '@/modules/inventory/actions';
import type {
  CanteenInventoryOverview,
  CanteenItemRecord,
  CanteenMovementType,
  CanteenSalePaymentMethod,
  CanteenSaleRecord,
} from '@/modules/inventory/service';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type StockFilter = 'all' | 'low' | 'inactive';

const CATEGORY_PRESETS = ['Minuman', 'Makanan Ringan', 'Perlengkapan', 'Lainnya'];
const UNIT_PRESETS = ['pcs', 'botol', 'gelas', 'bungkus', 'dus', 'pack'];
const OUT_REASON_PRESETS = ['Rusak / Kedaluwarsa', 'Koreksi Stok', 'Pemakaian Internal'];

function getEffectiveStock(item: CanteenItemRecord): number {
  return item.closingStock ?? item.currentStock;
}

function getStockBadgeMeta(item: CanteenItemRecord): {
  label: string;
  className: string;
} {
  const effectiveStock = getEffectiveStock(item);
  if (!item.isActive) {
    return {
      label: 'Nonaktif',
      className: 'border-slate-200 bg-slate-100 text-slate-600',
    };
  }
  if (effectiveStock === 0) {
    return {
      label: 'Stok Habis',
      className: 'border-rose-200 bg-rose-50 text-rose-700',
    };
  }
  if (effectiveStock <= item.minStock) {
    return {
      label: 'Menipis',
      className: 'border-amber-200 bg-amber-50 text-amber-800',
    };
  }
  return {
    label: 'Tersedia',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  };
}

const ALLOWED_PHOTO_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

function createSafePreviewUrl(file: File): string | null {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(file);
  }
  return null;
}

function revokeSafePreviewUrl(url: string | null) {
  if (url && url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

async function uploadProductPhotoRequest(
  itemId: string,
  file: File,
): Promise<{ ok: true; item: CanteenItemRecord } | { ok: false; error: string }> {
  const formData = new FormData();
  formData.append('photo', file);
  const res = await fetch(`/api/admin/canteen/${itemId}/photo`, {
    method: 'POST',
    body: formData,
  });
  const payload = (await res.json().catch(() => null)) as {
    item?: CanteenItemRecord;
    error?: string;
  } | null;
  if (!res.ok || !payload?.item) {
    return { ok: false, error: payload?.error ?? 'Gagal mengunggah foto produk.' };
  }
  return { ok: true, item: payload.item };
}

async function deleteProductPhotoRequest(
  itemId: string,
): Promise<{ ok: true; item: CanteenItemRecord } | { ok: false; error: string }> {
  const res = await fetch(`/api/admin/canteen/${itemId}/photo`, {
    method: 'DELETE',
  });
  const payload = (await res.json().catch(() => null)) as {
    item?: CanteenItemRecord;
    error?: string;
  } | null;
  if (!res.ok || !payload?.item) {
    return { ok: false, error: payload?.error ?? 'Gagal menghapus foto produk.' };
  }
  return { ok: true, item: payload.item };
}

function validateSelectedPhotoFile(file: File | null): file is File {
  if (!file) return false;
  if (file.type && !ALLOWED_PHOTO_TYPES.has(file.type.toLowerCase())) {
    toast.error('Format foto tidak didukung. Gunakan PNG, JPG/JPEG, atau WebP.');
    return false;
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    toast.error('Ukuran foto produk maksimal 5 MB.');
    return false;
  }
  return true;
}

function CanteenPhotoField({
  inputId,
  label,
  previewUrl,
  selectedFileName,
  existingFileName,
  markedForRemoval,
  disabled,
  onSelectFile,
  onClearSelected,
  onToggleRemoveExisting,
}: {
  inputId: string;
  label: string;
  previewUrl: string | null;
  selectedFileName: string | null;
  existingFileName?: string | null;
  markedForRemoval?: boolean;
  disabled?: boolean;
  onSelectFile: (file: File | null) => void;
  onClearSelected: () => void;
  onToggleRemoveExisting?: () => void;
}) {
  const showPreview = Boolean(previewUrl && !markedForRemoval);

  return (
    <Field>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-400">
          {showPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl!}
              alt="Preview foto produk"
              className="h-full w-full object-cover"
            />
          ) : (
            <ImageIcon className="h-6 w-6" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <Input
            id={inputId}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={disabled}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              if (!file) {
                onSelectFile(null);
                return;
              }
              if (!validateSelectedPhotoFile(file)) {
                e.target.value = '';
                return;
              }
              onSelectFile(file);
            }}
            className="h-auto cursor-pointer bg-white py-1.5 text-xs file:mr-2 file:rounded-md file:border-0 file:bg-blue-50 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-blue-700"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="truncate">
              {selectedFileName
                ? `File dipilih: ${selectedFileName}`
                : markedForRemoval
                  ? 'Foto saat ini akan dihapus saat disimpan'
                  : existingFileName
                    ? `Foto tersimpan: ${existingFileName}`
                    : 'Format PNG, JPG, atau WebP (maks. 5 MB)'}
            </span>
            <div className="flex items-center gap-2">
              {selectedFileName ? (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onClearSelected}
                  className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900"
                >
                  <X className="h-3.5 w-3.5" />
                  Batal pilih
                </button>
              ) : null}
              {!selectedFileName && existingFileName && onToggleRemoveExisting ? (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onToggleRemoveExisting}
                  className={cn(
                    'font-semibold',
                    markedForRemoval
                      ? 'text-blue-600 hover:text-blue-800'
                      : 'text-red-600 hover:text-red-800',
                  )}
                >
                  {markedForRemoval ? 'Batalkan hapus foto' : 'Hapus foto'}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </Field>
  );
}

export interface CanteenVenueInfo {
  name?: string;
  address?: string;
  whatsappNumber?: string;
}

export function CanteenInventoryPanel({
  overview,
  venueInfo,
  period,
}: {
  overview: CanteenInventoryOverview;
  venueInfo?: CanteenVenueInfo;
  period?: InventoryPeriodSelection;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [itemsOverride, setItemsOverride] = useState<{
    source: CanteenInventoryOverview;
    items: CanteenItemRecord[];
  } | null>(null);
  const [salesOverride, setSalesOverride] = useState<{
    source: CanteenInventoryOverview;
    sales: CanteenSaleRecord[];
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<StockFilter>('all');

  const items = itemsOverride?.source === overview ? itemsOverride.items : overview.items;
  const sales = useMemo(
    () => (salesOverride?.source === overview ? salesOverride.sales : (overview.sales ?? [])),
    [salesOverride, overview],
  );
  const fallbackToday = new Date().toISOString().slice(0, 10);
  const selectedDate = overview.selectedDate ?? fallbackToday;
  const todayDate = overview.todayDate ?? selectedDate;
  const effectivePeriod = resolveInventoryPeriodSelection({
    period,
    selectedDate,
    fromDate: overview.fromDate,
    toDate: overview.toDate,
    todayDate,
  });
  const isMultiDayPeriod = effectivePeriod.fromDate !== effectivePeriod.toDate;
  const hasExplicitDateContext = Boolean(overview.selectedDate && overview.todayDate);
  const isHistoricalDate = hasExplicitDateContext && selectedDate < todayDate;
  const isFutureDate = hasExplicitDateContext && !isMultiDayPeriod && selectedDate > todayDate;
  const activeStockDateParam =
    hasExplicitDateContext && !isMultiDayPeriod && selectedDate !== todayDate && !isFutureDate
      ? selectedDate
      : undefined;
  const formattedSelectedDate = formatJakartaDate(`${selectedDate}T12:00:00+07:00`);
  const exportQuery = buildInventoryExportQuery(effectivePeriod);
  const pdfExportHref = `/api/admin/canteen/export?format=pdf&${exportQuery}`;
  const xlsxExportHref = `/api/admin/canteen/export?format=xlsx&${exportQuery}`;
  const csvExportHref = `/api/admin/canteen/export?format=csv&${exportQuery}`;

  // Create item dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Minuman');
  const [newUnit, setNewUnit] = useState('botol');
  const [newUnitPrice, setNewUnitPrice] = useState('0');
  const [newInitialStock, setNewInitialStock] = useState('0');
  const [newMinStock, setNewMinStock] = useState('5');
  const [newNotes, setNewNotes] = useState('');
  const [newPhotoFile, setNewPhotoFile] = useState<File | null>(null);
  const [newPhotoPreview, setNewPhotoPreview] = useState<string | null>(null);

  // Adjust stock dialog state
  const [adjustTarget, setAdjustTarget] = useState<{
    item: CanteenItemRecord;
    mode: CanteenMovementType;
  } | null>(null);
  const [adjustQty, setAdjustQty] = useState('1');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustNotes, setAdjustNotes] = useState('');

  // Edit info dialog state
  const [editTarget, setEditTarget] = useState<CanteenItemRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('Minuman');
  const [editUnit, setEditUnit] = useState('pcs');
  const [editUnitPrice, setEditUnitPrice] = useState('0');
  const [editMinStock, setEditMinStock] = useState('5');
  const [editNotes, setEditNotes] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [editPhotoFile, setEditPhotoFile] = useState<File | null>(null);
  const [editPhotoPreview, setEditPhotoPreview] = useState<string | null>(null);
  const [editRemovePhoto, setEditRemovePhoto] = useState(false);

  // Preview foto produk
  const [photoPreviewTarget, setPhotoPreviewTarget] = useState<CanteenItemRecord | null>(null);

  // Kasir Penjualan & Pembayaran Kantin state
  const [cartQuantities, setCartQuantities] = useState<Record<string, number>>({});
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState<string>('all');
  const [saleCustomerName, setSaleCustomerName] = useState('');
  const [salePaymentMethod, setSalePaymentMethod] = useState<CanteenSalePaymentMethod>('cash');
  const [salePaidInput, setSalePaidInput] = useState('');
  const [saleNotes, setSaleNotes] = useState('');
  const [receiptSaleTarget, setReceiptSaleTarget] = useState<{
    sale: CanteenSaleRecord;
    justPaidMessage?: string | null;
  } | null>(null);
  const [editSaleMethodTarget, setEditSaleMethodTarget] = useState<CanteenSaleRecord | null>(null);
  const [editSaleMethod, setEditSaleMethod] = useState<CanteenSalePaymentMethod>('cash');
  const [editSalePaidInput, setEditSalePaidInput] = useState('');
  const [editSaleReason, setEditSaleReason] = useState('');

  useEffect(() => {
    return () => {
      revokeSafePreviewUrl(newPhotoPreview);
    };
  }, [newPhotoPreview]);

  useEffect(() => {
    return () => {
      revokeSafePreviewUrl(editPhotoPreview);
    };
  }, [editPhotoPreview]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const effectiveStock = getEffectiveStock(item);
      if (filter === 'low') {
        if (!item.isActive || effectiveStock > item.minStock) return false;
      } else if (filter === 'inactive') {
        if (item.isActive) return false;
      } else if (!item.isActive) {
        return false;
      }

      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.unit.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, filter]);

  const computedSummary = useMemo(() => {
    const active = items.filter((i) => i.isActive);
    const totalUnits = active.reduce((sum, i) => sum + getEffectiveStock(i), 0);
    const openingUnits = active.reduce(
      (sum, i) => sum + (i.openingStock ?? getEffectiveStock(i)),
      0,
    );
    const lowStockCount = active.filter((i) => {
      const stock = getEffectiveStock(i);
      return stock > 0 && stock <= i.minStock;
    }).length;
    const outOfStockCount = active.filter((i) => getEffectiveStock(i) === 0).length;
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
    return {
      activeItems: active.length,
      totalUnits,
      openingUnits,
      lowStockCount,
      outOfStockCount,
      todayRevenue,
      todayCashRevenue,
      todayTransferRevenue,
      todayQrisRevenue,
      todayTransactionsCount: sales.length,
    };
  }, [items, sales]);

  const activeCatalogItems = useMemo(
    () => items.filter((item) => item.isActive),
    [items],
  );

  const catalogCategories = useMemo(() => {
    const unique = Array.from(
      new Set(activeCatalogItems.map((item) => item.category.trim()).filter(Boolean)),
    );
    return unique.sort((a, b) => a.localeCompare(b, 'id'));
  }, [activeCatalogItems]);

  const filteredCatalogItems = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return activeCatalogItems.filter((item) => {
      if (catalogCategory !== 'all' && item.category !== catalogCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.unit.toLowerCase().includes(q)
      );
    });
  }, [activeCatalogItems, catalogCategory, catalogSearch]);

  const cartLines = useMemo(() => {
    const itemById = new Map(items.map((item) => [item.id, item]));
    return Object.entries(cartQuantities)
      .map(([itemId, qty]) => {
        const item = itemById.get(itemId);
        if (!item || !item.isActive || item.currentStock <= 0 || qty <= 0) return null;
        const clampedQty = Math.min(qty, item.currentStock);
        const unitPrice = item.unitPrice ?? 0;
        return {
          item,
          quantity: clampedQty,
          unitPrice,
          subtotal: unitPrice * clampedQty,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [items, cartQuantities]);

  const cartTotalAmount = useMemo(
    () => cartLines.reduce((sum, line) => sum + line.subtotal, 0),
    [cartLines],
  );
  const cartTotalUnits = useMemo(
    () => cartLines.reduce((sum, line) => sum + line.quantity, 0),
    [cartLines],
  );
  const parsedCashPaid =
    salePaymentMethod === 'cash' && salePaidInput.trim() !== ''
      ? Math.max(0, Math.floor(Number(salePaidInput) || 0))
      : cartTotalAmount;
  const cashShortfall =
    salePaymentMethod === 'cash' && parsedCashPaid < cartTotalAmount
      ? cartTotalAmount - parsedCashPaid
      : 0;
  const cashChangeAmount =
    salePaymentMethod === 'cash' ? Math.max(0, parsedCashPaid - cartTotalAmount) : 0;

  function addItemToCart(item: CanteenItemRecord) {
    if (!item.isActive || item.currentStock <= 0) {
      toast.error(`Stok "${item.name}" sedang kosong.`);
      return;
    }
    setCartQuantities((prev) => {
      const currentQty = prev[item.id] ?? 0;
      if (currentQty >= item.currentStock) {
        toast.warning(`Maksimal sesuai stok tersedia (${item.currentStock} ${item.unit}).`);
        return prev;
      }
      return { ...prev, [item.id]: currentQty + 1 };
    });
  }

  function updateCartItemQty(item: CanteenItemRecord, nextQty: number) {
    if (nextQty <= 0) {
      setCartQuantities((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      return;
    }
    const clamped = Math.min(nextQty, item.currentStock);
    setCartQuantities((prev) => ({ ...prev, [item.id]: clamped }));
  }

  function openAdjustDialog(item: CanteenItemRecord, mode: CanteenMovementType) {
    setAdjustTarget({ item, mode });
    setAdjustQty('1');
    setAdjustReason(mode === 'IN' ? 'Barang Masuk / Restock' : OUT_REASON_PRESETS[0]!);
    setAdjustNotes('');
  }

  function openEditDialog(item: CanteenItemRecord) {
    setEditTarget(item);
    setEditName(item.name);
    setEditCategory(item.category);
    setEditUnit(item.unit);
    setEditUnitPrice(String(item.unitPrice ?? 0));
    setEditMinStock(String(item.minStock));
    setEditNotes(item.notes ?? '');
    setEditIsActive(item.isActive);
    setEditPhotoFile(null);
    setEditPhotoPreview(null);
    setEditRemovePhoto(false);
  }

  function handleSaleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (cartLines.length === 0) {
      toast.error('Pilih minimal 1 produk untuk dijual.');
      return;
    }
    const cleanCustomer = saleCustomerName.trim();
    if (!cleanCustomer) {
      toast.error('Masukkan nama pelanggan terlebih dahulu agar muncul di struk.');
      return;
    }
    if (salePaymentMethod === 'cash' && parsedCashPaid < cartTotalAmount) {
      toast.error(`Uang diterima kurang ${formatIdr(cartTotalAmount - parsedCashPaid)}.`);
      return;
    }

    startTransition(async () => {
      const res = await createCanteenSaleAction({
        customerName: cleanCustomer,
        paymentMethod: salePaymentMethod,
        paidAmount: salePaymentMethod === 'cash' ? parsedCashPaid : cartTotalAmount,
        notes: saleNotes.trim() || undefined,
        ...(activeStockDateParam ? { stockDate: activeStockDateParam } : {}),
        items: cartLines.map((line) => ({
          itemId: line.item.id,
          quantity: line.quantity,
        })),
      });

      if (!res.ok || !res.data) {
        toast.error(res.error ?? 'Gagal mencatat pembayaran kantin.');
        return;
      }

      const { sale, updatedItems } = res.data;
      const updatedMap = new Map(updatedItems.map((u) => [u.id, u]));
      setItemsOverride((prev) => {
        const base = prev?.source === overview ? prev.items : overview.items;
        return {
          source: overview,
          items: base.map((item) => updatedMap.get(item.id) ?? item),
        };
      });
      setSalesOverride((prev) => {
        const base = prev?.source === overview ? prev.sales : (overview.sales ?? []);
        return {
          source: overview,
          sales: [sale, ...base],
        };
      });

      setCartQuantities({});
      setSaleCustomerName('');
      setSalePaidInput('');
      setSaleNotes('');
      setReceiptSaleTarget({
        sale,
        justPaidMessage: res.message ?? `Pembayaran ${sale.receiptCode} berhasil disimpan.`,
      });
      toast.success(res.message ?? 'Pembayaran kantin berhasil dicatat.');
      router.refresh();
    });
  }

  function openEditSaleMethodDialog(sale: CanteenSaleRecord) {
    setEditSaleMethodTarget(sale);
    setEditSaleMethod(sale.paymentMethod);
    setEditSalePaidInput(
      sale.paymentMethod === 'cash' && sale.paidAmount > sale.totalAmount
        ? String(sale.paidAmount)
        : '',
    );
    setEditSaleReason('');
  }

  function handleUpdateSaleMethodSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editSaleMethodTarget) return;
    if (editSaleMethod === editSaleMethodTarget.paymentMethod) {
      toast.error('Pilih metode pembayaran yang berbeda dari metode saat ini.');
      return;
    }

    const total = editSaleMethodTarget.totalAmount;
    const paidAmount =
      editSaleMethod === 'cash' && editSalePaidInput.trim() !== ''
        ? Math.max(0, Math.floor(Number(editSalePaidInput) || 0))
        : undefined;

    if (editSaleMethod === 'cash' && paidAmount !== undefined && paidAmount < total) {
      toast.error(`Uang diterima kurang ${formatIdr(total - paidAmount)}.`);
      return;
    }

    const targetId = editSaleMethodTarget.id;
    startTransition(async () => {
      const res = await updateCanteenSalePaymentMethodAction({
        saleId: targetId,
        paymentMethod: editSaleMethod,
        paidAmount,
        reason: editSaleReason.trim() || undefined,
      });

      if (!res.ok || !res.data) {
        toast.error(res.error ?? 'Gagal mengubah metode pembayaran transaksi.');
        return;
      }

      const updatedSale = res.data.sale;
      setSalesOverride((prev) => {
        const base = prev?.source === overview ? prev.sales : (overview.sales ?? []);
        return {
          source: overview,
          sales: base.map((s) => (s.id === updatedSale.id ? updatedSale : s)),
        };
      });
      setEditSaleMethodTarget(null);
      setEditSalePaidInput('');
      setEditSaleReason('');
      toast.success(res.message ?? 'Metode pembayaran berhasil diperbarui.');
      router.refresh();
    });
  }

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createCanteenItemAction({
        name: newName,
        category: newCategory,
        unit: newUnit,
        unitPrice: Number(newUnitPrice || 0),
        initialStock: Number(newInitialStock || 0),
        minStock: Number(newMinStock || 0),
        notes: newNotes.trim() || undefined,
        ...(activeStockDateParam ? { stockDate: activeStockDateParam } : {}),
      });
      if (!res.ok) {
        toast.error(res.error ?? 'Gagal menambahkan barang baru.');
        return;
      }

      let finalItem = res.data;
      let photoWarning: string | null = null;
      if (finalItem && newPhotoFile) {
        const uploadRes = await uploadProductPhotoRequest(finalItem.id, newPhotoFile);
        if (uploadRes.ok) {
          finalItem = uploadRes.item;
        } else {
          photoWarning = uploadRes.error;
        }
      }

      if (finalItem) {
        const createdItem = finalItem;
        setItemsOverride((prev) => {
          const base = prev?.source === overview ? prev.items : overview.items;
          return { source: overview, items: [createdItem, ...base] };
        });
      }
      if (photoWarning) {
        toast.warning(
          `${res.message ?? 'Barang baru ditambahkan.'} Namun foto gagal diunggah: ${photoWarning}`,
        );
      } else {
        toast.success(res.message ?? 'Barang baru ditambahkan.');
      }
      setCreateOpen(false);
      setNewName('');
      setNewUnitPrice('0');
      setNewInitialStock('0');
      setNewMinStock('5');
      setNewNotes('');
      setNewPhotoFile(null);
      setNewPhotoPreview(null);
      router.refresh();
    });
  }

  function handleAdjustSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    startTransition(async () => {
      const res = await adjustCanteenStockAction({
        itemId: adjustTarget.item.id,
        movementType: adjustTarget.mode,
        quantity: Number(adjustQty || 0),
        reason: adjustReason.trim() || (adjustTarget.mode === 'IN' ? 'Restock' : 'Terjual'),
        notes: adjustNotes.trim() || undefined,
        ...(activeStockDateParam ? { stockDate: activeStockDateParam } : {}),
      });
      if (!res.ok) {
        toast.error(res.error ?? 'Gagal memperbarui stok barang.');
        return;
      }
      if (res.data) {
        setItemsOverride((prev) => {
          const base = prev?.source === overview ? prev.items : overview.items;
          return {
            source: overview,
            items: base.map((item) => (item.id === res.data!.id ? res.data! : item)),
          };
        });
      }
      toast.success(res.message ?? 'Stok barang diperbarui.');
      setAdjustTarget(null);
      router.refresh();
    });
  }

  function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    const currentTarget = editTarget;
    startTransition(async () => {
      const res = await updateCanteenItemAction({
        itemId: currentTarget.id,
        name: editName,
        category: editCategory,
        unit: editUnit,
        unitPrice: Number(editUnitPrice || 0),
        minStock: Number(editMinStock || 0),
        notes: editNotes.trim() || undefined,
        isActive: editIsActive,
      });
      if (!res.ok) {
        toast.error(res.error ?? 'Gagal memperbarui info barang.');
        return;
      }

      let finalItem = res.data;
      let photoError: string | null = null;

      if (finalItem && editPhotoFile) {
        const uploadRes = await uploadProductPhotoRequest(finalItem.id, editPhotoFile);
        if (uploadRes.ok) {
          finalItem = uploadRes.item;
        } else {
          photoError = uploadRes.error;
        }
      } else if (finalItem && editRemovePhoto && currentTarget.hasPhoto) {
        const deleteRes = await deleteProductPhotoRequest(finalItem.id);
        if (deleteRes.ok) {
          finalItem = deleteRes.item;
        } else {
          photoError = deleteRes.error;
        }
      }

      if (finalItem) {
        const updatedItem = finalItem;
        setItemsOverride((prev) => {
          const base = prev?.source === overview ? prev.items : overview.items;
          return {
            source: overview,
            items: base.map((item) => (item.id === updatedItem.id ? updatedItem : item)),
          };
        });
      }
      if (photoError) {
        toast.warning(`Informasi barang disimpan, namun foto gagal diperbarui: ${photoError}`);
      } else {
        toast.success(res.message ?? 'Informasi barang diperbarui.');
      }
      setEditTarget(null);
      setEditPhotoFile(null);
      setEditPhotoPreview(null);
      setEditRemovePhoto(false);
      router.refresh();
    });
  }

  const [resetItemTarget, setResetItemTarget] = useState<CanteenItemRecord | null>(null);
  const [resetItemNotes, setResetItemNotes] = useState('');
  const [resetAllOpen, setResetAllOpen] = useState(false);
  const [resetAllNotes, setResetAllNotes] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CanteenItemRecord | null>(null);

  function handleResetItemSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!resetItemTarget) return;
    const targetItem = resetItemTarget;

    startTransition(async () => {
      const res = await resetCanteenItemStockAction({
        itemId: targetItem.id,
        notes: resetItemNotes.trim() || undefined,
        ...(activeStockDateParam ? { stockDate: activeStockDateParam } : {}),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.data) {
        const updatedItem = res.data.item;
        setItemsOverride({
          source: overview,
          items: items.map((item) => (item.id === updatedItem.id ? updatedItem : item)),
        });
      }
      toast.success(res.message ?? 'Stok barang berhasil direset ke 0.');
      setResetItemTarget(null);
      setResetItemNotes('');
      router.refresh();
    });
  }

  function handleResetAllSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    startTransition(async () => {
      const res = await resetAllCanteenStockAction({
        notes: resetAllNotes.trim() || undefined,
        ...(activeStockDateParam ? { stockDate: activeStockDateParam } : {}),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.data) {
        const updatedMap = new Map(res.data.items.map((item) => [item.id, item]));
        setItemsOverride({
          source: overview,
          items: items.map(
            (item) =>
              updatedMap.get(item.id) ??
              (item.currentStock > 0 ? { ...item, currentStock: 0 } : item),
          ),
        });
      }
      toast.success(res.message ?? 'Semua stok barang kantin berhasil direset ke 0.');
      setResetAllOpen(false);
      setResetAllNotes('');
      router.refresh();
    });
  }

  function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const targetItem = deleteTarget;

    startTransition(async () => {
      const res = await deleteCanteenItemAction({ itemId: targetItem.id });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.data) {
        const deletedId = res.data.id;
        setItemsOverride({
          source: overview,
          items: items.filter((item) => item.id !== deletedId),
        });
      }
      toast.success(res.message ?? 'Barang kantin berhasil dihapus.');
      setDeleteTarget(null);
      router.refresh();
    });
  }

  const statCards = [
    {
      label: 'Jenis Barang Aktif',
      value: `${computedSummary.activeItems}`,
      sub: `${items.length} total item terdaftar`,
      icon: Store,
      tone: 'border-blue-100 bg-white text-slate-900',
      iconTone: 'bg-blue-50 text-blue-600',
    },
    {
      label: isMultiDayPeriod
        ? 'Stok Akhir Periode'
        : hasExplicitDateContext
          ? 'Stok Akhir Hari Ini'
          : 'Total Unit Tersedia',
      value: `${computedSummary.totalUnits}`,
      sub:
        overview.summary.openingUnits !== undefined
          ? isMultiDayPeriod
            ? `Stok awal ${computedSummary.openingUnits} unit · periode ${effectivePeriod.fromDate} s/d ${effectivePeriod.toDate}`
            : `Stok awal ${computedSummary.openingUnits} unit · sisa ${formattedSelectedDate}`
          : 'Akumulasi stok fisik kantin',
      icon: Package,
      tone: 'border-emerald-100 bg-white text-slate-900',
      iconTone: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Menipis / Habis',
      value: `${computedSummary.lowStockCount + computedSummary.outOfStockCount}`,
      sub: `${computedSummary.outOfStockCount} habis · ${computedSummary.lowStockCount} menipis`,
      icon: AlertTriangle,
      tone:
        computedSummary.lowStockCount + computedSummary.outOfStockCount > 0
          ? 'border-amber-200 bg-amber-50/50 text-amber-950'
          : 'border-slate-200 bg-white text-slate-900',
      iconTone:
        computedSummary.lowStockCount + computedSummary.outOfStockCount > 0
          ? 'bg-amber-100 text-amber-700'
          : 'bg-slate-100 text-slate-600',
    },
    {
      label: isMultiDayPeriod
        ? 'Omzet Periode Dipilih'
        : isHistoricalDate
          ? 'Omzet Tanggal Dipilih'
          : 'Omzet Penjualan Hari Ini',
      value: formatIdr(computedSummary.todayRevenue),
      sub: `Tunai ${formatIdr(computedSummary.todayCashRevenue)} · Transfer ${formatIdr(computedSummary.todayTransferRevenue)} · QRIS ${formatIdr(computedSummary.todayQrisRevenue)}`,
      icon: Sparkles,
      tone: 'border-emerald-200 bg-emerald-50/40 text-slate-900',
      iconTone: 'bg-emerald-100 text-emerald-700',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Filter Periode & Ekspor Laporan Kantin (PDF, Excel, CSV) */}
      <InventoryDateBar
        basePath="/admin/kantin"
        selectedDate={selectedDate}
        todayDate={todayDate}
        period={effectivePeriod}
        title="Laporan & Pengelolaan Stok Kantin"
        description="Pilih periode harian, bulanan (1 bulan), atau rentang tanggal untuk melihat stok, transaksi, dan ekspor PDF, Excel, atau CSV."
        rightActions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={pdfExportHref}
              className={buttonVariants({
                variant: 'default',
                size: 'sm',
                className: 'h-9 bg-rose-600 font-bold text-white hover:bg-rose-700',
              })}
            >
              <FileDown className="mr-1.5 h-4 w-4" />
              Export PDF
            </a>
            <a
              href={xlsxExportHref}
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className:
                  'h-9 border-emerald-200 bg-emerald-50/70 font-semibold text-emerald-800 hover:bg-emerald-100',
              })}
            >
              <FileSpreadsheet className="mr-1.5 h-4 w-4 text-emerald-700" />
              Export Excel
            </a>
            <a
              href={csvExportHref}
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className: 'h-9 border-slate-300 font-semibold text-slate-700 hover:bg-slate-50',
              })}
            >
              <Download className="mr-1.5 h-4 w-4 text-slate-600" />
              Export CSV
            </a>
          </div>
        }
      />

      {isFutureDate ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 sm:text-sm">
          Anda sedang melihat tanggal yang akan datang ({formattedSelectedDate}). Pencatatan masuk/keluar
          hanya tersedia untuk hari ini atau tanggal sebelumnya.
        </div>
      ) : null}

      {/* Info Kasir & Pembayaran Kantin */}
      <div className="flex flex-col gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <ShoppingCart className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
          <div className="text-xs leading-relaxed text-slate-700 sm:text-sm">
            <p className="font-bold text-slate-900">
              Kasir Penjualan &amp; Pengelolaan Stok Kantin
            </p>
            <p>
              Atur harga per produk, pilih barang yang dibeli pelanggan agar otomatis terjumlahkan,
              isi nama pelanggan, lalu selesaikan pembayaran dan cetak struk thermal.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={computedSummary.totalUnits <= 0 || isFutureDate}
            onClick={() => {
              setResetAllNotes('');
              setResetAllOpen(true);
            }}
            className="border-amber-300 bg-white font-semibold text-amber-800 hover:bg-amber-50"
          >
            <RotateCcw className="mr-1.5 h-4 w-4" />
            Reset Semua ke 0
          </Button>
          <Button
            type="button"
            disabled={isFutureDate}
            onClick={() => setCreateOpen(true)}
            className="bg-blue-600 font-bold text-white hover:bg-blue-700"
          >
            <Plus className="mr-1.5 h-4 w-4" />
            Input Barang Baru
          </Button>
        </div>
      </div>

      {/* KPI Ringkasan */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className={cn('rounded-2xl border p-4 shadow-xs', card.tone)}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {card.label}
                </p>
                <span className={cn('rounded-lg p-1.5', card.iconTone)}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 font-display text-2xl font-black tracking-tight">{card.value}</p>
              <p className="mt-0.5 text-xs text-slate-500">{card.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Navigasi 5 Tab Pengelolaan Kantin */}
      <Tabs defaultValue="pos" className="space-y-5">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100/90 p-1.5 sm:flex sm:flex-wrap">
          <TabsTrigger
            value="pos"
            className="min-h-10 rounded-xl px-3 py-2 text-xs font-bold sm:flex-1 sm:text-sm"
          >
            <ShoppingCart className="h-4 w-4 text-blue-600" />
            <span>Penjualan Barang</span>
          </TabsTrigger>
          <TabsTrigger
            value="items"
            className="min-h-10 rounded-xl px-3 py-2 text-xs font-bold sm:flex-1 sm:text-sm"
          >
            <Package className="h-4 w-4 text-slate-700" />
            <span>Daftar Barang &amp; Stok ({computedSummary.activeItems})</span>
          </TabsTrigger>
          <TabsTrigger
            value="transactions"
            className="min-h-10 rounded-xl px-3 py-2 text-xs font-bold sm:flex-1 sm:text-sm"
          >
            <Receipt className="h-4 w-4 text-emerald-600" />
            <span>Riwayat Transaksi &amp; Struk ({sales.length})</span>
          </TabsTrigger>
          <TabsTrigger
            value="recap"
            className="min-h-10 rounded-xl px-3 py-2 text-xs font-bold sm:flex-1 sm:text-sm"
          >
            <CalendarDays className="h-4 w-4 text-indigo-600" />
            <span>Rekap Stok ({overview.dailyRecap?.length ?? 0})</span>
          </TabsTrigger>
          <TabsTrigger
            value="movements"
            className="col-span-2 min-h-10 rounded-xl px-3 py-2 text-xs font-bold sm:col-span-1 sm:flex-1 sm:text-sm"
          >
            <History className="h-4 w-4 text-amber-600" />
            <span>Riwayat Mutasi ({overview.movements.length})</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: Penjualan Barang (Card Keranjang & Data Pelanggan & Pembayaran) */}
        <TabsContent value="pos" className="space-y-6">
          {/* Bagian 1 & 2: Kasir Penjualan (Card Persegi Produk -> Data Pelanggan & Pembayaran) */}
          <div
            data-testid="canteen-pos-section"
            className="overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 bg-gradient-to-r from-blue-50/90 via-white to-emerald-50/60 px-4 py-3.5 sm:px-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                  <Banknote className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Kasir Penjualan &amp; Pembayaran Kantin
                  </h2>
                  <p className="text-xs text-slate-600">
                    Pilih produk dari kartu di bawah, lanjutkan isi data pelanggan &amp; pembayaran,
                    lalu cetak struk thermal.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {cartLines.length > 0 ? (
                  <>
                    <Badge className="bg-blue-600 px-2.5 py-1 text-xs font-bold text-white">
                      {cartTotalUnits} item &middot; {formatIdr(cartTotalAmount)}
                    </Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setCartQuantities({})}
                      className="h-8 border-rose-200 bg-white text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="mr-1 h-3.5 w-3.5" />
                      Kosongkan
                    </Button>
                  </>
                ) : (
                  <Badge
                    variant="outline"
                    className="border-slate-200 bg-white text-xs text-slate-500"
                  >
                    Keranjang Kosong
                  </Badge>
                )}
              </div>
            </div>

            <form onSubmit={handleSaleSubmit} className="space-y-6 p-4 sm:p-5">
              {/* Urutan 1: Tampilan Keranjang Card Persegi + Daftar Keranjang */}
              <div className="space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-black text-white">
                      1
                    </span>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Pilih Produk &amp; Keranjang Belanja
                    </h3>
                  </div>

                  {activeCatalogItems.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative w-full sm:w-56">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <Input
                          value={catalogSearch}
                          onChange={(e) => setCatalogSearch(e.target.value)}
                          placeholder="Cari produk dijual..."
                          aria-label="Cari produk dijual"
                          className="h-8 bg-slate-50 pl-8 text-xs"
                        />
                      </div>
                      {catalogCategories.length > 1 ? (
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => setCatalogCategory('all')}
                            className={cn(
                              'rounded-lg border px-2.5 py-1 text-[11px] font-bold transition',
                              catalogCategory === 'all'
                                ? 'border-blue-600 bg-blue-600 text-white'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300',
                            )}
                          >
                            Semua
                          </button>
                          {catalogCategories.map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setCatalogCategory(cat)}
                              className={cn(
                                'rounded-lg border px-2.5 py-1 text-[11px] font-bold transition',
                                catalogCategory === cat
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300',
                              )}
                            >
                              {cat}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Grid Card Persegi Produk */}
                {filteredCatalogItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center text-xs text-slate-500">
                    {activeCatalogItems.length === 0
                      ? 'Belum ada produk aktif untuk dijual. Klik "Input Barang Baru" untuk menambahkan produk kantin.'
                      : 'Tidak ada produk yang cocok dengan pencarian atau kategori yang dipilih.'}
                  </div>
                ) : (
                  <div
                    data-testid="canteen-product-card-grid"
                    className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5"
                  >
                    {filteredCatalogItems.map((item) => {
                      const inCartQty = cartQuantities[item.id] ?? 0;
                      const isOutOfStock = item.currentStock <= 0;
                      const maxed = inCartQty >= item.currentStock;
                      const disabledAdd = isFutureDate || isOutOfStock || maxed;
                      return (
                        <div
                          key={item.id}
                          data-testid={`canteen-product-card-${item.id}`}
                          className={cn(
                            'group flex flex-col overflow-hidden rounded-2xl border bg-white shadow-2xs transition-all',
                            inCartQty > 0
                              ? 'border-blue-500 ring-2 ring-blue-100'
                              : isOutOfStock
                                ? 'border-slate-200 opacity-70'
                                : 'border-slate-200 hover:border-blue-300 hover:shadow-sm',
                          )}
                        >
                          {/* Area Gambar Persegi (1:1) */}
                          <div className="relative aspect-square w-full overflow-hidden bg-gradient-to-br from-slate-100 via-slate-50 to-blue-50/60">
                            {item.photoUrl ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={item.photoUrl}
                                alt={`Produk ${item.name}`}
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-slate-400">
                                <Package className="h-10 w-10 text-slate-300" aria-hidden="true" />
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  {item.category}
                                </span>
                              </div>
                            )}

                            <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-slate-700 shadow-2xs backdrop-blur-xs">
                              {item.category}
                            </span>

                            <span
                              className={cn(
                                'absolute right-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold shadow-2xs',
                                isOutOfStock
                                  ? 'bg-rose-600 text-white'
                                  : item.currentStock <= item.minStock
                                    ? 'bg-amber-500 text-white'
                                    : 'bg-slate-900/80 text-white',
                              )}
                            >
                              {isOutOfStock ? 'Habis' : `Stok ${item.currentStock}`}
                            </span>

                            {inCartQty > 0 ? (
                              <span className="absolute bottom-2 right-2 rounded-full bg-blue-600 px-2.5 py-0.5 text-xs font-black text-white shadow-sm">
                                {inCartQty}x di keranjang
                              </span>
                            ) : null}
                          </div>

                          {/* Info Produk & Tombol Keranjang */}
                          <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                            <div className="space-y-1">
                              <p className="line-clamp-2 text-xs font-extrabold leading-snug text-slate-900 sm:text-sm">
                                {item.name}
                              </p>
                              <p className="font-mono text-sm font-black text-blue-700">
                                {formatIdr(item.unitPrice ?? 0)}
                                <span className="ml-1 font-sans text-[11px] font-medium text-slate-400">
                                  /{item.unit}
                                </span>
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5">
                              {inCartQty > 0 ? (
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="outline"
                                  disabled={isFutureDate}
                                  aria-label={`Kurangi ${item.name} dari kartu`}
                                  onClick={() => updateCartItemQty(item, inCartQty - 1)}
                                  className="h-9 w-9 shrink-0 rounded-xl border-blue-200 text-blue-700 hover:bg-blue-50"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </Button>
                              ) : null}
                              <Button
                                type="button"
                                size="sm"
                                disabled={disabledAdd}
                                aria-label={`Jual ${item.name}`}
                                onClick={() => addItemToCart(item)}
                                className={cn(
                                  'h-9 flex-1 rounded-xl text-xs font-bold shadow-2xs',
                                  isOutOfStock
                                    ? 'bg-slate-200 text-slate-500 hover:bg-slate-200'
                                    : 'bg-blue-600 text-white hover:bg-blue-700',
                                )}
                              >
                                <ShoppingCart className="mr-1.5 h-3.5 w-3.5" />
                                {isOutOfStock
                                  ? 'Stok Habis'
                                  : inCartQty > 0
                                    ? `+ Keranjang (${inCartQty})`
                                    : '+ Keranjang'}
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Ringkasan Isi Keranjang Belanja */}
                {cartLines.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-4 text-center text-xs text-slate-500">
                    Belum ada produk di keranjang. Klik tombol <strong>+ Keranjang</strong> pada
                    kartu produk di atas untuk mulai mencatat penjualan.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-blue-200 bg-white shadow-2xs">
                    {cartLines.map(({ item, quantity, unitPrice, subtotal }) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 sm:flex-nowrap"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-slate-900">{item.name}</p>
                          <p className="text-xs text-slate-500">
                            {formatIdr(unitPrice)} / {item.unit} &middot; Sisa stok{' '}
                            {item.currentStock - quantity}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            aria-label={`Kurangi ${item.name}`}
                            onClick={() => updateCartItemQty(item, quantity - 1)}
                            className="h-7 w-7 rounded-lg"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </Button>
                          <Input
                            type="number"
                            min={1}
                            max={item.currentStock}
                            aria-label={`Jumlah beli ${item.name}`}
                            value={quantity}
                            onChange={(e) => updateCartItemQty(item, Number(e.target.value) || 0)}
                            className="h-7 w-14 text-center font-mono text-xs font-bold"
                          />
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            aria-label={`Tambah ${item.name}`}
                            disabled={quantity >= item.currentStock}
                            onClick={() => updateCartItemQty(item, quantity + 1)}
                            className="h-7 w-7 rounded-lg"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <div className="flex items-center gap-2 pl-1">
                          <span className="min-w-[84px] text-right font-mono text-sm font-black text-slate-900">
                            {formatIdr(subtotal)}
                          </span>
                          <button
                            type="button"
                            aria-label={`Hapus ${item.name} dari keranjang`}
                            onClick={() => updateCartItemQty(item, 0)}
                            className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                    <div className="flex items-center justify-between bg-blue-50/80 px-3.5 py-2.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        Total Belanja ({cartTotalUnits} item)
                      </span>
                      <span
                        data-testid="canteen-pos-total"
                        className="font-display text-lg font-black text-blue-700"
                      >
                        {formatIdr(cartTotalAmount)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Urutan 2: Data Pelanggan & Pembayaran (Di bawah Keranjang Card) */}
              <div
                data-testid="canteen-payment-section"
                className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-black text-white">
                    2
                  </span>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Data Pelanggan &amp; Pembayaran
                  </h3>
                </div>

                <div className="grid gap-4 lg:grid-cols-12">
                  {/* Kiri: Ringkasan Tagihan + Nama Pelanggan + Catatan */}
                  <div className="space-y-3.5 lg:col-span-6">
                    <div className="rounded-xl bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 p-3.5 text-white shadow-sm">
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-blue-200">
                        <span>Total Tagihan Kantin</span>
                        <span>{cartTotalUnits} item dipilih</span>
                      </div>
                      <p className="mt-1 font-display text-2xl font-black tracking-tight text-white">
                        {formatIdr(cartTotalAmount)}
                      </p>
                    </div>

                    <Field>
                      <FieldLabel htmlFor="canteen-sale-customer">
                        Nama Pelanggan (tampil di struk) *
                      </FieldLabel>
                      <div className="relative">
                        <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <Input
                          id="canteen-sale-customer"
                          value={saleCustomerName}
                          onChange={(e) => setSaleCustomerName(e.target.value)}
                          placeholder="Contoh: Tim Garuda / Budi"
                          disabled={isFutureDate}
                          className="bg-white pl-9"
                        />
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {['Pelanggan Umum', 'Pemain Arena'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            disabled={isFutureDate}
                            onClick={() => setSaleCustomerName(preset)}
                            className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="canteen-sale-notes">Catatan Struk (Opsional)</FieldLabel>
                      <Input
                        id="canteen-sale-notes"
                        value={saleNotes}
                        onChange={(e) => setSaleNotes(e.target.value)}
                        placeholder="Contoh: Es batu tambahan"
                        disabled={isFutureDate}
                        className="bg-white"
                      />
                    </Field>
                  </div>

                  {/* Kanan: Metode Pembayaran + Uang Diterima + Tombol Bayar */}
                  <div className="flex flex-col justify-between gap-3.5 lg:col-span-6">
                    <div className="space-y-3.5">
                      <Field>
                        <FieldLabel>Metode Pembayaran</FieldLabel>
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'cash', label: 'Tunai', Icon: Wallet },
                              { id: 'transfer', label: 'Transfer', Icon: CreditCard },
                              { id: 'qris', label: 'QRIS', Icon: QrCode },
                            ] as const
                          ).map(({ id, label, Icon }) => (
                            <button
                              key={id}
                              type="button"
                              disabled={isFutureDate}
                              onClick={() => setSalePaymentMethod(id)}
                              className={cn(
                                'flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-bold transition-all',
                                salePaymentMethod === id
                                  ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/40',
                              )}
                            >
                              <Icon className="h-4 w-4" />
                              <span>{label}</span>
                            </button>
                          ))}
                        </div>
                      </Field>

                      {salePaymentMethod === 'cash' ? (
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                          <Field>
                            <FieldLabel htmlFor="canteen-sale-paid">
                              Uang Diterima (Rp) — kosongkan jika uang pas
                            </FieldLabel>
                            <Input
                              id="canteen-sale-paid"
                              type="number"
                              min={0}
                              step={500}
                              disabled={isFutureDate}
                              value={salePaidInput}
                              onChange={(e) => setSalePaidInput(e.target.value)}
                              placeholder={
                                cartTotalAmount > 0
                                  ? `Uang Pas: ${cartTotalAmount}`
                                  : 'Nominal bayar'
                              }
                              className="bg-slate-50 font-mono text-sm font-bold"
                            />
                          </Field>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={cartTotalAmount <= 0 || isFutureDate}
                              onClick={() => setSalePaidInput('')}
                              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100 disabled:opacity-50"
                            >
                              Uang Pas
                            </button>
                            {[10_000, 20_000, 50_000, 100_000].map((nom) => (
                              <button
                                key={nom}
                                type="button"
                                disabled={cartTotalAmount <= 0 || isFutureDate}
                                onClick={() => setSalePaidInput(String(nom))}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-blue-300 hover:bg-slate-50 disabled:opacity-50"
                              >
                                {formatIdr(nom)}
                              </button>
                            ))}
                          </div>
                          {cartLines.length > 0 ? (
                            <div
                              className={cn(
                                'flex items-center justify-between rounded-lg border px-3 py-2 text-xs',
                                cashShortfall > 0
                                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-900',
                              )}
                            >
                              <span className="font-bold">
                                {cashShortfall > 0 ? 'Kurang Bayar' : 'Kembalian'}
                              </span>
                              <span className="font-mono text-sm font-black">
                                {cashShortfall > 0
                                  ? formatIdr(cashShortfall)
                                  : formatIdr(cashChangeAmount)}
                              </span>
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-3 text-xs text-blue-900">
                          Pembayaran via{' '}
                          <strong>
                            {salePaymentMethod === 'qris' ? 'QRIS Fisik Kantin' : 'Transfer Bank'}
                          </strong>{' '}
                          dicatat lunas sebesar <strong>{formatIdr(cartTotalAmount)}</strong> dan
                          langsung dipisahkan pada laporan metode bayar.
                        </div>
                      )}
                    </div>

                    <Button
                      type="submit"
                      disabled={
                        isPending ||
                        isFutureDate ||
                        cartLines.length === 0 ||
                        !saleCustomerName.trim() ||
                        cashShortfall > 0
                      }
                      className="h-11 w-full bg-emerald-600 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
                    >
                      <Printer className="mr-2 h-4 w-4" />
                      {isPending
                        ? 'Memproses...'
                        : `Bayar & Cetak Struk (${formatIdr(cartTotalAmount)})`}
                    </Button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        </TabsContent>

        {/* TAB 2: Daftar Barang & Kelola Stok */}
        <TabsContent value="items">
          <div
            data-testid="canteen-stock-table-section"
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <Package className="h-5 w-5 text-slate-700" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Daftar Barang &amp; Kelola Stok
                  </h2>
                  <p className="text-xs text-slate-500">
                    Khusus pengelolaan stok (Masuk, Keluar, Edit, Reset 0, dan Hapus) terpisah dari
                    kasir penjualan agar tidak salah klik.
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="border-slate-200 bg-slate-50 text-slate-700">
                {computedSummary.activeItems} aktif &middot; {items.length} total
              </Badge>
            </div>

            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama barang, kategori, atau satuan..."
                  className="pl-9"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: `Barang Aktif (${computedSummary.activeItems})` },
                    {
                      id: 'low',
                      label: `Stok Menipis/Habis (${computedSummary.lowStockCount + computedSummary.outOfStockCount})`,
                    },
                    {
                      id: 'inactive',
                      label: `Nonaktif (${items.length - computedSummary.activeItems})`,
                    },
                  ] as const
                ).map((tab) => (
                  <Button
                    key={tab.id}
                    type="button"
                    size="sm"
                    variant={filter === tab.id ? 'default' : 'outline'}
                    onClick={() => setFilter(tab.id)}
                    className={filter === tab.id ? 'bg-blue-600 text-white hover:bg-blue-700' : ''}
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>
            </div>

            {/* Daftar Barang Kantin */}
            <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/80">
                    <TableHead>Barang</TableHead>
                    <TableHead>Harga</TableHead>
                    <TableHead>Kategori</TableHead>
                    <TableHead>
                      {isHistoricalDate ? `Stok (${formattedSelectedDate})` : 'Stok Hari Ini'}
                    </TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Kelola Stok</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-10 text-center text-sm text-slate-500">
                        {items.length === 0
                          ? 'Belum ada barang kantin. Klik "Input Barang Baru" untuk mulai mencatat stok.'
                          : 'Tidak ada barang yang sesuai dengan pencarian atau filter ini.'}
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredItems.map((item) => {
                      const statusMeta = getStockBadgeMeta(item);
                      return (
                        <TableRow key={item.id}>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              {item.photoUrl ? (
                                <button
                                  type="button"
                                  aria-label={`Lihat foto ${item.name}`}
                                  onClick={() => setPhotoPreviewTarget(item)}
                                  className="group relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 transition hover:border-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={item.photoUrl}
                                    alt={`Foto ${item.name}`}
                                    className="h-full w-full object-cover transition-transform group-hover:scale-105"
                                  />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  aria-label={`Unggah foto ${item.name}`}
                                  title="Klik untuk menambahkan foto produk"
                                  onClick={() => openEditDialog(item)}
                                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-400 transition hover:border-blue-400 hover:bg-blue-50/60 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                >
                                  <Camera className="h-4 w-4" aria-hidden="true" />
                                </button>
                              )}
                              <div className="min-w-0">
                                <p className="font-bold text-slate-900">{item.name}</p>
                                {item.notes ? (
                                  <p className="text-xs text-slate-500">{item.notes}</p>
                                ) : (
                                  <p className="text-xs text-slate-400">
                                    Batas minimum: {item.minStock} {item.unit}
                                  </p>
                                )}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <span className="font-mono text-sm font-extrabold text-slate-900">
                              {formatIdr(item.unitPrice ?? 0)}
                            </span>
                            <span className="ml-1 text-[11px] text-slate-400">/{item.unit}</span>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="border-slate-200 bg-slate-50">
                              {item.category}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div>
                              <span className="font-display text-lg font-black text-slate-900">
                                {getEffectiveStock(item)}
                              </span>{' '}
                              <span className="text-xs font-medium text-slate-500">
                                {item.unit}
                              </span>
                            </div>
                            {item.openingStock !== undefined ? (
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                Awal {item.openingStock} ·{' '}
                                <span className="font-semibold text-emerald-700">
                                  +{item.dayIn ?? 0}
                                </span>{' '}
                                /{' '}
                                <span className="font-semibold text-rose-700">
                                  -{item.dayOut ?? 0}
                                </span>
                              </p>
                            ) : null}
                            {isHistoricalDate && item.closingStock !== item.currentStock ? (
                              <p className="text-[10px] font-medium text-slate-400">
                                Fisik hari ini: {item.currentStock} {item.unit}
                              </p>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <span
                              className={cn(
                                'inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold',
                                statusMeta.className,
                              )}
                            >
                              {statusMeta.label}
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isFutureDate}
                                className="border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                onClick={() => openAdjustDialog(item, 'IN')}
                              >
                                <ArrowUpCircle className="mr-1 h-3.5 w-3.5" />
                                Masuk
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={item.currentStock <= 0 || isFutureDate}
                                className="border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                onClick={() => openAdjustDialog(item, 'OUT')}
                              >
                                <ArrowDownCircle className="mr-1 h-3.5 w-3.5" />
                                Keluar
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={item.currentStock <= 0 || isFutureDate}
                                aria-label={`Reset stok ${item.name} ke 0`}
                                className="border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                onClick={() => {
                                  setResetItemNotes('');
                                  setResetItemTarget(item);
                                }}
                              >
                                <RotateCcw className="mr-1 h-3.5 w-3.5" />
                                Reset 0
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                aria-label={`Hapus ${item.name}`}
                                className="border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
                                onClick={() => setDeleteTarget(item)}
                              >
                                <Trash2 className="mr-1 h-3.5 w-3.5" />
                                Hapus
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={`Ubah info ${item.name}`}
                                onClick={() => openEditDialog(item)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </TabsContent>

        {/* TAB 3: Riwayat Transaksi & Struk Kantin */}
        <TabsContent value="transactions">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Printer className="h-4 w-4 text-blue-600" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Riwayat Transaksi &amp; Struk Kantin ({formattedSelectedDate})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Daftar pembayaran pelanggan di kasir kantin. Klik Cetak Struk untuk mencetak
                    ulang struk thermal.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  variant="outline"
                  className="border-emerald-200 bg-emerald-50 text-emerald-800"
                >
                  {sales.length} struk &middot; {formatIdr(computedSummary.todayRevenue)}
                </Badge>
                <Badge variant="outline" className="border-slate-200 bg-slate-50 text-slate-700">
                  Tunai: {formatIdr(computedSummary.todayCashRevenue)}
                </Badge>
                <Badge variant="outline" className="border-blue-200 bg-blue-50 text-blue-700">
                  Transfer: {formatIdr(computedSummary.todayTransferRevenue)}
                </Badge>
                <Badge variant="outline" className="border-indigo-200 bg-indigo-50 text-indigo-700">
                  QRIS: {formatIdr(computedSummary.todayQrisRevenue)}
                </Badge>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/80">
                    <TableHead>Kode &amp; Waktu</TableHead>
                    <TableHead>Pelanggan</TableHead>
                    <TableHead>Produk Dibeli</TableHead>
                    <TableHead>Pembayaran</TableHead>
                    <TableHead className="text-right">Aksi &amp; Struk</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sales.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="py-8 text-center text-sm text-slate-500">
                        Belum ada transaksi pembayaran kantin pada tanggal {formattedSelectedDate}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    sales.map((sale) => (
                      <TableRow key={sale.id}>
                        <TableCell className="whitespace-nowrap">
                          <p className="font-mono text-xs font-extrabold text-blue-700">
                            {sale.receiptCode}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatJakartaDateTime(sale.createdAt)}
                          </p>
                        </TableCell>
                        <TableCell>
                          <p className="font-bold text-slate-900">{sale.customerName}</p>
                          <p className="text-[11px] text-slate-500">
                            Kasir: {sale.cashierName || 'Admin'}
                          </p>
                        </TableCell>
                        <TableCell className="text-xs text-slate-700">
                          <div className="space-y-0.5">
                            {sale.items.map((line) => (
                              <div key={line.id}>
                                <span className="font-semibold">{line.itemName}</span>{' '}
                                <span className="text-slate-500">
                                  ({line.quantity} {line.itemUnit} &times;{' '}
                                  {formatIdr(line.unitPrice)})
                                </span>
                              </div>
                            ))}
                          </div>
                          {sale.notes ? (
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              Catatan: {sale.notes}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <p className="font-mono text-sm font-black text-emerald-700">
                            {formatIdr(sale.totalAmount)}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold',
                                sale.paymentMethod === 'cash'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : sale.paymentMethod === 'qris'
                                    ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                                    : 'border-blue-200 bg-blue-50 text-blue-800',
                              )}
                            >
                              {sale.paymentMethod === 'cash'
                                ? 'Tunai'
                                : sale.paymentMethod === 'qris'
                                  ? 'QRIS Kasir'
                                  : 'Transfer Bank'}
                            </span>
                            {sale.paymentMethod === 'cash' && sale.paidAmount > sale.totalAmount ? (
                              <span className="text-[11px] text-slate-500">
                                Bayar {formatIdr(sale.paidAmount)} · Kembali{' '}
                                {formatIdr(sale.changeAmount)}
                              </span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              aria-label={`Ubah metode bayar ${sale.receiptCode}`}
                              onClick={() => openEditSaleMethodDialog(sale)}
                              className="border-indigo-300 bg-indigo-50 font-bold text-indigo-800 hover:bg-indigo-100"
                            >
                              <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" />
                              Ubah Metode
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              aria-label={`Cetak struk ${sale.receiptCode}`}
                              onClick={() => setReceiptSaleTarget({ sale })}
                              className="border-blue-300 bg-blue-50 font-bold text-blue-700 hover:bg-blue-100"
                            >
                              <Printer className="mr-1.5 h-3.5 w-3.5" />
                              Cetak Struk
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </TabsContent>

        {/* TAB 4: Rekap Stok & Penjualan 7 Hari Terakhir */}
        <TabsContent value="recap">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-blue-600" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Rekap Stok &amp; Penjualan Kantin Per Hari (7 Hari Terakhir)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Klik tanggal untuk melihat detail stok awal, barang masuk, penjualan, dan stok
                    akhir di hari tersebut.
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="border-slate-200 bg-slate-50">
                s.d. {formattedSelectedDate}
              </Badge>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/80">
                    <TableHead>Tanggal</TableHead>
                    <TableHead>Stok Awal</TableHead>
                    <TableHead>Barang Masuk</TableHead>
                    <TableHead>Terjual / Keluar</TableHead>
                    <TableHead>Stok Akhir</TableHead>
                    <TableHead className="text-right">Lihat Hari</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(overview.dailyRecap?.length ?? 0) === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-8 text-center text-sm text-slate-500">
                        Belum ada data rekap stok harian untuk periode ini.
                      </TableCell>
                    </TableRow>
                  ) : (
                    overview.dailyRecap!.map((row) => {
                      const isActiveRow = row.date === selectedDate;
                      return (
                        <TableRow
                          key={row.date}
                          className={isActiveRow ? 'bg-blue-50/70' : undefined}
                        >
                          <TableCell className="font-semibold text-slate-900">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{formatJakartaDate(`${row.date}T12:00:00+07:00`)}</span>
                              {row.date === todayDate ? (
                                <Badge className="bg-emerald-600 text-[10px] text-white">
                                  Hari Ini
                                </Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-xs font-semibold text-slate-700">
                            {row.openingUnits} unit
                          </TableCell>
                          <TableCell className="font-mono text-xs font-bold text-emerald-700">
                            {row.inUnits > 0 ? `+${row.inUnits} unit` : '0 unit'}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-bold text-rose-700">
                            {row.outUnits > 0 ? `-${row.outUnits} unit` : '0 unit'}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-extrabold text-slate-900">
                            {row.closingUnits} unit
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant={isActiveRow ? 'default' : 'outline'}
                              onClick={() =>
                                router.push(`/admin/kantin?date=${encodeURIComponent(row.date)}`)
                              }
                              className={isActiveRow ? 'bg-blue-600 text-white' : ''}
                            >
                              {isActiveRow ? 'Sedang Dibuka' : 'Lihat'}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </TabsContent>

        {/* TAB 5: Riwayat Mutasi Stok */}
        <TabsContent value="movements">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Riwayat Mutasi &amp; Penjualan ({formattedSelectedDate})
                </h2>
                <p className="text-xs text-slate-500">
                  Catatan kronologis barang masuk (+) dan barang terjual / berkurang (-) pada hari
                  yang dipilih.
                </p>
              </div>
              <Badge variant="outline" className="border-slate-200 bg-slate-50">
                {overview.movements.length} catatan pada hari ini
              </Badge>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/80">
                    <TableHead>Waktu</TableHead>
                    <TableHead>Barang</TableHead>
                    <TableHead>Jenis</TableHead>
                    <TableHead>Jumlah</TableHead>
                    <TableHead>Perubahan Stok</TableHead>
                    <TableHead>Keterangan</TableHead>
                    <TableHead>Petugas</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overview.movements.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="py-8 text-center text-sm text-slate-500">
                        Tidak ada catatan barang masuk atau penjualan kantin pada tanggal{' '}
                        {formattedSelectedDate}.
                      </TableCell>
                    </TableRow>
                  ) : (
                    overview.movements.map((mov) => (
                      <TableRow key={mov.id}>
                        <TableCell className="whitespace-nowrap text-xs text-slate-600">
                          {formatJakartaDateTime(mov.createdAt)}
                        </TableCell>
                        <TableCell className="font-semibold text-slate-900">
                          {mov.itemName}
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold',
                              mov.movementType === 'IN'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-rose-200 bg-rose-50 text-rose-700',
                            )}
                          >
                            {mov.movementType === 'IN' ? 'Barang Masuk' : 'Terjual / Keluar'}
                          </span>
                        </TableCell>
                        <TableCell className="font-mono text-sm font-bold">
                          {mov.movementType === 'IN' ? '+' : '-'}
                          {mov.quantity} {mov.itemUnit}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-slate-600">
                          {mov.stockBefore} &rarr; {mov.stockAfter} {mov.itemUnit}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          <span className="font-semibold text-slate-800">{mov.reason}</span>
                          {mov.notes ? (
                            <span className="block text-slate-500">{mov.notes}</span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {mov.createdByName || 'Admin'}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Dialog Input Barang Baru */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Input Barang Kantin Baru</DialogTitle>
            <DialogDescription>
              Tambahkan produk baru beserta harga satuan dan stok awal di kantin.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="canteen-new-name">Nama Barang *</FieldLabel>
              <Input
                id="canteen-new-name"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: Teh Botol, Isotonik, Snack..."
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor="canteen-new-category">Kategori</FieldLabel>
                <select
                  id="canteen-new-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs"
                >
                  {CATEGORY_PRESETS.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="canteen-new-unit">Satuan</FieldLabel>
                <select
                  id="canteen-new-unit"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs"
                >
                  {UNIT_PRESETS.map((unitOpt) => (
                    <option key={unitOpt} value={unitOpt}>
                      {unitOpt}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <Field>
                <FieldLabel htmlFor="canteen-new-price">Harga Satuan (Rp) *</FieldLabel>
                <Input
                  id="canteen-new-price"
                  type="number"
                  min={0}
                  step={500}
                  required
                  value={newUnitPrice}
                  onChange={(e) => setNewUnitPrice(e.target.value)}
                  placeholder="5000"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="canteen-new-stock">Stok Awal *</FieldLabel>
                <Input
                  id="canteen-new-stock"
                  type="number"
                  min={0}
                  step={1}
                  required
                  value={newInitialStock}
                  onChange={(e) => setNewInitialStock(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="canteen-new-min">Stok Min</FieldLabel>
                <Input
                  id="canteen-new-min"
                  type="number"
                  min={0}
                  step={1}
                  value={newMinStock}
                  onChange={(e) => setNewMinStock(e.target.value)}
                />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="canteen-new-notes">Catatan (Opsional)</FieldLabel>
              <Input
                id="canteen-new-notes"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Contoh: Rak kulkas kanan"
              />
            </Field>

            <CanteenPhotoField
              inputId="canteen-new-photo"
              label="Foto Produk (Opsional)"
              previewUrl={newPhotoPreview}
              selectedFileName={newPhotoFile?.name ?? null}
              disabled={isPending}
              onSelectFile={(file) => {
                setNewPhotoFile(file);
                setNewPhotoPreview(file ? createSafePreviewUrl(file) : null);
              }}
              onClearSelected={() => {
                setNewPhotoFile(null);
                setNewPhotoPreview(null);
              }}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={isPending} className="bg-blue-600 text-white">
                {isPending ? 'Menyimpan...' : 'Simpan Barang'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Tambah / Kurangi Stok */}
      <Dialog
        open={Boolean(adjustTarget)}
        onOpenChange={(open) => {
          if (!open) setAdjustTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {adjustTarget?.mode === 'IN' ? 'Catat Barang Masuk' : 'Catat Barang Keluar'}
            </DialogTitle>
            <DialogDescription>
              {adjustTarget
                ? `${adjustTarget.item.name} · Stok saat ini ${adjustTarget.item.currentStock} ${adjustTarget.item.unit}`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAdjustSubmit} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="canteen-adjust-qty">
                Jumlah {adjustTarget?.mode === 'IN' ? 'Masuk (+)' : 'Keluar (-)'} *
              </FieldLabel>
              <Input
                id="canteen-adjust-qty"
                type="number"
                min={1}
                max={adjustTarget?.mode === 'OUT' ? adjustTarget.item.currentStock : undefined}
                step={1}
                required
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="canteen-adjust-reason">Keterangan *</FieldLabel>
              {adjustTarget?.mode === 'OUT' ? (
                <select
                  id="canteen-adjust-reason"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs"
                >
                  {OUT_REASON_PRESETS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  id="canteen-adjust-reason"
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Contoh: Restock supplier"
                />
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor="canteen-adjust-notes">Catatan Tambahan (Opsional)</FieldLabel>
              <Input
                id="canteen-adjust-notes"
                value={adjustNotes}
                onChange={(e) => setAdjustNotes(e.target.value)}
                placeholder="Contoh: Shift sore"
              />
            </Field>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAdjustTarget(null)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                className={
                  adjustTarget?.mode === 'IN'
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'bg-rose-600 text-white hover:bg-rose-700'
                }
              >
                {isPending
                  ? 'Memproses...'
                  : adjustTarget?.mode === 'IN'
                    ? 'Simpan Barang Masuk'
                    : 'Kurangi Stok'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Edit Info Barang */}
      <Dialog
        open={Boolean(editTarget)}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ubah Info Barang Kantin</DialogTitle>
            <DialogDescription>
              Perbarui nama, kategori, satuan, atau batas peringatan stok menipis.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="canteen-edit-name">Nama Barang *</FieldLabel>
              <Input
                id="canteen-edit-name"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor="canteen-edit-category">Kategori</FieldLabel>
                <select
                  id="canteen-edit-category"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs"
                >
                  {CATEGORY_PRESETS.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="canteen-edit-unit">Satuan</FieldLabel>
                <select
                  id="canteen-edit-unit"
                  value={editUnit}
                  onChange={(e) => setEditUnit(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs"
                >
                  {UNIT_PRESETS.map((unitOpt) => (
                    <option key={unitOpt} value={unitOpt}>
                      {unitOpt}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor="canteen-edit-price">Harga Satuan (Rp) *</FieldLabel>
                <Input
                  id="canteen-edit-price"
                  type="number"
                  min={0}
                  step={500}
                  required
                  value={editUnitPrice}
                  onChange={(e) => setEditUnitPrice(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="canteen-edit-min">Batas Stok Menipis</FieldLabel>
                <Input
                  id="canteen-edit-min"
                  type="number"
                  min={0}
                  step={1}
                  value={editMinStock}
                  onChange={(e) => setEditMinStock(e.target.value)}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="canteen-edit-notes">Catatan</FieldLabel>
              <Input
                id="canteen-edit-notes"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </Field>
            <CanteenPhotoField
              inputId="canteen-edit-photo"
              label="Foto Produk"
              previewUrl={editPhotoPreview ?? editTarget?.photoUrl ?? null}
              selectedFileName={editPhotoFile?.name ?? null}
              existingFileName={
                editTarget?.hasPhoto ? (editTarget.photoFileName ?? 'Foto produk') : null
              }
              markedForRemoval={editRemovePhoto}
              disabled={isPending}
              onSelectFile={(file) => {
                setEditPhotoFile(file);
                setEditPhotoPreview(file ? createSafePreviewUrl(file) : null);
                if (file) setEditRemovePhoto(false);
              }}
              onClearSelected={() => {
                setEditPhotoFile(null);
                setEditPhotoPreview(null);
              }}
              onToggleRemoveExisting={() => setEditRemovePhoto((prev) => !prev)}
            />
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={editIsActive}
                onChange={(e) => setEditIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Barang masih aktif dijual/dikelola
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
                Batal
              </Button>
              <Button type="submit" disabled={isPending} className="bg-blue-600 text-white">
                {isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Reset Stok Barang ke 0 */}
      <Dialog
        open={Boolean(resetItemTarget)}
        onOpenChange={(open) => {
          if (!open) setResetItemTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset Stok Barang ke 0?</DialogTitle>
            <DialogDescription>
              {resetItemTarget
                ? `Stok "${resetItemTarget.name}" akan dikembalikan dari ${resetItemTarget.currentStock} ${resetItemTarget.unit} menjadi 0 ${resetItemTarget.unit}. Nama barang tetap tersimpan untuk pencatatan mulai dari 0.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResetItemSubmit} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="canteen-reset-notes">Catatan Reset (Opsional)</FieldLabel>
              <Input
                id="canteen-reset-notes"
                value={resetItemNotes}
                onChange={(e) => setResetItemNotes(e.target.value)}
                placeholder="Contoh: Stok opname / mulai ulang dari 0"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setResetItemTarget(null)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                className="bg-amber-600 text-white hover:bg-amber-700"
              >
                {isPending ? 'Mereset...' : 'Ya, Reset ke 0'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Reset Semua Stok Kantin ke 0 */}
      <Dialog open={resetAllOpen} onOpenChange={setResetAllOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset Semua Stok Kantin ke 0?</DialogTitle>
            <DialogDescription>
              Seluruh barang yang masih memiliki stok ({computedSummary.totalUnits} unit) akan
              dikembalikan menjadi 0. Daftar nama barang kantin tetap tersimpan.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResetAllSubmit} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="canteen-reset-all-notes">Catatan Reset (Opsional)</FieldLabel>
              <Input
                id="canteen-reset-all-notes"
                value={resetAllNotes}
                onChange={(e) => setResetAllNotes(e.target.value)}
                placeholder="Contoh: Tutup buku / reset awal periode"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setResetAllOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                className="bg-amber-600 text-white hover:bg-amber-700"
              >
                {isPending ? 'Mereset...' : 'Ya, Reset Semua ke 0'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Hapus Barang */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus Barang Kantin?</DialogTitle>
            <DialogDescription>
              {deleteTarget
                ? `Barang "${deleteTarget.name}" (stok saat ini ${deleteTarget.currentStock} ${deleteTarget.unit}) beserta riwayat mutasi stoknya akan dihapus permanen.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          {deleteTarget && deleteTarget.currentStock > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
              Jika hanya ingin mengembalikan jumlah stok menjadi 0 tanpa menghapus nama barang,
              pilih <span className="font-bold">Reset ke 0 Saja</span>.
            </div>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              Batal
            </Button>
            {deleteTarget && deleteTarget.currentStock > 0 ? (
              <Button
                type="button"
                variant="outline"
                className="border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                onClick={() => {
                  const current = deleteTarget;
                  setDeleteTarget(null);
                  setResetItemNotes('');
                  setResetItemTarget(current);
                }}
              >
                Reset ke 0 Saja
              </Button>
            ) : null}
            <Button
              type="button"
              disabled={isPending}
              onClick={handleDeleteConfirm}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              {isPending ? 'Menghapus...' : 'Ya, Hapus Barang'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog Preview Foto Produk */}
      <Dialog
        open={Boolean(photoPreviewTarget)}
        onOpenChange={(open) => {
          if (!open) setPhotoPreviewTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{photoPreviewTarget?.name ?? 'Foto Produk'}</DialogTitle>
            <DialogDescription>
              {photoPreviewTarget
                ? `${photoPreviewTarget.category} · Stok ${photoPreviewTarget.currentStock} ${photoPreviewTarget.unit}`
                : ''}
            </DialogDescription>
          </DialogHeader>
          {photoPreviewTarget?.photoUrl ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photoPreviewTarget.photoUrl}
                alt={`Foto ${photoPreviewTarget.name}`}
                className="max-h-80 w-full object-contain"
              />
            </div>
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPhotoPreviewTarget(null)}>
              Tutup
            </Button>
            {photoPreviewTarget ? (
              <Button
                type="button"
                className="bg-blue-600 text-white hover:bg-blue-700"
                onClick={() => {
                  const target = photoPreviewTarget;
                  setPhotoPreviewTarget(null);
                  openEditDialog(target);
                }}
              >
                <Pencil className="mr-1.5 h-4 w-4" />
                Ganti / Hapus Foto
              </Button>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog Ubah Metode Pembayaran Transaksi Kantin */}
      <Dialog
        open={Boolean(editSaleMethodTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setEditSaleMethodTarget(null);
            setEditSalePaidInput('');
            setEditSaleReason('');
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                <ArrowLeftRight className="h-4 w-4" />
              </span>
              <span>
                Ubah Metode Bayar ({editSaleMethodTarget?.receiptCode ?? ''})
              </span>
            </DialogTitle>
            <DialogDescription>
              Perbaiki metode pembayaran transaksi kantin jika terjadi salah pilih antara Tunai,
              Transfer Bank, atau QRIS. Total belanja dan stok barang tidak berubah.
            </DialogDescription>
          </DialogHeader>

          {editSaleMethodTarget ? (() => {
            const methodLabel = (m: CanteenSalePaymentMethod) =>
              m === 'cash' ? 'Tunai' : m === 'qris' ? 'QRIS' : 'Transfer Bank';
            const parsedPaid =
              editSaleMethod === 'cash' && editSalePaidInput.trim() !== ''
                ? Math.max(0, Math.floor(Number(editSalePaidInput) || 0))
                : editSaleMethodTarget.totalAmount;
            const shortfall =
              editSaleMethod === 'cash' && parsedPaid < editSaleMethodTarget.totalAmount
                ? editSaleMethodTarget.totalAmount - parsedPaid
                : 0;
            const change =
              editSaleMethod === 'cash'
                ? Math.max(0, parsedPaid - editSaleMethodTarget.totalAmount)
                : 0;
            const unchanged = editSaleMethod === editSaleMethodTarget.paymentMethod;

            return (
              <form onSubmit={handleUpdateSaleMethodSubmit} className="space-y-4">
                <div
                  data-testid="canteen-edit-method-summary"
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">
                      {editSaleMethodTarget.customerName}
                    </span>
                    <span className="font-mono text-base font-black text-slate-950">
                      {formatIdr(editSaleMethodTarget.totalAmount)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-slate-600">
                    <span>Metode saat ini:</span>
                    <strong className="rounded-md bg-white px-2 py-0.5 text-slate-900 shadow-2xs ring-1 ring-slate-200">
                      {methodLabel(editSaleMethodTarget.paymentMethod)}
                    </strong>
                    {!unchanged ? (
                      <>
                        <ArrowRight className="h-3.5 w-3.5 text-indigo-600" />
                        <strong
                          data-testid="canteen-edit-method-preview"
                          className="rounded-md bg-indigo-600 px-2 py-0.5 text-white shadow-2xs"
                        >
                          {methodLabel(editSaleMethod)}
                        </strong>
                      </>
                    ) : null}
                  </div>
                </div>

                <Field>
                  <FieldLabel>Pilih Metode Pembayaran Baru</FieldLabel>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'cash', label: 'Tunai', Icon: Wallet },
                        { id: 'transfer', label: 'Transfer Bank', Icon: CreditCard },
                        { id: 'qris', label: 'QRIS', Icon: QrCode },
                      ] as const
                    ).map(({ id, label, Icon }) => {
                      const isCurrent = editSaleMethodTarget.paymentMethod === id;
                      const isSelected = editSaleMethod === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setEditSaleMethod(id)}
                          className={cn(
                            'flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl border-2 px-2 py-2.5 text-center text-xs font-bold transition-all',
                            isSelected
                              ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60',
                          )}
                        >
                          <Icon
                            className={cn('h-4 w-4', isSelected ? 'text-white' : 'text-indigo-600')}
                          />
                          <span>{label}</span>
                          {isCurrent ? (
                            <span
                              className={cn(
                                'rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider',
                                isSelected
                                  ? 'bg-white/20 text-white'
                                  : 'bg-slate-100 text-slate-500',
                              )}
                            >
                              Saat ini
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </Field>

                {editSaleMethod === 'cash' && !unchanged ? (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <Field>
                      <FieldLabel htmlFor="canteen-edit-method-paid">
                        Uang Tunai Diterima (Rp) — kosongkan jika uang pas
                      </FieldLabel>
                      <Input
                        id="canteen-edit-method-paid"
                        type="number"
                        min={0}
                        step={500}
                        value={editSalePaidInput}
                        onChange={(e) => setEditSalePaidInput(e.target.value)}
                        placeholder={`Uang Pas: ${editSaleMethodTarget.totalAmount}`}
                        className="bg-white font-mono text-sm font-bold"
                      />
                    </Field>
                    <p
                      className={cn(
                        'text-xs font-bold',
                        shortfall > 0 ? 'text-rose-700' : 'text-emerald-700',
                      )}
                    >
                      {shortfall > 0
                        ? `Kurang bayar ${formatIdr(shortfall)}`
                        : `Kembalian: ${formatIdr(change)}`}
                    </p>
                  </div>
                ) : null}

                <Field>
                  <FieldLabel htmlFor="canteen-edit-method-reason">
                    Alasan Perubahan (opsional)
                  </FieldLabel>
                  <Input
                    id="canteen-edit-method-reason"
                    maxLength={240}
                    value={editSaleReason}
                    onChange={(e) => setEditSaleReason(e.target.value)}
                    placeholder="Contoh: Salah pencet Tunai, pelanggan bayar pakai QRIS"
                  />
                </Field>

                <p className="rounded-lg border border-sky-200 bg-sky-50/80 px-3 py-2 text-[11px] font-medium text-sky-900">
                  Perubahan otomatis disinkronkan ke rekap omzet kantin, cetak ulang struk thermal,
                  laporan Admin &amp; Owner, serta ekspor PDF/Excel/CSV.
                </p>

                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setEditSaleMethodTarget(null);
                      setEditSalePaidInput('');
                      setEditSaleReason('');
                    }}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    disabled={isPending || unchanged || shortfall > 0}
                    className="bg-indigo-600 font-bold text-white hover:bg-indigo-700"
                  >
                    {isPending ? 'Menyimpan...' : 'Simpan Perubahan Metode'}
                  </Button>
                </div>
              </form>
            );
          })() : null}
        </DialogContent>
      </Dialog>

      {/* Dialog Cetak Struk Thermal Kantin */}
      <CanteenThermalReceiptDialog
        open={Boolean(receiptSaleTarget)}
        onOpenChange={(open) => {
          if (!open) setReceiptSaleTarget(null);
        }}
        sale={receiptSaleTarget?.sale ?? null}
        justPaidMessage={receiptSaleTarget?.justPaidMessage ?? null}
        venueName={venueInfo?.name}
        venueAddress={venueInfo?.address}
        whatsappNumber={venueInfo?.whatsappNumber}
      />
    </div>
  );
}
