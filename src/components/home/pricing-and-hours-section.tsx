'use client';

import { useMemo } from 'react';
import { Clock, Flame, Sparkles, Tag } from 'lucide-react';
import { cn } from 'cn';
import { formatIdr } from '@/lib/format';
import { calculateMinimumDp } from '@/modules/booking/pricing';
import type { OperatingHourRecord, PricingRuleRecord } from '@/modules/venue/types';
import { Badge } from '@/components/ui/badge';
import { ScrollReveal, SpotlightCard } from './motion-primitives';

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function PricingAndHoursSection({
  pricingRules,
  operatingHours,
  todayDayOfWeek,
  dpMode,
  dpMinPercent,
  dpMinAmount,
}: {
  pricingRules: PricingRuleRecord[];
  operatingHours: OperatingHourRecord[];
  todayDayOfWeek: number;
  dpMode: 'PERCENT' | 'FIXED';
  dpMinPercent: number;
  dpMinAmount: number;
}) {
  const visibleRules = useMemo(() => {
    const weekdayRules = pricingRules.filter((r) => r.dayType === 'WEEKDAY');
    const sourceRules = weekdayRules.length > 0 ? weekdayRules : pricingRules;
    const seen = new Map<string, PricingRuleRecord>();
    for (const rule of sourceRules) {
      const key = `${rule.startTime}-${rule.endTime}-${rule.isPeak}`;
      if (!seen.has(key)) {
        seen.set(key, rule);
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [pricingRules]);

  return (
    <section className="container mx-auto px-4">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Daftar Tarif Resmi */}
        <ScrollReveal className="lg:col-span-7" delayMs={40}>
          <SpotlightCard className="flex h-full flex-col justify-between p-4 sm:p-7">
            <div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-700">
                    <Tag className="h-3.5 w-3.5" />
                    Tarif Transparan
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                    Daftar Harga Sewa Lapangan
                  </h2>
                  <p className="text-xs text-slate-600 sm:text-sm">
                    Harga berlaku sama setiap hari (Weekday, Weekend &amp; Tanggal Merah) —
                    dibedakan berdasarkan sesi Pagi, Sore, dan Malam.
                  </p>
                </div>

                <Badge
                  variant="secondary"
                  className="shrink-0 self-start border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800"
                >
                  Sama Setiap Hari
                </Badge>
              </div>

              <div className="mt-5 flex flex-col gap-3">
                {visibleRules.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                    Tarif sewa lapangan belum dikonfigurasi.
                  </p>
                ) : (
                  visibleRules.map((rule) => {
                    const minDp = calculateMinimumDp(rule.pricePerHour, {
                      mode: dpMode,
                      minPercent: dpMinPercent,
                      minAmount: dpMinAmount,
                    });
                    const badgeText = rule.isPeak ? 'Tarif Malam' : rule.label || 'Pagi / Siang';
                    const sessionTitle = rule.isPeak
                      ? rule.endTime.startsWith('23:')
                        ? 'Sesi Malam · Hingga Tutup'
                        : rule.label || 'Sesi Malam'
                      : rule.label
                        ? `Sesi ${rule.label}`
                        : 'Sesi Pagi / Siang';

                    return (
                      <div
                        key={rule.id}
                        style={rule.isPeak ? { backgroundColor: '#0a2472' } : undefined}
                        className={cn(
                          'relative overflow-hidden rounded-2xl border p-4 transition-all duration-200 hover:-translate-y-0.5 sm:px-5',
                          rule.isPeak
                            ? 'border-blue-400 bg-gradient-to-br from-[#0a2472] via-blue-700 to-blue-600 text-white shadow-lg shadow-blue-700/25'
                            : 'border-slate-200 bg-slate-50/80 text-slate-900 hover:border-blue-300 hover:bg-white hover:shadow-sm',
                        )}
                      >
                        <div className="relative z-10 flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center sm:gap-3">
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:justify-start sm:gap-2">
                              <span
                                className={cn(
                                  'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                                  rule.isPeak
                                    ? 'bg-white/20 text-white'
                                    : 'bg-blue-100 text-blue-800',
                                )}
                              >
                                {rule.isPeak ? (
                                  <Flame className="h-3 w-3 text-amber-300" />
                                ) : (
                                  <Sparkles className="h-3 w-3" />
                                )}
                                {badgeText}
                              </span>
                              <span
                                className={cn(
                                  'whitespace-nowrap font-mono text-[11px] font-semibold sm:text-xs',
                                  rule.isPeak ? 'text-blue-100' : 'text-slate-600',
                                )}
                              >
                                {rule.startTime.slice(0, 5)} – {rule.endTime.slice(0, 5)} WIB
                              </span>
                            </div>

                            <p
                              className={cn(
                                'text-sm font-semibold',
                                rule.isPeak ? 'text-blue-100' : 'text-slate-600',
                              )}
                            >
                              {sessionTitle}
                            </p>
                          </div>

                          <div
                            className={cn(
                              'flex flex-col gap-1.5 border-t pt-2.5 sm:block sm:shrink-0 sm:border-t-0 sm:pt-0 sm:text-right',
                              rule.isPeak ? 'border-white/20' : 'border-slate-200/80',
                            )}
                          >
                            <div className="flex items-baseline gap-1 sm:justify-end">
                              <span className="whitespace-nowrap text-xl font-black tracking-tight sm:text-2xl">
                                {formatIdr(rule.pricePerHour)}
                              </span>
                              <span
                                className={cn(
                                  'whitespace-nowrap text-xs font-medium',
                                  rule.isPeak ? 'text-blue-100' : 'text-slate-500',
                                )}
                              >
                                / jam
                              </span>
                            </div>

                            <p
                              className={cn(
                                'flex items-center justify-between gap-2 text-xs font-medium sm:mt-1 sm:block sm:whitespace-nowrap',
                                rule.isPeak ? 'text-blue-100' : 'text-slate-600',
                              )}
                            >
                              <span>Estimasi DP min:</span>{' '}
                              <span className="whitespace-nowrap font-bold">
                                {formatIdr(minDp)}
                              </span>
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-slate-500">
              Catatan: Tarif berlaku sama di hari kerja, akhir pekan, maupun tanggal merah. Jika
              sesi bermain melintasi batas jam tarif (Pagi, Sore, atau Malam), sistem menghitung
              tarif per jam secara proporsional. 1 booking gratis wasit &amp; minuman per karton.
            </p>
          </SpotlightCard>
        </ScrollReveal>

        {/* Jam Operasional Mingguan */}
        <ScrollReveal className="lg:col-span-5" delayMs={120}>
          <SpotlightCard className="h-full p-4 sm:p-7">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-700">
                  <Clock className="h-3.5 w-3.5" />
                  Jadwal Buka Venue
                </div>
                <h2 className="text-xl font-extrabold text-slate-900">Jam Operasional</h2>
              </div>
              <Badge variant="secondary" className="shrink-0 font-semibold">
                Setiap Hari
              </Badge>
            </div>

            <ul className="mt-5 space-y-2">
              {operatingHours.map((oh) => {
                const isToday = oh.dayOfWeek === todayDayOfWeek;
                return (
                  <li
                    key={oh.dayOfWeek}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition-colors sm:px-3.5 sm:text-sm',
                      isToday
                        ? 'border-blue-300 bg-blue-50/90 font-semibold text-blue-900'
                        : 'border-transparent bg-slate-50/70 text-slate-700 hover:border-slate-200',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          'h-2 w-2 shrink-0 rounded-full',
                          oh.isOpen ? (isToday ? 'bg-emerald-500' : 'bg-blue-400') : 'bg-slate-300',
                        )}
                      />
                      <span className="truncate">{DAY_NAMES[oh.dayOfWeek]}</span>
                      {isToday && (
                        <span className="shrink-0 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          Hari Ini
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 whitespace-nowrap font-mono text-[11px] font-semibold sm:text-xs">
                      {oh.isOpen
                        ? `${oh.openTime.slice(0, 5)} – ${oh.closeTime.slice(0, 5)} WIB`
                        : 'Tutup'}
                    </span>
                  </li>
                );
              })}
            </ul>

            <p className="mt-4 rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900">
              Booking terakhir mulai pukul <strong>22:00 WIB</strong> (durasi 2 jam hingga 24:00 WIB
              diperbolehkan).
            </p>
          </SpotlightCard>
        </ScrollReveal>
      </div>
    </section>
  );
}
