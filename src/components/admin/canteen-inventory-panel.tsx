'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CalendarDays,
  Camera,
  CheckCircle2,
  FileDown,
  ImageIcon,
  Package,
  Pencil,
  RotateCcw,
  Trash2,
  Plus,
  Search,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { addIsoDays, formatJakartaDate, formatJakartaDateTime } from '@/lib/format';
import { MAX_IMAGE_UPLOAD_BYTES } from '@/lib/image-upload';
import { cn } from '@/lib/utils';
import { InventoryDateBar } from '@/components/admin/inventory-date-bar';
import {
  adjustCanteenStockAction,
  createCanteenItemAction,
  updateCanteenItemAction,
  resetCanteenItemStockAction,
  resetAllCanteenStockAction,
  deleteCanteenItemAction,
} from '@/modules/inventory/actions';
import type {
  CanteenInventoryOverview,
  CanteenItemRecord,
  CanteenMovementType,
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

type StockFilter = 'all' | 'low' | 'inactive';

const CATEGORY_PRESETS = ['Minuman', 'Makanan Ringan', 'Perlengkapan', 'Lainnya'];
const UNIT_PRESETS = ['pcs', 'botol', 'gelas', 'bungkus', 'dus', 'pack'];
const OUT_REASON_PRESETS = ['Terjual di Kantin', 'Rusak / Kedaluwarsa', 'Koreksi Stok'];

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

export function CanteenInventoryPanel({ overview }: { overview: CanteenInventoryOverview }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [itemsOverride, setItemsOverride] = useState<{
    source: CanteenInventoryOverview;
    items: CanteenItemRecord[];
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<StockFilter>('all');

  const items = itemsOverride?.source === overview ? itemsOverride.items : overview.items;
  const fallbackToday = new Date().toISOString().slice(0, 10);
  const selectedDate = overview.selectedDate ?? fallbackToday;
  const todayDate = overview.todayDate ?? selectedDate;
  const hasExplicitDateContext = Boolean(overview.selectedDate && overview.todayDate);
  const isHistoricalDate = hasExplicitDateContext && selectedDate < todayDate;
  const isFutureDate = hasExplicitDateContext && selectedDate > todayDate;
  const activeStockDateParam =
    hasExplicitDateContext && selectedDate !== todayDate && !isFutureDate
      ? selectedDate
      : undefined;
  const formattedSelectedDate = formatJakartaDate(`${selectedDate}T12:00:00+07:00`);
  const sevenDayStart = addIsoDays(selectedDate, -6);

  // Create item dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Minuman');
  const [newUnit, setNewUnit] = useState('botol');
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
  const [editMinStock, setEditMinStock] = useState('5');
  const [editNotes, setEditNotes] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [editPhotoFile, setEditPhotoFile] = useState<File | null>(null);
  const [editPhotoPreview, setEditPhotoPreview] = useState<string | null>(null);
  const [editRemovePhoto, setEditRemovePhoto] = useState(false);

  // Preview foto produk
  const [photoPreviewTarget, setPhotoPreviewTarget] = useState<CanteenItemRecord | null>(null);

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
    return {
      activeItems: active.length,
      totalUnits,
      openingUnits,
      lowStockCount,
      outOfStockCount,
    };
  }, [items]);

  function openAdjustDialog(item: CanteenItemRecord, mode: CanteenMovementType) {
    setAdjustTarget({ item, mode });
    setAdjustQty('1');
    setAdjustReason(mode === 'IN' ? 'Barang Masuk / Restock' : 'Terjual di Kantin');
    setAdjustNotes('');
  }

  function openEditDialog(item: CanteenItemRecord) {
    setEditTarget(item);
    setEditName(item.name);
    setEditCategory(item.category);
    setEditUnit(item.unit);
    setEditMinStock(String(item.minStock));
    setEditNotes(item.notes ?? '');
    setEditIsActive(item.isActive);
    setEditPhotoFile(null);
    setEditPhotoPreview(null);
    setEditRemovePhoto(false);
  }

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createCanteenItemAction({
        name: newName,
        category: newCategory,
        unit: newUnit,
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
      label: hasExplicitDateContext ? 'Stok Akhir Hari Ini' : 'Total Unit Tersedia',
      value: `${computedSummary.totalUnits}`,
      sub:
        overview.summary.openingUnits !== undefined
          ? `Stok awal ${computedSummary.openingUnits} unit · sisa ${formattedSelectedDate}`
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
      label: isHistoricalDate ? 'Mutasi Tanggal Dipilih' : 'Mutasi Hari Ini',
      value: `+${overview.summary.todayInCount} / -${overview.summary.todayOutCount}`,
      sub: 'Masuk vs terjual/berkurang',
      icon: Sparkles,
      tone: 'border-slate-200 bg-white text-slate-900',
      iconTone: 'bg-sky-50 text-sky-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Pemilih Hari & Ekspor PDF Laporan Penjualan Kantin */}
      <InventoryDateBar
        basePath="/admin/kantin"
        selectedDate={selectedDate}
        todayDate={todayDate}
        title="Laporan & Pengelolaan Stok Harian Kantin"
        description="Pilih hari untuk melihat posisi stok awal, penambahan, penjualan/barang keluar, serta mencetak laporan PDF."
        rightActions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/admin/canteen/export?date=${encodeURIComponent(selectedDate)}`}
              className={buttonVariants({
                variant: 'default',
                size: 'sm',
                className: 'h-9 bg-rose-600 font-bold text-white hover:bg-rose-700',
              })}
            >
              <FileDown className="mr-1.5 h-4 w-4" />
              Export PDF Harian
            </a>
            <a
              href={`/api/admin/canteen/export?mode=range&from=${encodeURIComponent(sevenDayStart)}&to=${encodeURIComponent(selectedDate)}`}
              className={buttonVariants({
                variant: 'outline',
                size: 'sm',
                className: 'h-9 border-slate-300 font-semibold text-slate-700 hover:bg-slate-50',
              })}
            >
              <FileDown className="mr-1.5 h-4 w-4 text-rose-600" />
              Export PDF 7 Hari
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

      {/* Info Mode Non-Pembayaran */}
      <div className="flex flex-col gap-3 rounded-2xl border border-blue-100 bg-blue-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
          <div className="text-xs leading-relaxed text-slate-700 sm:text-sm">
            <p className="font-bold text-slate-900">
              Mode Pencatatan Stok Kantin (Tanpa Pembayaran)
            </p>
            <p>
              Gunakan halaman ini khusus untuk mencatat input barang baru, penambahan barang masuk,
              dan pengurangan stok saat barang terjual atau berkurang.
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

      {/* Pencarian & Filter */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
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
                  <TableCell colSpan={5} className="py-10 text-center text-sm text-slate-500">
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
                          <span className="text-xs font-medium text-slate-500">{item.unit}</span>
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
                            Terjual / Keluar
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

      {/* Rekap Stok & Penjualan 7 Hari Terakhir */}
      {(overview.dailyRecap?.length ?? 0) > 0 ? (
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
                {overview.dailyRecap!.map((row) => {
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
                            <Badge className="bg-emerald-600 text-[10px] text-white">Hari Ini</Badge>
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
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      ) : null}

      {/* Riwayat Mutasi Stok */}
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
                    <TableCell className="font-semibold text-slate-900">{mov.itemName}</TableCell>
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
                      {mov.notes ? <span className="block text-slate-500">{mov.notes}</span> : null}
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

      {/* Dialog Input Barang Baru */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Input Barang Kantin Baru</DialogTitle>
            <DialogDescription>
              Tambahkan barang baru beserta stok awal tanpa pencatatan pembayaran.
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

            <div className="grid grid-cols-2 gap-3">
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
                <FieldLabel htmlFor="canteen-new-min">Batas Stok Menipis</FieldLabel>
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
              {adjustTarget?.mode === 'IN' ? 'Catat Barang Masuk' : 'Catat Barang Terjual / Keluar'}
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
                Jumlah {adjustTarget?.mode === 'IN' ? 'Masuk (+)' : 'Terjual / Keluar (-)'} *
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
    </div>
  );
}
