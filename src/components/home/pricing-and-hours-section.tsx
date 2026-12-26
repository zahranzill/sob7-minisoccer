'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight, Calendar, Clock, Flame, Sparkles, Tag } from 'lucide-react';
import { cn } from 'cn';
import { formatIdr, getOperatingHoursRangeInfo } from '@/lib/format';
import { calculateMinimumDp } from '@/modules/booking/pricing';
import type { OperatingHourRecord, PricingRuleRecord } from '@/modules/venue/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollReveal, SpotlightCard } from './motion-primitives';

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function PricingAndHoursSection({
  pricingRules,
  operatingHours,
  todayDayOfWeek,
  dpMode,
  dpMinPercent,
  dpMinAmount,
  dpNightMinAmount,
  showOperatingHours = true,
}: {
  pricingRules: PricingRuleRecord[];
  operatingHours: OperatingHourRecord[];
  todayDayOfWeek: number;
  dpMode: 'PERCENT' | 'FIXED';
  dpMinPercent: number;
  dpMinAmount: number;
  dpNightMinAmount?: number;
  showOperatingHours?: boolean;
}) {
  const sessionCards = useMemo(() => {
    const slotsMap = new Map<
      string,
      {
        startTime: string;
        endTime: string;
        isPeak: boolean;
        label: string | null;
        weekdayPrice: number | null;
        weekendPrice: number | null;
      }
    >();

    for (const rule of pricingRules) {
      if (rule.dayType === 'HOLIDAY') continue;
      const key = `${rule.startTime}-${rule.endTime}`;
      const existing = slotsMap.get(key) ?? {
        startTime: rule.startTime,
        endTime: rule.endTime,
        isPeak: rule.isPeak,
        label: rule.label,
        weekdayPrice: null,
        weekendPrice: null,
      };
      if (rule.dayType === 'WEEKDAY') {
        existing.weekdayPrice = rule.pricePerHour;
        existing.label = rule.label ?? existing.label;
        existing.isPeak = existing.isPeak || rule.isPeak;
      } else if (rule.dayType === 'WEEKEND') {
        existing.weekendPrice = rule.pricePerHour;
        existing.label = existing.label ?? rule.label;
        existing.isPeak = existing.isPeak || rule.isPeak;
      }
      slotsMap.set(key, existing);
    }

    return Array.from(slotsMap.values()).sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [pricingRules]);

  return (
    <section className="container mx-auto px-4">
      <div className={cn('grid gap-6', showOperatingHours ? 'lg:grid-cols-12' : 'grid-cols-1')}>
        {/* Daftar Tarif Resmi */}
        <ScrollReveal className={showOperatingHours ? 'lg:col-span-7' : 'w-full'} delayMs={40}>
          <SpotlightCard className="flex h-full flex-col justify-between p-4 sm:p-7">
            <div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-700">
                    <Tag className="h-3.5 w-3.5" />
                    Tarif Transparan
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                    Daftar Harga Sewa Lapangan
                  </h2>
                  <p className="text-xs text-slate-600 sm:text-sm">
                    Tarif dibedakan antara <strong>Weekday</strong> (Senin–Jumat) dan{' '}
                    <strong>Weekend &amp; Hari Libur</strong> (Sabtu–Minggu). DP dihitung per jam
                    dan berlaku sama di semua hari.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                  <Badge
                    variant="secondary"
                    className="shrink-0 border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800"
                  >
                    Weekday &amp; Weekend
                  </Badge>
                  {!showOperatingHours ? (
                    <Link href="/jadwal">
                      <Button
                        size="sm"
                        className="rounded-xl bg-blue-600 font-bold text-white shadow-sm hover:bg-blue-700"
                      >
                        <Calendar className="mr-1.5 h-3.5 w-3.5" />
                        Cek Jadwal &amp; Booking
                        <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  ) : null}
                </div>
              </div>

              <div
                className={cn(
                  'mt-4 sm:mt-5',
                  showOperatingHours
                    ? 'flex flex-col gap-3'
                    : 'grid gap-3 md:grid-cols-3 md:gap-4',
                )}
              >
                {sessionCards.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                    Tarif sewa lapangan belum dikonfigurasi.
                  </p>
                ) : (
                  sessionCards.map((session) => {
                    const startHourNum = Number(session.startTime.slice(0, 2));
                    const referencePrice = session.weekdayPrice ?? session.weekendPrice ?? 0;
                    const minDp = calculateMinimumDp(
                      referencePrice,
                      {
                        mode: dpMode,
                        minPercent: dpMinPercent,
                        minAmount: dpMinAmount,
                        nightMinAmount: dpNightMinAmount,
                      },
                      {
                        startHour: Number.isFinite(startHourNum) ? startHourNum : undefined,
                        hours: 1,
                      },
                    );
                    const isUntilClose =
                      session.endTime.startsWith('24:') || session.endTime.startsWith('23:');
                    const sessionCloseOrderLabel = isUntilClose
                      ? getOperatingHoursRangeInfo(session.startTime, session.endTime)
                          .closeOrderLabel
                      : null;
                    const badgeText = session.isPeak
                      ? 'Tarif Malam'
                      : session.label || 'Pagi / Siang';
                    const sessionTitle = session.isPeak
                      ? isUntilClose
                        ? 'Sesi Malam · Hingga Tutup'
                        : session.label || 'Sesi Malam'
                      : session.label
                        ? `Sesi ${session.label}`
                        : 'Sesi Pagi / Siang';

                    return (
                      <div
                        key={`${session.startTime}-${session.endTime}`}
                        style={session.isPeak ? { backgroundColor: '#0a2472' } : undefined}
                        className={cn(
                          'relative overflow-hidden rounded-2xl border p-4 transition-all duration-200 hover:-translate-y-0.5 sm:px-5',
                          session.isPeak
                            ? 'border-blue-400 bg-gradient-to-br from-[#0a2472] via-blue-700 to-blue-600 text-white shadow-lg shadow-blue-700/25'
                            : 'border-slate-200 bg-slate-50/80 text-slate-900 hover:border-blue-300 hover:bg-white hover:shadow-sm',
                        )}
                      >
                        <div
                          className={cn(
                            'relative z-10 flex flex-col justify-between gap-3',
                            showOperatingHours
                              ? 'sm:flex-row sm:items-center sm:gap-4'
                              : 'h-full',
                          )}
                        >
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:justify-start sm:gap-2">
                              <span
                                className={cn(
                                  'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                                  session.isPeak
                                    ? 'bg-white/20 text-white'
                                    : 'bg-blue-100 text-blue-800',
                                )}
                              >
                                {session.isPeak ? (
                                  <Flame className="h-3 w-3 text-amber-300" />
                                ) : (
                                  <Sparkles className="h-3 w-3" />
                                )}
                                {badgeText}
                              </span>
                              <span
                                className={cn(
                                  'whitespace-nowrap font-mono text-[11px] font-semibold sm:text-xs',
                                  session.isPeak ? 'text-blue-100' : 'text-slate-600',
                                )}
                              >
                                {isUntilClose && sessionCloseOrderLabel
                                  ? `Mulai ${session.startTime.slice(0, 5)} WIB (Close Order ${sessionCloseOrderLabel})`
                                  : `${session.startTime.slice(0, 5)} – ${session.endTime.slice(0, 5)} WIB`}
                              </span>
                            </div>

                            <p
                              className={cn(
                                'text-sm font-semibold',
                                session.isPeak ? 'text-blue-100' : 'text-slate-600',
                              )}
                            >
                              {sessionTitle}
                            </p>

                            <p
                              className={cn(
                                'text-xs font-medium',
                                session.isPeak ? 'text-sky-200' : 'text-emerald-700',
                              )}
                            >
                              DP Per Jam (Weekday &amp; Weekend):{' '}
                              <span className="font-bold">{formatIdr(minDp)}/jam</span>
                            </p>
                          </div>

                          <div
                            className={cn(
                              'grid grid-cols-2 gap-2.5 border-t pt-2.5',
                              showOperatingHours
                                ? 'sm:flex sm:shrink-0 sm:items-center sm:gap-4 sm:border-t-0 sm:pt-0'
                                : '',
                              session.isPeak ? 'border-white/20' : 'border-slate-200/80',
                            )}
                          >
                            {session.weekdayPrice !== null ? (
                              <div
                                className={cn(
                                  'rounded-xl px-3 py-1.5 sm:text-right',
                                  session.isPeak
                                    ? 'bg-white/10'
                                    : 'border border-slate-200 bg-white',
                                )}
                              >
                                <p
                                  className={cn(
                                    'text-[10px] font-bold uppercase tracking-wider',
                                    session.isPeak ? 'text-blue-200' : 'text-slate-500',
                                  )}
                                >
                                  Weekday
                                </p>
                                <p className="whitespace-nowrap text-base font-black tracking-tight sm:text-lg">
                                  {formatIdr(session.weekdayPrice)}
                                  <span
                                    className={cn(
                                      'ml-0.5 text-[11px] font-medium',
                                      session.isPeak ? 'text-blue-100' : 'text-slate-500',
                                    )}
                                  >
                                    /jam
                                  </span>
                                </p>
                              </div>
                            ) : null}

                            {session.weekendPrice !== null ? (
                              <div
                                className={cn(
                                  'rounded-xl px-3 py-1.5 sm:text-right',
                                  session.isPeak
                                    ? 'border border-amber-300/35 bg-amber-400/15'
                                    : 'border border-blue-200 bg-blue-50/70',
                                )}
                              >
                                <p
                                  className={cn(
                                    'text-[10px] font-bold uppercase tracking-wider',
                                    session.isPeak ? 'text-amber-200' : 'text-blue-700',
                                  )}
                                >
                                  Weekend / Libur
                                </p>
                                <p className="whitespace-nowrap text-base font-black tracking-tight sm:text-lg">
                                  {formatIdr(session.weekendPrice)}
                                  <span
                                    className={cn(
                                      'ml-0.5 text-[11px] font-medium',
                                      session.isPeak ? 'text-blue-100' : 'text-slate-500',
                                    )}
                                  >
                                    /jam
                                  </span>
                                </p>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-slate-500">
              Catatan: Tidak ada minimal DP persenan — DP dihitung per jam sebesar{' '}
              {formatIdr(dpMinAmount)}/jam (jam 07:00–17:00) dan{' '}
              {formatIdr(dpNightMinAmount ?? dpMinAmount)}/jam (jam 17:00–23:00, tutup 00:00) untuk
              Weekday maupun Weekend. Booking 2 jam atau lebih otomatis menjumlahkan DP tiap jamnya.
              Maksimal durasi pemesanan adalah 3 jam berurutan, sudah termasuk free wasit &amp;
              minuman 1 karton per booking.
            </p>
          </SpotlightCard>
        </ScrollReveal>

        {/* Jam Operasional Mingguan */}
        {showOperatingHours ? (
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
                            oh.isOpen
                              ? isToday
                                ? 'bg-emerald-500'
                                : 'bg-blue-400'
                              : 'bg-slate-300',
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
                          ? getOperatingHoursRangeInfo(oh.openTime, oh.closeTime).fullLabel
                          : 'Tutup'}
                      </span>
                    </li>
                  );
                })}
              </ul>

              <p className="mt-4 rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900">
                Jam operasional <strong>07:00 – 23:00 WIB (Close Order)</strong>. Slot bermain
                terakhir dimulai pukul <strong>23:00 – 00:00 WIB</strong>.
              </p>
            </SpotlightCard>
          </ScrollReveal>
        ) : null}
      </div>
    </section>
  );
}
