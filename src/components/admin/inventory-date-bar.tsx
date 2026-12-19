'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { CalendarDays } from 'lucide-react';
import { addIsoDays } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export type InventoryPeriodMode = 'daily' | 'monthly' | 'range';

export interface InventoryPeriodSelection {
  mode: InventoryPeriodMode;
  fromDate: string;
  toDate: string;
  selectedDate: string;
  selectedMonth: string;
  selectedFrom: string;
  selectedTo: string;
}

export function buildInventoryExportQuery(period: InventoryPeriodSelection): string {
  const params = new URLSearchParams();
  params.set('mode', period.mode);
  if (period.mode === 'daily') {
    params.set('date', period.selectedDate);
  } else if (period.mode === 'monthly') {
    params.set('month', period.selectedMonth);
  } else {
    params.set('from', period.fromDate);
    params.set('to', period.toDate);
  }
  return params.toString();
}

function isFullMonthRange(fromDate: string, toDate: string): boolean {
  if (!fromDate.endsWith('-01') || fromDate.slice(0, 7) !== toDate.slice(0, 7)) {
    return false;
  }
  const [yStr, mStr] = fromDate.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return false;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return toDate === `${fromDate.slice(0, 7)}-${String(lastDay).padStart(2, '0')}`;
}

export function resolveInventoryPeriodSelection(params: {
  period?: InventoryPeriodSelection;
  selectedDate: string;
  fromDate?: string;
  toDate?: string;
  todayDate: string;
}): InventoryPeriodSelection {
  if (params.period) return params.period;
  const fromDate = params.fromDate ?? params.selectedDate;
  const toDate = params.toDate ?? params.selectedDate;
  const mode: InventoryPeriodMode =
    fromDate === toDate
      ? 'daily'
      : isFullMonthRange(fromDate, toDate)
        ? 'monthly'
        : 'range';
  return {
    mode,
    fromDate,
    toDate,
    selectedDate: fromDate === toDate ? fromDate : params.todayDate,
    selectedMonth: fromDate.slice(0, 7),
    selectedFrom: fromDate === toDate ? addIsoDays(params.selectedDate, -6) : fromDate,
    selectedTo: toDate,
  };
}

interface InventoryDateBarProps {
  basePath: string;
  selectedDate: string;
  todayDate: string;
  period?: InventoryPeriodSelection;
  title?: string;
  description?: string;
  rightActions?: ReactNode;
}

export function InventoryDateBar({
  basePath,
  selectedDate,
  todayDate,
  period,
  title = 'Filter Periode & Ekspor Laporan',
  description = 'Pilih periode harian, bulanan (1 bulan), atau rentang tanggal untuk melihat data dan mengekspor PDF, Excel, maupun CSV.',
  rightActions,
}: InventoryDateBarProps) {
  const effectivePeriod = resolveInventoryPeriodSelection({
    period,
    selectedDate,
    todayDate,
  });
  const [mode, setMode] = useState<InventoryPeriodMode>(effectivePeriod.mode);

  const isDailyActive = effectivePeriod.mode === 'daily';
  const isTodayActive = isDailyActive && effectivePeriod.fromDate === todayDate;
  const isMonthlyActive = effectivePeriod.mode === 'monthly';
  const isFuture = isDailyActive && effectivePeriod.fromDate > todayDate;

  const filterSummaryText = isDailyActive
    ? isTodayActive
      ? `Filter Harian (Hari Ini): ${effectivePeriod.fromDate}`
      : isFuture
        ? `Filter Harian (Akan Datang): ${effectivePeriod.fromDate}`
        : `Filter Harian: ${effectivePeriod.fromDate}`
    : isMonthlyActive
      ? `Filter Bulanan (1 Bulan): ${effectivePeriod.fromDate} s/d ${effectivePeriod.toDate}`
      : `Filter Rentang Tanggal: ${effectivePeriod.fromDate} s/d ${effectivePeriod.toDate}`;

  return (
    <div className="space-y-4 rounded-2xl border border-blue-100 bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <CalendarDays className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">{title}</h2>
              <span
                data-testid="inventory-period-badge"
                className={cn(
                  'inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
                  isTodayActive
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : isFuture
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-blue-200 bg-blue-50 text-blue-800',
                )}
              >
                {filterSummaryText}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{description}</p>
          </div>
        </div>

        {rightActions ? <div className="flex flex-wrap items-center gap-2">{rightActions}</div> : null}
      </div>

      <form
        method="get"
        action={basePath}
        className="flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3.5"
      >
        <div>
          <label
            htmlFor="inventoryPeriodMode"
            className="mb-1 block text-xs font-medium text-slate-600"
          >
            Periode
          </label>
          <select
            id="inventoryPeriodMode"
            name="mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as InventoryPeriodMode)}
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
          >
            <option value="daily">Harian</option>
            <option value="monthly">Bulanan (1 Bulan)</option>
            <option value="range">Rentang Tanggal</option>
          </select>
        </div>

        {mode === 'daily' ? (
          <div>
            <label
              htmlFor="inventoryDailyDate"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Tanggal
            </label>
            <Input
              key={`inv-daily-${effectivePeriod.selectedDate}`}
              id="inventoryDailyDate"
              name="date"
              type="date"
              aria-label="Pilih tanggal stok"
              defaultValue={effectivePeriod.selectedDate}
            />
          </div>
        ) : mode === 'monthly' ? (
          <div>
            <label
              htmlFor="inventoryMonth"
              className="mb-1 block text-xs font-medium text-slate-600"
            >
              Bulan
            </label>
            <Input
              key={`inv-month-${effectivePeriod.selectedMonth}`}
              id="inventoryMonth"
              name="month"
              type="month"
              defaultValue={effectivePeriod.selectedMonth}
            />
          </div>
        ) : (
          <>
            <div>
              <label
                htmlFor="inventoryFromDate"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                Dari Tanggal
              </label>
              <Input
                key={`inv-from-${effectivePeriod.selectedFrom}`}
                id="inventoryFromDate"
                name="from"
                type="date"
                defaultValue={effectivePeriod.selectedFrom}
              />
            </div>
            <div>
              <label
                htmlFor="inventoryToDate"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                Sampai Tanggal
              </label>
              <Input
                key={`inv-to-${effectivePeriod.selectedTo}`}
                id="inventoryToDate"
                name="to"
                type="date"
                defaultValue={effectivePeriod.selectedTo}
              />
            </div>
          </>
        )}

        <Button type="submit">
          <CalendarDays className="mr-1.5 size-4" />
          Tampilkan
        </Button>

        <Link
          href={`${basePath}?mode=daily&date=${encodeURIComponent(todayDate)}`}
          className={buttonVariants({
            variant: isTodayActive ? 'default' : 'outline',
            size: 'sm',
            className: isTodayActive
              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100',
          })}
        >
          Hari Ini ({todayDate})
        </Link>

        <Link
          href={`${basePath}?mode=monthly&month=${encodeURIComponent(effectivePeriod.selectedMonth)}`}
          className={buttonVariants({
            variant: isMonthlyActive ? 'secondary' : 'outline',
            size: 'sm',
          })}
        >
          Rekap 1 Bulan ({effectivePeriod.selectedMonth})
        </Link>
      </form>
    </div>
  );
}
