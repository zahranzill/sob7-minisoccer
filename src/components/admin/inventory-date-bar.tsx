'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { addIsoDays, formatJakartaDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface InventoryDateBarProps {
  basePath: string;
  selectedDate: string;
  todayDate: string;
  title?: string;
  description?: string;
  rightActions?: ReactNode;
}

export function InventoryDateBar({
  basePath,
  selectedDate,
  todayDate,
  title = 'Pilih Tanggal Stok Harian',
  description = 'Lihat posisi stok, barang masuk, dan barang keluar/terjual untuk hari yang dipilih.',
  rightActions,
}: InventoryDateBarProps) {
  const router = useRouter();

  const isToday = selectedDate === todayDate;
  const isFuture = selectedDate > todayDate;
  const formattedDay = formatJakartaDate(`${selectedDate}T12:00:00+07:00`);

  function navigateToDate(nextDate: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
    router.push(`${basePath}?date=${encodeURIComponent(nextDate)}`);
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <CalendarDays className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">{title}</h2>
              <span
                className={cn(
                  'inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
                  isToday
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : isFuture
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-sky-200 bg-sky-50 text-sky-700',
                )}
              >
                {isToday
                  ? `Hari Ini · ${formattedDay}`
                  : isFuture
                    ? `Tanggal Akan Datang · ${formattedDay}`
                    : `Arsip Harian · ${formattedDay}`}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{description}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Hari sebelumnya"
              onClick={() => navigateToDate(addIsoDays(selectedDate, -1))}
              className="h-8 px-2 text-slate-700 hover:bg-white"
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Kemarin</span>
            </Button>
            <Input
              type="date"
              aria-label="Pilih tanggal stok"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) {
                  navigateToDate(e.target.value);
                }
              }}
              className="h-8 w-[142px] border-slate-200 bg-white text-xs font-semibold text-slate-800"
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Hari berikutnya"
              onClick={() => navigateToDate(addIsoDays(selectedDate, 1))}
              className="h-8 px-2 text-slate-700 hover:bg-white"
            >
              <span className="hidden sm:inline">Berikutnya</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          {!isToday ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => navigateToDate(todayDate)}
              className="h-9 border-blue-200 bg-blue-50/70 font-semibold text-blue-700 hover:bg-blue-100"
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Hari Ini
            </Button>
          ) : null}

          {rightActions}
        </div>
      </div>
    </div>
  );
}
