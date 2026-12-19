'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, Download, FileDown, FileSpreadsheet, ImageIcon, Package, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { buildInventoryExportQuery } from '@/components/admin/inventory-date-bar';
import type { CanteenItemRecord } from '@/modules/inventory/service';
import type { ReportPeriodMode } from '@/modules/report/service';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export type OwnerCanteenStockFilter = 'all' | 'available' | 'low' | 'out' | 'inactive';

export interface OwnerCanteenPeriodFilter {
  mode: ReportPeriodMode;
  fromDate: string;
  toDate: string;
  label: string;
  selectedDate: string;
  selectedMonth: string;
  selectedFrom: string;
  selectedTo: string;
}

function getEffectiveStock(item: CanteenItemRecord): number {
  return item.closingStock ?? item.currentStock;
}

function getOwnerStockBadge(item: CanteenItemRecord): {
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
      label: 'Habis',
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

export function OwnerCanteenStockPanel({
  items,
  period,
}: {
  items: CanteenItemRecord[];
  period?: OwnerCanteenPeriodFilter;
}) {
  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>(period?.mode ?? 'daily');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<OwnerCanteenStockFilter>('all');

  const categories = useMemo(() => {
    const unique = Array.from(new Set(items.map((item) => item.category.trim()).filter(Boolean)));
    return unique.sort((a, b) => a.localeCompare(b, 'id'));
  }, [items]);

  const counts = useMemo(() => {
    let available = 0;
    let low = 0;
    let out = 0;
    let inactive = 0;
    for (const item of items) {
      const effectiveStock = getEffectiveStock(item);
      if (!item.isActive) {
        inactive += 1;
      } else if (effectiveStock === 0) {
        out += 1;
      } else if (effectiveStock <= item.minStock) {
        low += 1;
      } else {
        available += 1;
      }
    }
    return { all: items.length, available, low, out, inactive };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const effectiveStock = getEffectiveStock(item);
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (stockFilter === 'available' && (!item.isActive || effectiveStock <= item.minStock)) {
        return false;
      }
      if (
        stockFilter === 'low' &&
        (!item.isActive || effectiveStock === 0 || effectiveStock > item.minStock)
      ) {
        return false;
      }
      if (stockFilter === 'out' && (!item.isActive || effectiveStock !== 0)) {
        return false;
      }
      if (stockFilter === 'inactive' && item.isActive) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.category} ${item.unit}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, categoryFilter, stockFilter]);

  return (
    <div className="space-y-4">
      {period ? (
        <form
          method="GET"
          action="/admin/kantin"
          className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-amber-200/80 bg-white p-4 shadow-sm"
        >
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="ownerCanteenPeriodMode"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                Periode Stok
              </label>
              <select
                id="ownerCanteenPeriodMode"
                name="mode"
                value={periodMode}
                onChange={(e) => setPeriodMode(e.target.value as ReportPeriodMode)}
                className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="daily">Harian</option>
                <option value="monthly">Bulanan</option>
                <option value="range">Rentang Tanggal</option>
              </select>
            </div>

            {periodMode === 'daily' ? (
              <div>
                <label
                  htmlFor="ownerCanteenDate"
                  className="mb-1 block text-xs font-medium text-slate-600"
                >
                  Tanggal
                </label>
                <Input
                  key="owner-canteen-date"
                  id="ownerCanteenDate"
                  name="date"
                  type="date"
                  defaultValue={period.selectedDate}
                />
              </div>
            ) : periodMode === 'monthly' ? (
              <div>
                <label
                  htmlFor="ownerCanteenMonth"
                  className="mb-1 block text-xs font-medium text-slate-600"
                >
                  Bulan
                </label>
                <Input
                  key="owner-canteen-month"
                  id="ownerCanteenMonth"
                  name="month"
                  type="month"
                  defaultValue={period.selectedMonth}
                />
              </div>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="ownerCanteenFrom"
                    className="mb-1 block text-xs font-medium text-slate-600"
                  >
                    Dari
                  </label>
                  <Input
                    key="owner-canteen-from"
                    id="ownerCanteenFrom"
                    name="from"
                    type="date"
                    defaultValue={period.selectedFrom}
                  />
                </div>
                <div>
                  <label
                    htmlFor="ownerCanteenTo"
                    className="mb-1 block text-xs font-medium text-slate-600"
                  >
                    Sampai
                  </label>
                  <Input
                    key="owner-canteen-to"
                    id="ownerCanteenTo"
                    name="to"
                    type="date"
                    defaultValue={period.selectedTo}
                  />
                </div>
              </>
            )}

            <Button type="submit" className="bg-[#0b1f52] text-white hover:bg-[#173c8a]">
              Tampilkan
            </Button>
            <Link
              href="/admin/kantin"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Hari Ini
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50/70 px-3 py-1 text-xs font-bold text-amber-900">
              <CalendarDays className="h-3.5 w-3.5" />
              <span>
                {period.fromDate === period.toDate
                  ? `Tanggal: ${period.fromDate}`
                  : `Periode: ${period.fromDate} s/d ${period.toDate}`}
              </span>
            </div>
            {(() => {
              const query = buildInventoryExportQuery(period);
              return (
                <>
                  <a
                    href={`/api/admin/canteen/export?format=pdf&${query}`}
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
                    href={`/api/admin/canteen/export?format=xlsx&${query}`}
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
                    href={`/api/admin/canteen/export?format=csv&${query}`}
                    className={buttonVariants({
                      variant: 'outline',
                      size: 'sm',
                      className: 'h-9 border-slate-300 font-semibold text-slate-700 hover:bg-slate-50',
                    })}
                  >
                    <Download className="mr-1.5 h-4 w-4 text-slate-600" />
                    Export CSV
                  </a>
                </>
              );
            })()}
          </div>
        </form>
      ) : null}

      <div className="rounded-2xl border border-amber-200/80 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama barang atau satuan..."
              aria-label="Cari barang kantin"
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="ownerCanteenCategory" className="text-xs font-semibold text-slate-600">
              Kategori:
            </label>
            <select
              id="ownerCanteenCategory"
              aria-label="Filter kategori barang"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="all">Semua Kategori</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: `Semua (${counts.all})` },
              { id: 'available', label: `Tersedia (${counts.available})` },
              { id: 'low', label: `Menipis (${counts.low})` },
              { id: 'out', label: `Habis (${counts.out})` },
              { id: 'inactive', label: `Nonaktif (${counts.inactive})` },
            ] as const
          ).map((pill) => (
            <Button
              key={pill.id}
              type="button"
              size="sm"
              variant={stockFilter === pill.id ? 'default' : 'outline'}
              onClick={() => setStockFilter(pill.id)}
              className={
                stockFilter === pill.id
                  ? 'bg-[#0b1f52] text-white hover:bg-[#173c8a]'
                  : undefined
              }
            >
              {pill.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50/80">
              <TableHead>Nama Barang</TableHead>
              <TableHead>Kategori</TableHead>
              <TableHead className="text-right">Stok Awal</TableHead>
              <TableHead className="text-right">Masuk (+)</TableHead>
              <TableHead className="text-right">Keluar (-)</TableHead>
              <TableHead className="text-right">
                {period ? 'Stok Akhir Periode' : 'Stok Tersedia'}
              </TableHead>
              <TableHead>Status Stok</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-sm text-slate-500">
                  <div className="flex flex-col items-center gap-2">
                    <Package className="h-7 w-7 text-slate-300" />
                    <span>
                      {items.length === 0
                        ? 'Belum ada barang kantin yang terdaftar.'
                        : 'Tidak ada barang yang sesuai dengan filter saat ini.'}
                    </span>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredItems.map((item) => {
                const statusMeta = getOwnerStockBadge(item);
                const effectiveStock = getEffectiveStock(item);
                const openingStock = item.openingStock ?? item.currentStock;
                const dayIn = item.dayIn ?? 0;
                const dayOut = item.dayOut ?? 0;
                return (
                  <TableRow key={item.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-slate-400">
                          {item.photoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.photoUrl}
                              alt={item.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="h-4 w-4" aria-hidden="true" />
                          )}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900">{item.name}</p>
                          <p className="text-xs text-slate-500">Satuan: {item.unit}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-slate-700">{item.category}</TableCell>
                    <TableCell className="text-right font-mono text-xs text-slate-700">
                      {openingStock} {item.unit}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs font-semibold text-emerald-700">
                      {dayIn > 0 ? `+${dayIn}` : '0'}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs font-semibold text-rose-700">
                      {dayOut > 0 ? `-${dayOut}` : '0'}
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="font-mono text-sm font-extrabold text-slate-900">
                        {effectiveStock} {item.unit}
                      </span>
                      <p className="text-[11px] text-slate-500">
                        Batas min: {item.minStock} {item.unit}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={cn('font-semibold', statusMeta.className)}>
                        {statusMeta.label}
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
