'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight, CalendarCheck2, Clock, Flame, Sparkles } from 'lucide-react';
import { cn } from 'cn';
import { formatIdr, extractBlackoutReason } from '@/lib/format';
import type { ScheduleSlotItem } from '@/modules/booking/schedule';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollReveal } from './motion-primitives';

interface DaySummary {
  key: 'today' | 'tomorrow';
  title: string;
  date: string;
  dateLabel: string;
  isOpen: boolean;
  slots: ScheduleSlotItem[];
}

type SlotFilter = 'all' | 'available' | 'peak';

export function LiveAvailabilityTabs({ days }: { days: [DaySummary, DaySummary] }) {
  const [activeKey, setActiveKey] = useState<'today' | 'tomorrow'>(() => {
    const todayHasOpenSlot = days[0].slots.some((s) => s.status === 'AVAILABLE');
    const tomorrowHasOpenSlot = days[1].slots.some((s) => s.status === 'AVAILABLE');
    return !todayHasOpenSlot && tomorrowHasOpenSlot ? 'tomorrow' : 'today';
  });
  const [filter, setFilter] = useState<SlotFilter>('all');

  const activeDay = days.find((d) => d.key === activeKey) ?? days[0];

  const stats = useMemo(() => {
    const openable = activeDay.slots.filter((s) => s.status !== 'UNAVAILABLE');
    const available = activeDay.slots.filter((s) => s.status === 'AVAILABLE');
    const peakAvailable = available.filter((s) => s.isPeak);
    const totalCount = openable.length;
    const pct = totalCount > 0 ? Math.round((available.length / totalCount) * 100) : 0;
    return {
      availableCount: available.length,
      peakCount: peakAvailable.length,
      totalCount,
      pct,
    };
  }, [activeDay]);

  const filteredSlots = useMemo(() => {
    if (filter === 'available') {
      return activeDay.slots.filter((s) => s.status === 'AVAILABLE');
    }
    if (filter === 'peak') {
      return activeDay.slots.filter((s) => s.isPeak);
    }
    return activeDay.slots;
  }, [activeDay.slots, filter]);

  return (
    <section id="ketersediaan" className="container mx-auto scroll-mt-20 px-4">
      <ScrollReveal>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              <Sparkles className="h-3.5 w-3.5" />
              Pantauan Jadwal Langsung
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Ketersediaan Terdekat
            </h2>
            <p className="max-w-2xl text-sm text-slate-600">
              Pilih hari untuk mengecek jam kosong dan tarif per jam, lalu klik slot tersedia untuk
              langsung melanjutkan pemesanan.
            </p>
          </div>
          <Link href="/jadwal">
            <Button
              variant="outline"
              className="group rounded-xl border-blue-200 bg-white font-semibold text-blue-700 hover:border-blue-300 hover:bg-blue-50"
            >
              Lihat Jadwal Lengkap
              <ArrowRight className="ml-1.5 h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Button>
          </Link>
        </div>

        <div className="overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-xl shadow-blue-950/[0.05]">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#040b1f] via-blue-600 to-emerald-500" />
          <div className="sob7-pitch-grid p-5 sm:p-7">
            {/* Top bar: Day switcher & filter pills */}
            <div className="flex flex-col justify-between gap-3.5 border-b border-slate-100 pb-4 sm:gap-4 sm:pb-5 lg:flex-row lg:items-center">
              <div
                role="tablist"
                aria-label="Pilih hari ketersediaan"
                className="grid w-full grid-cols-2 rounded-2xl border border-slate-200/70 bg-slate-100/90 p-1 sm:inline-flex sm:w-auto"
              >
                {days.map((day) => {
                  const avail = day.slots.filter((s) => s.status === 'AVAILABLE').length;
                  const isSelected = day.key === activeDay.key;
                  return (
                    <button
                      key={day.key}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setActiveKey(day.key)}
                      className={cn(
                        'relative flex items-center justify-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors duration-200 sm:justify-start sm:gap-2.5 sm:px-4 sm:py-2.5',
                        isSelected ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900',
                      )}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="home-avail-day-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                          className="absolute inset-0 rounded-xl bg-white shadow-sm"
                        />
                      )}
                      <div className="relative z-10 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <span className="font-display text-xs font-extrabold sm:text-sm">
                            {day.title}
                          </span>
                          <Badge
                            variant={avail > 0 ? 'default' : 'secondary'}
                            className={cn(
                              'h-5 px-1.5 text-[10px] sm:px-2 sm:text-[11px]',
                              isSelected && avail > 0 && 'bg-blue-600 text-white',
                            )}
                          >
                            {day.isOpen ? `${avail} kosong` : 'Tutup'}
                          </Badge>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-slate-500 sm:text-[11px]">
                          {day.dateLabel}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2">
                {(
                  [
                    { id: 'all', label: 'Semua Jam' },
                    { id: 'available', label: `Hanya Kosong (${stats.availableCount})` },
                    { id: 'peak', label: 'Tarif Malam' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={cn(
                      'truncate rounded-xl border px-2 py-2 text-center text-[11px] font-semibold transition-all sm:px-3.5 sm:py-1.5 sm:text-xs',
                      filter === tab.id
                        ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700',
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Availability Progress Meter */}
            {activeDay.isOpen && (
              <div className="mt-5 flex flex-col gap-3 rounded-2xl bg-slate-50/80 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-1 items-center gap-3">
                  <CalendarCheck2 className="h-5 w-5 shrink-0 text-blue-600" />
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">
                        {stats.availableCount} dari {stats.totalCount} slot aktif masih tersedia
                      </span>
                      <span className="font-mono font-bold text-blue-700">{stats.pct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-500"
                        style={{ width: `${stats.pct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                    Tersedia
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                    Ditahan
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                    Diblokir
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                    Terisi / Lewat
                  </span>
                </div>
              </div>
            )}

            {/* Slots Grid */}
            {!activeDay.isOpen ? (
              <div className="mt-6 rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                <p className="text-sm font-medium text-slate-700">
                  Lapangan tutup pada {activeDay.title.toLowerCase()} ({activeDay.dateLabel}).
                </p>
                {activeDay.key === 'today' && (
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-4"
                    onClick={() => setActiveKey('tomorrow')}
                  >
                    Cek Jadwal Besok
                  </Button>
                )}
              </div>
            ) : filteredSlots.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                <p className="text-sm font-medium text-slate-700">
                  Belum ada slot yang sesuai filter untuk {activeDay.title.toLowerCase()}.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {filter !== 'all' && (
                    <Button type="button" variant="outline" onClick={() => setFilter('all')}>
                      Tampilkan Semua Jam
                    </Button>
                  )}
                  {activeDay.key === 'today' && (
                    <Button type="button" onClick={() => setActiveKey('tomorrow')}>
                      Cek Slot Besok
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:mt-5 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-6">
                {filteredSlots.map((slot) => {
                  const isAvailable = slot.status === 'AVAILABLE';
                  const isHold = slot.status === 'HOLD';
                  const blackoutReason = extractBlackoutReason(slot.reason, slot.blackoutReason);
                  const isBlackout = Boolean(blackoutReason);
                  const statusText = isAvailable
                    ? 'Tersedia'
                    : isHold
                      ? 'Ditahan'
                      : isBlackout
                        ? 'Diblokir'
                        : slot.status === 'BOOKED'
                          ? 'Terisi'
                          : 'Lewat';

                  if (isAvailable) {
                    return (
                      <Link
                        key={slot.hour}
                        href={`/jadwal?tanggal=${activeDay.date}`}
                        className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-blue-200/90 border-l-4 border-l-emerald-500 bg-white p-3.5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-500 hover:shadow-md hover:shadow-blue-600/15"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-slate-900">
                            <Clock className="h-3 w-3 text-blue-600" />
                            {slot.label.slice(0, 5)}
                          </span>
                          {slot.isPeak && (
                            <span
                              title="Tarif Malam"
                              className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                            >
                              <Flame className="h-2.5 w-2.5" />
                              Malam
                            </span>
                          )}
                        </div>
                        <div className="mt-2.5">
                          <p className="font-display text-sm font-extrabold text-blue-700">
                            {slot.pricePerHour !== null ? formatIdr(slot.pricePerHour) : 'Tersedia'}
                          </p>
                          <p className="mt-0.5 flex items-center justify-between text-[11px] font-semibold text-emerald-700">
                            <span>{statusText}</span>
                            <ArrowRight className="h-3 w-3 opacity-60 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" />
                          </p>
                        </div>
                      </Link>
                    );
                  }

                  return (
                    <div
                      key={slot.hour}
                      aria-disabled="true"
                      className={cn(
                        'flex flex-col justify-between rounded-2xl border p-3.5 opacity-90',
                        isHold
                          ? 'border-amber-200 bg-amber-50/80 text-amber-900'
                          : isBlackout
                            ? 'border-rose-200 bg-rose-50/80 text-rose-900'
                            : 'border-slate-200 bg-slate-100/80 text-slate-500 opacity-80',
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-xs font-semibold">
                          {slot.label.slice(0, 5)}
                        </span>
                        {slot.isPeak && (
                          <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            Malam
                          </span>
                        )}
                      </div>
                      <div className="mt-2.5">
                        <p className="text-xs font-semibold line-through decoration-slate-400/70">
                          {slot.pricePerHour !== null ? formatIdr(slot.pricePerHour) : '-'}
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium">{statusText}</p>
                        {blackoutReason ? (
                          <p
                            title={blackoutReason}
                            className="mt-1 line-clamp-2 text-[10px] font-semibold leading-snug text-rose-700"
                          >
                            {blackoutReason}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}
