'use client';

import { useActionState, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Banknote,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Landmark,
  Lock,
  Moon,
  Phone,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Sunrise,
  User,
  UserCheck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { addIsoDays, formatClockRange, formatIdr, formatJakartaDate } from '@/lib/format';
import { createWalkinBookingAction, type AdminActionState } from '@/modules/admin/actions';
import { calculateMinimumDp } from '@/modules/booking/pricing';
import type { DayScheduleResponse } from '@/modules/booking/schedule';
import { DEFAULT_OWNER_BANK_ACCOUNT } from '@/modules/venue/types';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { QrisDynamicCard } from '@/components/payment/qris-dynamic-card';

interface LookupCustomer {
  id: string;
  name: string;
  phone: string;
}

export interface WalkinBankAccountInfo {
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
}

function formatReadableDateLabel(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  return formatJakartaDate(`${isoDate}T12:00:00+07:00`);
}

export function WalkinBookingForm({
  initialDate,
  initialHour,
  initialSchedule,
  todayDate,
  ownerBankAccount,
}: {
  initialDate: string;
  initialHour: number | null;
  initialSchedule: DayScheduleResponse;
  todayDate?: string;
  ownerBankAccount?: WalkinBankAccountInfo;
}) {
  const baseTodayDate = todayDate ?? initialDate;
  const tomorrowDate = useMemo(() => addIsoDays(baseTodayDate, 1), [baseTodayDate]);
  const dayAfterTomorrowDate = useMemo(() => addIsoDays(baseTodayDate, 2), [baseTodayDate]);
  const resolvedBank = ownerBankAccount ?? {
    bankName: DEFAULT_OWNER_BANK_ACCOUNT.bankName,
    bankAccountNumber: DEFAULT_OWNER_BANK_ACCOUNT.accountNumber,
    bankAccountHolder: DEFAULT_OWNER_BANK_ACCOUNT.accountHolder,
  };

  const [date, setDate] = useState(initialDate);
  const [selectedHours, setSelectedHours] = useState<number[]>(
    initialHour !== null ? [initialHour] : [],
  );
  const [lateNightHours, setLateNightHours] = useState<1 | 2 | 3>(1);
  const [durationWarning, setDurationWarning] = useState<string | null>(null);
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    searched: boolean;
    customer: LookupCustomer | null;
    error: string | null;
  }>({ searched: false, customer: null, error: null });
  const [lookingUp, setLookingUp] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'transfer' | 'qris' | ''>('');
  const [paymentChoice, setPaymentChoice] = useState<'FULL' | 'DP'>('FULL');
  const [customDp, setCustomDp] = useState('');

  const [state, formAction, isPending] = useActionState<AdminActionState | undefined, FormData>(
    createWalkinBookingAction,
    undefined,
  );

  const { data: schedule, isFetching } = useQuery<DayScheduleResponse>({
    queryKey: ['admin-walkin-schedule', date],
    queryFn: async () => {
      const res = await fetch(`/api/schedule?date=${encodeURIComponent(date)}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error('Gagal memuat jadwal');
      }
      return (await res.json()) as DayScheduleResponse;
    },
    initialData: date === initialDate ? initialSchedule : undefined,
  });

  const sortedHours = useMemo(() => [...selectedHours].sort((a, b) => a - b), [selectedHours]);
  const maxBookingHours = schedule?.maxBookingHours ?? 3;
  const isLateNight22Selected =
    sortedHours.length === 1 &&
    sortedHours[0] === 22 &&
    maxBookingHours >= 2 &&
    Boolean(schedule?.lateNightExtension);
  const lateNightExtension = schedule?.lateNightExtension;
  const canBookLate2 = Boolean(lateNightExtension?.available) && maxBookingHours >= 2;
  const canBookLate3 =
    canBookLate2 && Boolean(lateNightExtension?.thirdHourAvailable) && maxBookingHours >= 3;
  const effectiveLateNightHours: 1 | 2 | 3 = !isLateNight22Selected
    ? 1
    : lateNightHours === 3 && canBookLate3
      ? 3
      : lateNightHours >= 2 && canBookLate2
        ? 2
        : 1;

  const selectedSlotItems = useMemo(() => {
    if (!schedule) return [];
    const base = sortedHours.map((hour) => {
      const slot = schedule.slots.find((s) => s.hour === hour);
      return {
        hour,
        label:
          slot?.label ??
          `${String(hour).padStart(2, '0')}:00–${String(hour + 1).padStart(2, '0')}:00`,
        pricePerHour: slot?.pricePerHour ?? 0,
      };
    });
    if (
      effectiveLateNightHours >= 2 &&
      lateNightExtension?.pricePerHour !== null &&
      lateNightExtension
    ) {
      base.push({
        hour: 23,
        label: '23:00–24:00 (Tambahan Malam)',
        pricePerHour: lateNightExtension.pricePerHour ?? 0,
      });
    }
    if (
      effectiveLateNightHours === 3 &&
      lateNightExtension?.thirdHourPricePerHour !== null &&
      lateNightExtension?.thirdHourPricePerHour !== undefined
    ) {
      base.push({
        hour: 24,
        label: '00:00–01:00 (Tambahan Dini Hari)',
        pricePerHour: lateNightExtension.thirdHourPricePerHour,
      });
    }
    return base;
  }, [schedule, sortedHours, effectiveLateNightHours, lateNightExtension]);

  const totalAmount = useMemo(
    () => selectedSlotItems.reduce((acc, item) => acc + item.pricePerHour, 0),
    [selectedSlotItems],
  );

  const minDpAmount = useMemo(() => {
    if (!schedule || totalAmount <= 0) return 0;
    return calculateMinimumDp(
      totalAmount,
      {
        mode: schedule.dpMode,
        minPercent: schedule.dpMinPercent,
        minAmount: schedule.dpMinAmount,
        nightMinAmount: schedule.dpNightMinAmount,
      },
      { selectedHours: selectedSlotItems.map((s) => s.hour) },
    );
  }, [schedule, totalAmount, selectedSlotItems]);

  const halfAmount = useMemo(
    () => (totalAmount > 0 ? Math.round(totalAmount / 2 / 1000) * 1000 : 0),
    [totalAmount],
  );

  const slotStats = useMemo(() => {
    if (!schedule) return { available: 0, unavailable: 0 };
    let available = 0;
    let unavailable = 0;
    for (const s of schedule.slots) {
      if (s.status === 'AVAILABLE') available += 1;
      else unavailable += 1;
    }
    return { available, unavailable };
  }, [schedule]);

  async function handleLookupPhone() {
    if (!customerPhone.trim()) return;
    setLookingUp(true);
    try {
      const res = await fetch(
        `/api/admin/customers/lookup?phone=${encodeURIComponent(customerPhone.trim())}`,
      );
      const json = (await res.json()) as { customer?: LookupCustomer | null; error?: string };
      if (!res.ok) {
        setLookupResult({
          searched: true,
          customer: null,
          error: json.error ?? 'Gagal memeriksa nomor HP.',
        });
        return;
      }
      if (json.customer) {
        setCustomerName(json.customer.name);
        setCustomerPhone(json.customer.phone);
        setLookupResult({ searched: true, customer: json.customer, error: null });
      } else {
        setLookupResult({ searched: true, customer: null, error: null });
      }
    } catch {
      setLookupResult({
        searched: true,
        customer: null,
        error: 'Kesalahan jaringan saat mencari pelanggan.',
      });
    } finally {
      setLookingUp(false);
    }
  }

  function handleDateChange(nextDate: string) {
    setDate(nextDate);
    setSelectedHours([]);
    setLateNightHours(1);
    setCustomDp('');
    setDurationWarning(null);
  }

  function handleToggleHour(hour: number) {
    setLateNightHours(1);
    setCustomDp('');
    setDurationWarning(null);
    setSelectedHours((prev) => {
      if (prev.includes(hour)) {
        return prev.filter((h) => h !== hour);
      }
      if (prev.length === 0) {
        return [hour];
      }
      const next = [...prev, hour].sort((a, b) => a - b);
      for (let i = 1; i < next.length; i += 1) {
        if (next[i]! !== next[i - 1]! + 1) {
          return [hour];
        }
      }
      if (next.length > maxBookingHours) {
        setDurationWarning(`Maksimal durasi booking adalah ${maxBookingHours} jam per transaksi.`);
        return prev;
      }
      return next;
    });
  }

  const startHour = sortedHours[0] ?? '';
  const hoursCount = isLateNight22Selected ? effectiveLateNightHours : sortedHours.length;
  const effectivePayNow =
    paymentChoice === 'FULL' ? totalAmount : Number(customDp || minDpAmount || 0);
  const remainingBalance =
    paymentChoice === 'DP' && totalAmount > effectivePayNow
      ? Math.max(0, totalAmount - effectivePayNow)
      : 0;

  const isCustomerStepReady = customerPhone.trim().length >= 8 && customerName.trim().length >= 2;
  const isScheduleStepReady = hoursCount > 0;
  const isPaymentStepReady = paymentMethod !== '' && (hoursCount === 0 || effectivePayNow > 0);
  const readableDate = formatReadableDateLabel(date);

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="startHour" value={startHour} />
      <input type="hidden" name="hours" value={hoursCount} />
      <input type="hidden" name="paymentChoice" value={paymentChoice} />
      <input type="hidden" name="paymentMethod" value={paymentMethod} />

      {/* Progress Indikator 3 Langkah */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          {
            step: 1,
            title: '1. Data Pelanggan',
            subtitle: isCustomerStepReady ? customerName.trim() : 'Isi nomor HP & nama tim',
            ready: isCustomerStepReady,
            icon: User,
            accent: 'border-t-blue-600',
          },
          {
            step: 2,
            title: '2. Tanggal & Jam Main',
            subtitle: isScheduleStepReady
              ? `${formatClockRange(Number(startHour), hoursCount, '–')} (${hoursCount} jam)`
              : `Pilih slot ${readableDate}`,
            ready: isScheduleStepReady,
            icon: CalendarDays,
            accent: 'border-t-emerald-600',
          },
          {
            step: 3,
            title: '3. Metode & Pembayaran',
            subtitle:
              paymentMethod === 'cash'
                ? `Tunai · ${paymentChoice === 'FULL' ? 'Lunas' : 'DP'}`
                : paymentMethod === 'transfer'
                  ? `Transfer Bank · ${paymentChoice === 'FULL' ? 'Lunas' : 'DP'}`
                  : paymentMethod === 'qris'
                    ? `QRIS · ${paymentChoice === 'FULL' ? 'Lunas' : 'DP'}`
                    : 'Pilih Tunai, Transfer, atau QRIS',
            ready: isPaymentStepReady,
            icon: Wallet,
            accent: 'border-t-indigo-600',
          },
        ].map((item) => {
          const StepIcon = item.icon;
          return (
            <div
              key={item.step}
              className={cn(
                'flex items-center justify-between gap-3 rounded-2xl border border-t-4 px-4 py-3 shadow-xs transition-all',
                item.ready
                  ? 'border-emerald-200 border-t-emerald-500 bg-gradient-to-r from-emerald-50/90 to-white'
                  : cn('border-slate-200 bg-white', item.accent),
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={cn(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold shadow-2xs',
                    item.ready ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white',
                  )}
                >
                  {item.ready ? <Check className="size-4" /> : <StepIcon className="size-4" />}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900">{item.title}</p>
                  <p className="truncate text-[11px] font-medium text-slate-600">{item.subtitle}</p>
                </div>
              </div>
              <span
                className={cn(
                  'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold',
                  item.ready
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-500',
                )}
              >
                {item.ready ? 'Siap' : 'Isi'}
              </span>
            </div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          {state?.error && !state.ok ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-600" />
              <div className="space-y-1.5">
                <p className="font-bold">{state.error}</p>
                {state.suggestions && state.suggestions.length > 0 ? (
                  <ul className="list-disc pl-4 text-xs text-red-700">
                    {state.suggestions.map((s) => (
                      <li key={`${s.date}-${s.startHour}`}>
                        Saran slot tersedia: {s.date} · {s.label} ({formatIdr(s.totalAmount)})
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Langkah 1: Data Pelanggan */}
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="overflow-hidden rounded-2xl border border-blue-200/80 border-t-4 border-t-blue-600 bg-white shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 bg-gradient-to-r from-blue-50/80 via-sky-50/40 to-white px-5 py-3.5 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-xs font-extrabold text-white shadow-xs">
                  1
                </span>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Data Pelanggan
                  </h2>
                  <p className="text-xs text-slate-600">
                    Masukkan nomor HP dan klik Cari untuk cek akun terdaftar, atau isi langsung bagi
                    tamu baru.
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  'rounded-full text-[11px] font-bold',
                  isCustomerStepReady
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-blue-200 bg-white text-blue-700',
                )}
              >
                {isCustomerStepReady ? 'Lengkap' : 'Wajib Diisi'}
              </Badge>
            </div>

            <div className="space-y-4 p-5 sm:p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="walkinPhone">Nomor HP Pelanggan *</FieldLabel>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Phone className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                      <Input
                        id="walkinPhone"
                        name="customerPhone"
                        required
                        placeholder="0812... atau +62812..."
                        value={customerPhone}
                        className="pl-9"
                        onChange={(e) => {
                          setCustomerPhone(e.target.value);
                          if (lookupResult.searched) {
                            setLookupResult({ searched: false, customer: null, error: null });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleLookupPhone();
                          }
                        }}
                      />
                    </div>
                    <Button
                      type="button"
                      onClick={handleLookupPhone}
                      disabled={lookingUp || !customerPhone.trim()}
                      className="shrink-0 rounded-lg bg-blue-600 font-bold text-white shadow-xs hover:bg-blue-700"
                    >
                      <Search className="mr-1.5 size-4" />
                      {lookingUp ? 'Mencari...' : 'Cari'}
                    </Button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Tekan Cari atau Enter untuk otomatis mengisi nama jika sudah pernah daftar.
                  </p>
                  {state?.fieldErrors?.customerPhone?.[0] ? (
                    <FieldError>{state.fieldErrors.customerPhone[0]}</FieldError>
                  ) : null}
                </Field>

                <Field>
                  <FieldLabel htmlFor="walkinName">Nama Pelanggan / Tim *</FieldLabel>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      id="walkinName"
                      name="customerName"
                      required
                      minLength={2}
                      placeholder="Contoh: Garuda FC atau Budi Santoso"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Nama akan tercetak di kode booking dan daftar check-in lapangan.
                  </p>
                  {state?.fieldErrors?.customerName?.[0] ? (
                    <FieldError>{state.fieldErrors.customerName[0]}</FieldError>
                  ) : null}
                </Field>
              </div>

              {lookupResult.error ? (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{lookupResult.error}</span>
                </div>
              ) : lookupResult.searched ? (
                lookupResult.customer ? (
                  <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
                    <UserCheck className="size-4 shrink-0 text-emerald-600" />
                    <span>
                      Akun terdaftar ditemukan: <strong>{lookupResult.customer.name}</strong> (
                      {lookupResult.customer.phone}). Pesanan otomatis ditautkan ke akun pelanggan.
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                    <UserPlus className="size-4 shrink-0 text-slate-500" />
                    <span>
                      Nomor belum terdaftar di aplikasi — pesanan dicatat sebagai{' '}
                      <strong className="text-slate-800">tamu langsung (walk-in)</strong> memakai
                      nama dan nomor HP di atas.
                    </span>
                  </div>
                )
              ) : null}
            </div>
          </motion.section>

          {/* Langkah 2: Tanggal & Jam Main */}
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="overflow-hidden rounded-2xl border border-emerald-200/80 border-t-4 border-t-emerald-600 bg-white shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 bg-gradient-to-r from-emerald-50/75 via-teal-50/35 to-white px-5 py-3.5 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-xs font-extrabold text-white shadow-xs">
                  2
                </span>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Pilih Tanggal &amp; Jam Bermain
                  </h2>
                  <p className="text-xs text-slate-600">
                    Pilih minimal 1 jam hingga {maxBookingHours} jam bersebelahan per transaksi.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl border border-emerald-200 bg-white p-1 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => handleDateChange(baseTodayDate)}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-xs font-bold transition-colors',
                      date === baseTodayDate
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:bg-emerald-50',
                    )}
                  >
                    Hari Ini
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDateChange(tomorrowDate)}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-xs font-bold transition-colors',
                      date === tomorrowDate
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:bg-emerald-50',
                    )}
                  >
                    Besok
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDateChange(dayAfterTomorrowDate)}
                    className={cn(
                      'rounded-lg px-2.5 py-1 text-xs font-bold transition-colors',
                      date === dayAfterTomorrowDate
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:bg-emerald-50',
                    )}
                  >
                    Lusa
                  </button>
                </div>
                <Input
                  type="date"
                  aria-label="Tanggal bermain"
                  value={date}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-auto rounded-xl border-emerald-200 bg-white font-mono text-xs font-bold"
                />
              </div>
            </div>

            <div className="space-y-4 p-5 sm:p-6">
              {/* Bar Status Ketersediaan & Legenda */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/90 px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <CalendarDays className="size-4 text-emerald-600" />
                  <span className="font-extrabold text-slate-900">{readableDate}</span>
                  {schedule?.isOpen ? (
                    <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                      {slotStats.available} Slot Kosong
                    </Badge>
                  ) : null}
                  {schedule?.isOpen && slotStats.unavailable > 0 ? (
                    <Badge variant="outline" className="border-slate-300 bg-white text-slate-600">
                      {slotStats.unavailable} Terisi / Tutup
                    </Badge>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-sm border border-emerald-400 border-l-4 border-l-emerald-500 bg-white" />
                    Tersedia
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-sm bg-blue-600" />
                    Dipilih
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-sm bg-slate-200" />
                    Terisi / Lewat
                  </span>
                </div>
              </div>

              {durationWarning ? (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800"
                >
                  <AlertCircle className="size-4 shrink-0 text-amber-600" />
                  <span>{durationWarning}</span>
                </div>
              ) : null}

              {isFetching && !schedule ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-20 animate-pulse rounded-xl border border-slate-200 bg-slate-100"
                    />
                  ))}
                </div>
              ) : !schedule?.isOpen ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
                  Lapangan tutup atau tidak beroperasi pada tanggal{' '}
                  <strong className="text-slate-700">{readableDate}</strong>.
                </div>
              ) : (
                (() => {
                  const sessions = [
                    {
                      id: 'pagi',
                      title: 'Sesi Pagi (06:00 – 11:00)',
                      icon: Sunrise,
                      iconClass: 'bg-amber-50 text-amber-600',
                      slots: schedule.slots.filter((s) => s.hour < 12),
                    },
                    {
                      id: 'siang',
                      title: 'Sesi Siang & Sore (12:00 – 17:00)',
                      icon: Sun,
                      iconClass: 'bg-sky-50 text-sky-600',
                      slots: schedule.slots.filter((s) => s.hour >= 12 && s.hour < 18),
                    },
                    {
                      id: 'malam',
                      title: 'Sesi Malam / Lampu (18:00 – 00:00)',
                      icon: Moon,
                      iconClass: 'bg-indigo-50 text-indigo-700',
                      slots: schedule.slots.filter((s) => s.hour >= 18),
                    },
                  ].filter((g) => g.slots.length > 0);

                  return (
                    <div className="space-y-4">
                      {sessions.map((session) => {
                        const SessionIcon = session.icon;
                        const availInSession = session.slots.filter(
                          (s) => s.status === 'AVAILABLE',
                        ).length;
                        return (
                          <div key={session.id} className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                              <div className="flex items-center gap-2">
                                <span
                                  className={cn(
                                    'flex size-6 items-center justify-center rounded-lg',
                                    session.iconClass,
                                  )}
                                >
                                  <SessionIcon className="size-3.5" />
                                </span>
                                <h3 className="text-xs font-extrabold text-slate-800">
                                  {session.title}
                                </h3>
                              </div>
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                {availInSession}/{session.slots.length} kosong
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                              {session.slots.map((slot) => {
                                const isSelected = selectedHours.includes(slot.hour);
                                const isAvailable = slot.status === 'AVAILABLE';
                                const isEveningSlot = slot.hour >= 18;
                                return (
                                  <button
                                    key={slot.hour}
                                    type="button"
                                    disabled={!isAvailable}
                                    onClick={() => handleToggleHour(slot.hour)}
                                    className={cn(
                                      'group relative flex flex-col justify-between rounded-xl border border-l-4 p-3 text-left transition-all',
                                      isSelected
                                        ? 'border-blue-600 border-l-blue-900 bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-md shadow-blue-600/25 ring-2 ring-blue-300/60'
                                        : isAvailable
                                          ? 'border-emerald-200 border-l-emerald-500 bg-white text-slate-900 shadow-2xs hover:border-blue-400 hover:border-l-blue-600 hover:bg-blue-50/60 hover:shadow-xs'
                                          : 'cursor-not-allowed border-slate-200/80 border-l-slate-300 bg-slate-100/85 text-slate-400',
                                    )}
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span
                                        className={cn(
                                          'font-mono text-xs font-extrabold sm:text-[13px]',
                                          isSelected
                                            ? 'text-white'
                                            : isAvailable
                                              ? 'text-slate-900'
                                              : 'text-slate-400',
                                        )}
                                      >
                                        {slot.label}
                                      </span>

                                      {isSelected ? (
                                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/25 text-white">
                                          <Check className="size-3" />
                                        </span>
                                      ) : isAvailable ? (
                                        <span
                                          className={cn(
                                            'rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                                            isEveningSlot
                                              ? 'bg-indigo-100 text-indigo-700'
                                              : 'bg-emerald-100 text-emerald-700',
                                          )}
                                        >
                                          {isEveningSlot ? 'Malam' : 'Siang'}
                                        </span>
                                      ) : (
                                        <Lock className="size-3.5 text-slate-400" />
                                      )}
                                    </div>

                                    <p
                                      className={cn(
                                        'mt-2 text-xs font-extrabold',
                                        isSelected
                                          ? 'text-blue-50'
                                          : isAvailable
                                            ? 'text-emerald-800 group-hover:text-blue-700'
                                            : 'font-medium text-slate-400',
                                      )}
                                    >
                                      {isAvailable
                                        ? slot.pricePerHour
                                          ? formatIdr(slot.pricePerHour)
                                          : 'Tersedia'
                                        : (slot.reason ?? 'Tidak tersedia')}
                                    </p>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()
              )}

              {/* Banner Jadwal Terpilih */}
              {sortedHours.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-blue-950">
                    <CheckCircle2 className="size-4 shrink-0 text-blue-600" />
                    <span>
                      Terpilih{' '}
                      <strong>
                        {formatClockRange(Number(startHour), hoursCount, '–')} WIB ({hoursCount}{' '}
                        jam)
                      </strong>
                      {sortedHours.length < maxBookingHours && !isLateNight22Selected
                        ? ` · Klik jam bersebelahan lagi jika ingin menambah durasi (maks ${maxBookingHours} jam).`
                        : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedHours([]);
                      setLateNightHours(1);
                      setDurationWarning(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-bold text-slate-600 shadow-2xs ring-1 ring-slate-200 hover:bg-slate-50 hover:text-slate-900"
                  >
                    <RotateCcw className="size-3" />
                    Reset Jam
                  </button>
                </div>
              ) : null}

              {isLateNight22Selected ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 text-xs">
                  <div className="flex items-start gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                      <Moon className="size-4" />
                    </span>
                    <div>
                      <p className="font-extrabold text-indigo-950">
                        Sesi Malam Khusus (Mulai 22:00 WIB)
                      </p>
                      <p className="text-indigo-800/80">
                        Close order pukul 22:00 WIB. Booking mulai 22:00 dapat dipilih 1 jam (s.d.
                        23:00)
                        {maxBookingHours >= 3
                          ? ', 2 jam (s.d. 24:00), atau 3 jam (s.d. 01:00 WIB)'
                          : ' atau 2 jam hingga 24:00 WIB'}
                        .
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={effectiveLateNightHours === 1 ? 'default' : 'outline'}
                      onClick={() => {
                        setLateNightHours(1);
                        setCustomDp('');
                      }}
                      className="rounded-lg text-xs"
                    >
                      1 Jam (22:00–23:00)
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={effectiveLateNightHours === 2 ? 'default' : 'outline'}
                      disabled={!canBookLate2}
                      onClick={() => {
                        setLateNightHours(2);
                        setCustomDp('');
                      }}
                      className="rounded-lg text-xs"
                    >
                      {canBookLate2 && lateNightExtension?.pricePerHour !== null
                        ? `2 Jam (22:00–24:00) · +${formatIdr(lateNightExtension!.pricePerHour!)}`
                        : `2 Jam s.d. 24:00 (${lateNightExtension?.reason ?? 'Penuh'})`}
                    </Button>
                    {maxBookingHours >= 3 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={effectiveLateNightHours === 3 ? 'default' : 'outline'}
                        disabled={!canBookLate3}
                        onClick={() => {
                          setLateNightHours(3);
                          setCustomDp('');
                        }}
                        className="rounded-lg text-xs"
                      >
                        {canBookLate3 &&
                        lateNightExtension?.pricePerHour != null &&
                        lateNightExtension?.thirdHourPricePerHour != null
                          ? `3 Jam (22:00–01:00) · +${formatIdr(
                              lateNightExtension.pricePerHour +
                                lateNightExtension.thirdHourPricePerHour,
                            )}`
                          : `3 Jam s.d. 01:00 (${lateNightExtension?.thirdHourReason ?? 'Penuh'})`}
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          </motion.section>

          {/* Langkah 3: Metode & Skema Pembayaran */}
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="overflow-hidden rounded-2xl border border-indigo-200/80 border-t-4 border-t-indigo-600 bg-white shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 bg-gradient-to-r from-indigo-50/75 via-blue-50/40 to-white px-5 py-3.5 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-xs font-extrabold text-white shadow-xs">
                  3
                </span>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Metode &amp; Skema Pembayaran
                  </h2>
                  <p className="text-xs text-slate-600">
                    Pilih cara bayar yang diterima kasir (Tunai, Transfer Rekening Owner, atau QRIS)
                    serta skema Lunas atau DP.
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  'rounded-full text-[11px] font-bold',
                  paymentMethod !== ''
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border-amber-300 bg-amber-50 text-amber-800',
                )}
              >
                {paymentMethod === 'cash'
                  ? 'Tunai Dipilih'
                  : paymentMethod === 'transfer'
                    ? 'Transfer Dipilih'
                    : paymentMethod === 'qris'
                      ? 'QRIS Dipilih'
                      : 'Pilih Metode'}
              </Badge>
            </div>

            <div className="space-y-5 p-6">
              <div className="space-y-2.5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  1. Pilih Metode Pembayaran *
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={cn(
                      'flex items-start gap-3.5 rounded-2xl border-2 p-4 text-left transition-all',
                      paymentMethod === 'cash'
                        ? 'border-emerald-600 bg-emerald-50/80 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/20',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                        paymentMethod === 'cash'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-600',
                      )}
                    >
                      <Banknote className="size-5" />
                    </span>
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-extrabold text-slate-900">Tunai di Kasir</p>
                        {paymentMethod === 'cash' ? (
                          <CheckCircle2 className="size-4 text-emerald-600" />
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Pelanggan menyerahkan uang tunai fisik langsung ke kasir loket.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('transfer')}
                    className={cn(
                      'flex items-start gap-3.5 rounded-2xl border-2 p-4 text-left transition-all',
                      paymentMethod === 'transfer'
                        ? 'border-blue-600 bg-blue-50/80 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/20',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                        paymentMethod === 'transfer'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-600',
                      )}
                    >
                      <Landmark className="size-5" />
                    </span>
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-extrabold text-slate-900">
                          Transfer Bank Manual (Rekening Owner)
                        </p>
                        {paymentMethod === 'transfer' ? (
                          <CheckCircle2 className="size-4 text-blue-600" />
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Pelanggan transfer ke rekening Owner di tempat dan kasir memverifikasi
                        mutasi.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('qris')}
                    className={cn(
                      'flex items-start gap-3.5 rounded-2xl border-2 p-4 text-left transition-all',
                      paymentMethod === 'qris'
                        ? 'border-indigo-600 bg-indigo-50/80 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/20',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                        paymentMethod === 'qris'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600',
                      )}
                    >
                      <QrCode className="size-5" />
                    </span>
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-extrabold text-slate-900">
                          QRIS (Nominal Otomatis)
                        </p>
                        {paymentMethod === 'qris' ? (
                          <CheckCircle2 className="size-4 text-indigo-600" />
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Tampilkan atau unduh QRIS dengan nominal otomatis sesuai tagihan pelanggan.
                      </p>
                    </div>
                  </button>
                </div>

                {paymentMethod === 'transfer' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-bold uppercase tracking-wider text-blue-800">
                        Rekening Tujuan Transfer Owner
                      </p>
                      <p className="text-slate-700">
                        Bank <strong className="text-slate-900">{resolvedBank.bankName}</strong> ·
                        No. Rek{' '}
                        <strong className="font-mono text-sm text-blue-900">
                          {resolvedBank.bankAccountNumber}
                        </strong>{' '}
                        · a.n.{' '}
                        <strong className="text-slate-900">{resolvedBank.bankAccountHolder}</strong>
                      </p>
                    </div>
                    <Badge className="bg-blue-600 text-white hover:bg-blue-600">
                      Cek Mutasi Sebelum Simpan
                    </Badge>
                  </div>
                ) : paymentMethod === 'qris' ? (
                  <QrisDynamicCard
                    amount={effectivePayNow}
                    customerName={customerName.trim() || undefined}
                    paymentLabel={
                      paymentChoice === 'FULL' ? 'QRIS Tagihan Lunas' : 'QRIS Tagihan DP'
                    }
                    scheduleSummary={
                      hoursCount > 0
                        ? `${readableDate} · ${formatClockRange(Number(startHour), hoursCount, '–')} WIB`
                        : undefined
                    }
                    showDownload
                    helperText="Pelanggan dapat langsung memindai QRIS ini atau Admin dapat mengunduhnya sebagai PNG. Nominal sudah otomatis terisi."
                  />
                ) : paymentMethod === '' ? (
                  <p className="text-xs font-medium text-amber-700">
                    Pilih salah satu metode pembayaran di atas (Tunai di Kasir, Transfer Bank
                    Manual, atau QRIS) sebelum menyimpan transaksi.
                  </p>
                ) : null}
              </div>

              <div className="space-y-3 border-t border-slate-100 pt-5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  2. Pilih Skema Tagihan
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setPaymentChoice('FULL')}
                    className={cn(
                      'flex flex-col justify-between rounded-2xl border-2 p-4 text-left transition-all',
                      paymentChoice === 'FULL'
                        ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold">
                        Bayar Lunas ({formatIdr(totalAmount)})
                      </span>
                      {paymentChoice === 'FULL' ? (
                        <CheckCircle2 className="size-4 text-white" />
                      ) : null}
                    </div>
                    <p
                      className={cn(
                        'mt-1 text-xs',
                        paymentChoice === 'FULL' ? 'text-blue-100' : 'text-slate-500',
                      )}
                    >
                      Tagihan langsung lunas 100%, tanpa sisa pelunasan saat bermain.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPaymentChoice('DP');
                      if (!customDp && minDpAmount > 0) {
                        setCustomDp(String(minDpAmount));
                      }
                    }}
                    className={cn(
                      'flex flex-col justify-between rounded-2xl border-2 p-4 text-left transition-all',
                      paymentChoice === 'DP'
                        ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold">
                        Bayar DP (min {formatIdr(minDpAmount)})
                      </span>
                      {paymentChoice === 'DP' ? (
                        <CheckCircle2 className="size-4 text-white" />
                      ) : null}
                    </div>
                    <p
                      className={cn(
                        'mt-1 text-xs',
                        paymentChoice === 'DP' ? 'text-blue-100' : 'text-slate-500',
                      )}
                    >
                      Uang muka pengikat slot; sisa biaya dilunasi pelanggan sebelum bermain.
                    </p>
                  </button>
                </div>
              </div>

              {paymentChoice === 'DP' ? (
                <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                  <Field>
                    <FieldLabel htmlFor="walkinCashAmount">
                      Nominal DP Diterima{' '}
                      {paymentMethod === 'transfer'
                        ? 'via Transfer Bank'
                        : paymentMethod === 'qris'
                          ? 'via QRIS'
                          : '(Tunai)'}{' '}
                      (Rp)
                    </FieldLabel>
                    <Input
                      id="walkinCashAmount"
                      name="cashAmount"
                      type="number"
                      min={minDpAmount || 1}
                      max={totalAmount || undefined}
                      required
                      value={customDp || String(minDpAmount || '')}
                      onChange={(e) => setCustomDp(e.target.value)}
                      className="bg-white font-mono text-base font-bold"
                    />
                  </Field>
                  {totalAmount > 0 ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-600">Pilih nominal cepat:</span>
                      <button
                        type="button"
                        onClick={() => setCustomDp(String(minDpAmount))}
                        className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-bold text-amber-800 hover:bg-amber-100"
                      >
                        Minimal DP ({formatIdr(minDpAmount)})
                      </button>
                      {halfAmount > minDpAmount && halfAmount < totalAmount ? (
                        <button
                          type="button"
                          onClick={() => setCustomDp(String(halfAmount))}
                          className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-bold text-amber-800 hover:bg-amber-100"
                        >
                          50% ({formatIdr(halfAmount)})
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              <Field>
                <FieldLabel htmlFor="walkinNotes">Catatan Kasir (opsional)</FieldLabel>
                <Input
                  id="walkinNotes"
                  name="notes"
                  placeholder={
                    paymentMethod === 'transfer'
                      ? `Contoh: Transfer masuk a.n. Tim ke ${resolvedBank.bankName} Owner`
                      : paymentMethod === 'qris'
                        ? 'Contoh: Scan QRIS SOB 7 sudah masuk mutasi BNI'
                        : 'Contoh: Pembayaran diterima langsung di loket kasir'
                  }
                />
              </Field>
            </div>
          </motion.section>
        </div>

        {/* Ringkasan Transaksi Kasir (Sticky Kanan) */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-md">
            <div className="bg-gradient-to-br from-[#061233] via-[#0c276e] to-[#1d4ed8] px-6 py-4 text-white">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Receipt className="size-5 text-sky-300" />
                  <h3 className="text-base font-extrabold">Ringkasan Kasir</h3>
                </div>
                <Badge className="border border-white/20 bg-white/10 text-[10px] font-bold text-sky-100 hover:bg-white/15">
                  Walk-in Loket
                </Badge>
              </div>
              <p className="mt-1 text-xs text-blue-100/85">
                Periksa kembali data tim, jam main, dan nominal sebelum konfirmasi.
              </p>
            </div>

            <div className="space-y-4 p-6">
              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <User className="size-4" />
                    Pelanggan
                  </span>
                  <span className="max-w-[180px] truncate text-right font-bold text-slate-900">
                    {customerName.trim() || 'Belum diisi'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <CalendarDays className="size-4" />
                    Tanggal
                  </span>
                  <span className="text-right font-semibold text-slate-900">{readableDate}</span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <Clock className="size-4" />
                    Jam Main
                  </span>
                  <span className="font-mono font-bold text-slate-900">
                    {hoursCount > 0
                      ? `${formatClockRange(Number(startHour), hoursCount, '–')} (${hoursCount}j)`
                      : 'Belum dipilih'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <Wallet className="size-4" />
                    Metode
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2.5 py-0.5 text-xs font-bold',
                      paymentMethod === 'transfer'
                        ? 'bg-blue-100 text-blue-800'
                        : paymentMethod === 'qris'
                          ? 'bg-indigo-100 text-indigo-800'
                          : paymentMethod === 'cash'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800',
                    )}
                  >
                    {paymentMethod === 'transfer'
                      ? 'Transfer Bank'
                      : paymentMethod === 'qris'
                        ? 'QRIS'
                        : paymentMethod === 'cash'
                          ? 'Tunai di Kasir'
                          : 'Belum dipilih'}
                  </span>
                </div>
              </div>

              {/* Rincian Tarif Per Jam */}
              {selectedSlotItems.length > 0 ? (
                <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-3 text-xs">
                  <p className="font-bold uppercase tracking-wider text-slate-500">Rincian Tarif</p>
                  {selectedSlotItems.map((item) => (
                    <div
                      key={item.hour}
                      className="flex items-center justify-between text-slate-700"
                    >
                      <span className="font-mono">{item.label}</span>
                      <span className="font-semibold">{formatIdr(item.pricePerHour)}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Total & Nominal Diterima */}
              <div className="space-y-2 rounded-2xl border border-blue-100 bg-blue-50/60 p-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-600">Total Biaya Sewa</span>
                  <span className="font-extrabold text-slate-900">{formatIdr(totalAmount)}</span>
                </div>
                <div className="flex items-center justify-between border-t border-blue-200/70 pt-2">
                  <span className="text-sm font-bold text-blue-950">Dibayar Sekarang</span>
                  <span className="text-xl font-black text-blue-700">
                    {formatIdr(effectivePayNow)}
                  </span>
                </div>
                {remainingBalance > 0 ? (
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <span className="font-medium text-amber-800">Sisa Pelunasan Nanti</span>
                    <span className="font-extrabold text-amber-900">
                      {formatIdr(remainingBalance)}
                    </span>
                  </div>
                ) : null}
              </div>

              {/* Checklist Kesiapan */}
              <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-xs">
                <p className="flex items-center gap-1.5 font-bold text-slate-600">
                  <Sparkles className="size-3.5 text-blue-600" />
                  Kelengkapan Transaksi
                </p>
                <div className="grid grid-cols-3 gap-1.5 text-[11px] font-semibold">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1',
                      isCustomerStepReady ? 'text-emerald-700' : 'text-slate-400',
                    )}
                  >
                    <CheckCircle2 className="size-3" />
                    Pelanggan
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1',
                      isScheduleStepReady ? 'text-emerald-700' : 'text-slate-400',
                    )}
                  >
                    <CheckCircle2 className="size-3" />
                    Jam Main
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1',
                      paymentMethod !== '' ? 'text-emerald-700' : 'text-slate-400',
                    )}
                  >
                    <CheckCircle2 className="size-3" />
                    Metode
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <Button
                  type="submit"
                  size="lg"
                  disabled={isPending || hoursCount === 0 || !paymentMethod}
                  className="w-full rounded-xl bg-blue-600 font-bold text-white shadow-sm hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-100"
                >
                  <CheckCircle2 className="mr-2 size-4" />
                  {isPending ? 'Menyimpan...' : 'Simpan & Konfirmasi Booking di Tempat'}
                </Button>
                {(hoursCount === 0 || !paymentMethod) && (
                  <p className="text-center text-[11px] font-medium text-slate-500">
                    {hoursCount === 0
                      ? 'Pilih minimal 1 jam bermain di Langkah 2.'
                      : 'Pilih metode pembayaran (Tunai, Transfer Bank, atau QRIS) di Langkah 3.'}
                  </p>
                )}
                <Link
                  href="/admin/jadwal"
                  className={buttonVariants({ variant: 'outline', className: 'w-full rounded-xl' })}
                >
                  Batal
                </Link>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </form>
  );
}
