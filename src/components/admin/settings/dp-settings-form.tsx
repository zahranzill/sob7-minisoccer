'use client';

import { useActionState } from 'react';
import { motion } from 'framer-motion';
import { Banknote, CalendarClock, Clock, Save } from 'lucide-react';
import { updateDpSettingsAction } from '@/modules/venue/actions';
import type { ActionState } from '@/modules/auth/actions';
import type { VenueSettingsRecord } from '@/modules/venue/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';

export function DpSettingsForm({ settings }: { settings: VenueSettingsRecord }) {
  const [state, formAction, isPending] = useActionState<ActionState | undefined, FormData>(
    updateDpSettingsAction,
    undefined,
  );

  return (
    <motion.form
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      action={formAction}
      className="max-w-4xl space-y-6"
    >
      {state?.error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          {state.error}
        </div>
      )}

      {state?.ok && state.message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {state.message}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Banknote className="size-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">Aturan Uang Muka (DP)</h2>
              <p className="text-xs text-slate-500">
                Tanpa minimal DP persenan — DP dihitung per jam berdasarkan sesi jam bermain
                (otomatis dikalikan durasi untuk booking 2 jam atau lebih, sama untuk Weekday &amp;
                Weekend)
              </p>
            </div>
          </div>

          <input type="hidden" name="dpMode" value="FIXED" />
          <input type="hidden" name="dpMinPercent" value={settings.dpMinPercent || 30} />

          <FieldGroup>
            <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs font-medium text-blue-900">
              Sistem menerapkan <strong>DP Per Jam</strong> berdasarkan sesi bermain (otomatis
              dikalikan jumlah jam jika memesan 2 jam atau lebih, tanpa minimal persentase).
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="dpMinAmount">DP Per Jam 07:00 – 17:00 (Rp)</FieldLabel>
                <Input
                  id="dpMinAmount"
                  name="dpMinAmount"
                  type="number"
                  min={1000}
                  step={1000}
                  required
                  defaultValue={settings.dpMinAmount}
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Nominal per jam untuk Weekday maupun Weekend pada sesi Pagi &amp; Sore.
                </p>
                {state?.fieldErrors?.dpMinAmount?.[0] && (
                  <FieldError>{state.fieldErrors.dpMinAmount[0]}</FieldError>
                )}
              </Field>

              <Field>
                <FieldLabel htmlFor="dpNightMinAmount">DP Per Jam Mulai 17:00 (Rp)</FieldLabel>
                <Input
                  id="dpNightMinAmount"
                  name="dpNightMinAmount"
                  type="number"
                  min={1000}
                  step={1000}
                  required
                  defaultValue={settings.dpNightMinAmount ?? 150000}
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Nominal per jam untuk Weekday maupun Weekend mulai pukul 17:00 (termasuk
                  lanjutan close order 22:00 hingga 01:00).
                </p>
                {state?.fieldErrors?.dpNightMinAmount?.[0] && (
                  <FieldError>{state.fieldErrors.dpNightMinAmount[0]}</FieldError>
                )}
              </Field>
            </div>
          </FieldGroup>
        </div>

        <div className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Clock className="size-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">Batas Waktu Pembayaran</h2>
              <p className="text-xs text-slate-500">Mengatur masa tunggu transfer dan pelunasan</p>
            </div>
          </div>

          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="holdMinutes">Batas Waktu Bayar Online (Menit)</FieldLabel>
              <Input
                id="holdMinutes"
                name="holdMinutes"
                type="number"
                min={1}
                max={1440}
                required
                defaultValue={settings.holdMinutes}
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Jika pelanggan tidak membayar DP dalam waktu ini, jadwal otomatis terbuka kembali.
              </p>
              {state?.fieldErrors?.holdMinutes?.[0] && (
                <FieldError>{state.fieldErrors.holdMinutes[0]}</FieldError>
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor="settlementDeadlineHours">
                Batas Pelunasan Sebelum Main (Jam)
              </FieldLabel>
              <Input
                id="settlementDeadlineHours"
                name="settlementDeadlineHours"
                type="number"
                min={0}
                required
                defaultValue={settings.settlementDeadlineHours}
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Sisa tagihan idealnya dilunasi paling lambat sekian jam sebelum kick-off.
              </p>
              {state?.fieldErrors?.settlementDeadlineHours?.[0] && (
                <FieldError>{state.fieldErrors.settlementDeadlineHours[0]}</FieldError>
              )}
            </Field>
          </FieldGroup>
        </div>
      </div>

      <div className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
          <span className="inline-flex size-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <CalendarClock className="size-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Batas Durasi &amp; Hari Pemesanan
            </h2>
            <p className="text-xs text-slate-500">
              Mengatur rentang jam sewa yang bisa dipilih pelanggan
            </p>
          </div>
        </div>

        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor="minBookingHours">Durasi Minimal (Jam)</FieldLabel>
              <Input
                id="minBookingHours"
                name="minBookingHours"
                type="number"
                min={1}
                max={12}
                required
                defaultValue={settings.minBookingHours}
              />
              {state?.fieldErrors?.minBookingHours?.[0] && (
                <FieldError>{state.fieldErrors.minBookingHours[0]}</FieldError>
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor="maxBookingHours">Durasi Maksimal (Jam)</FieldLabel>
              <Input
                id="maxBookingHours"
                name="maxBookingHours"
                type="number"
                min={1}
                max={24}
                required
                defaultValue={settings.maxBookingHours}
              />
              {state?.fieldErrors?.maxBookingHours?.[0] && (
                <FieldError>{state.fieldErrors.maxBookingHours[0]}</FieldError>
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor="maxAdvanceDays">Booking Maksimal (Hari ke Depan)</FieldLabel>
              <Input
                id="maxAdvanceDays"
                name="maxAdvanceDays"
                type="number"
                min={1}
                max={365}
                required
                defaultValue={settings.maxAdvanceDays}
              />
              {state?.fieldErrors?.maxAdvanceDays?.[0] && (
                <FieldError>{state.fieldErrors.maxAdvanceDays[0]}</FieldError>
              )}
            </Field>
          </div>
        </FieldGroup>
      </div>

      <Button type="submit" size="lg" className="rounded-xl shadow-sm" disabled={isPending}>
        <Save className="mr-2 size-4" />
        {isPending ? 'Menyimpan...' : 'Simpan Pengaturan DP & Aturan'}
      </Button>
    </motion.form>
  );
}
