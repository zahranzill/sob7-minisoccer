'use client';

import { useMemo, useState } from 'react';
import { ImageIcon, Package, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CanteenItemRecord } from '@/modules/inventory/service';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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

function getOwnerStockBadge(item: CanteenItemRecord): {
  label: string;
  className: string;
} {
  if (!item.isActive) {
    return {
      label: 'Nonaktif',
      className: 'border-slate-200 bg-slate-100 text-slate-600',
    };
  }
  if (item.currentStock === 0) {
    return {
      label: 'Habis',
      className: 'border-rose-200 bg-rose-50 text-rose-700',
    };
  }
  if (item.currentStock <= item.minStock) {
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

export function OwnerCanteenStockPanel({ items }: { items: CanteenItemRecord[] }) {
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
      if (!item.isActive) {
        inactive += 1;
      } else if (item.currentStock === 0) {
        out += 1;
      } else if (item.currentStock <= item.minStock) {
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
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (stockFilter === 'available' && (!item.isActive || item.currentStock <= item.minStock)) {
        return false;
      }
      if (
        stockFilter === 'low' &&
        (!item.isActive || item.currentStock === 0 || item.currentStock > item.minStock)
      ) {
        return false;
      }
      if (stockFilter === 'out' && (!item.isActive || item.currentStock !== 0)) {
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
              <TableHead className="text-right">Stok Tersedia</TableHead>
              <TableHead>Status Stok</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-sm text-slate-500">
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
                    <TableCell className="text-right">
                      <span className="font-mono text-sm font-extrabold text-slate-900">
                        {item.currentStock} {item.unit}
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
