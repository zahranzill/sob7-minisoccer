'use client';

import { useActionState } from 'react';
import { motion } from 'framer-motion';
import { Building2, Image as ImageIcon, Landmark, MapPin, Save } from 'lucide-react';
import { updateVenueSettingsAction } from '@/modules/venue/actions';
import type { ActionState } from '@/modules/auth/actions';
import { DEFAULT_OWNER_BANK_ACCOUNT, type VenueSettingsRecord } from '@/modules/venue/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';

export function VenueSettingsForm({ settings }: { settings: VenueSettingsRecord }) {
  const [state, formAction, isPending] = useActionState<ActionState | undefined, FormData>(
    updateVenueSettingsAction,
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
              <Building2 className="size-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">Profil &amp; Kontak Venue</h2>
              <p className="text-xs text-slate-500">Informasi yang tampil di halaman depan</p>
            </div>
          </div>

          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="name">Nama Venue</FieldLabel>
              <Input id="name" name="name" required defaultValue={settings.name} />
              {state?.fieldErrors?.name?.[0] && (
                <FieldError>{state.fieldErrors.name[0]}</FieldError>
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor="address">Alamat Lengkap</FieldLabel>
              <Input id="address" name="address" required defaultValue={settings.address} />
              {state?.fieldErrors?.address?.[0] && (
                <FieldError>{state.fieldErrors.address[0]}</FieldError>
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor="whatsappNumber">Nomor WhatsApp Admin</FieldLabel>
              <Input
                id="whatsappNumber"
                name="whatsappNumber"
                type="tel"
                required
                defaultValue={settings.whatsappNumber}
                placeholder="085284661686 atau 6285284661686"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Format 08... atau 628... — tombol Hubungi Admin otomatis diarahkan ke WhatsApp.
              </p>
              {state?.fieldErrors?.whatsappNumber?.[0] && (
                <FieldError>{state.fieldErrors.whatsappNumber[0]}</FieldError>
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor="description">Deskripsi Singkat Venue</FieldLabel>
              <textarea
                id="description"
                name="description"
                rows={3}
                defaultValue={settings.description ?? ''}
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
              />
            </Field>

            <div className="space-y-4 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2">
                <Landmark className="size-4 text-blue-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Rekening Bank Owner (Transfer Manual)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Ditampilkan ke pelanggan saat melakukan transfer manual &amp; upload bukti.
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="bankName">Nama Bank</FieldLabel>
                  <Input
                    id="bankName"
                    name="bankName"
                    required
                    defaultValue={settings.bankName || DEFAULT_OWNER_BANK_ACCOUNT.bankName}
                    placeholder="Contoh: BCA / BRI / Mandiri"
                  />
                  {state?.fieldErrors?.bankName?.[0] && (
                    <FieldError>{state.fieldErrors.bankName[0]}</FieldError>
                  )}
                </Field>

                <Field>
                  <FieldLabel htmlFor="bankAccountNumber">Nomor Rekening</FieldLabel>
                  <Input
                    id="bankAccountNumber"
                    name="bankAccountNumber"
                    defaultValue={
                      settings.bankAccountNumber || DEFAULT_OWNER_BANK_ACCOUNT.accountNumber
                    }
                    placeholder="Contoh: 1484817777"
                  />
                  {state?.fieldErrors?.bankAccountNumber?.[0] && (
                    <FieldError>{state.fieldErrors.bankAccountNumber[0]}</FieldError>
                  )}
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="bankAccountHolder">
                  Nama Pemilik Rekening (Atas Nama)
                </FieldLabel>
                <Input
                  id="bankAccountHolder"
                  name="bankAccountHolder"
                  required
                  defaultValue={
                    settings.bankAccountHolder || DEFAULT_OWNER_BANK_ACCOUNT.accountHolder
                  }
                  placeholder="Nama lengkap sesuai buku tabungan"
                />
                {state?.fieldErrors?.bankAccountHolder?.[0] && (
                  <FieldError>{state.fieldErrors.bankAccountHolder[0]}</FieldError>
                )}
              </Field>
            </div>
          </FieldGroup>
        </div>

        <div className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <MapPin className="size-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">Lokasi Google Maps</h2>
              <p className="text-xs text-slate-500">Memudahkan pelanggan menemukan lapangan</p>
            </div>
          </div>

          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="mapUrl">Tautan Google Maps</FieldLabel>
              <Input
                id="mapUrl"
                name="mapUrl"
                type="url"
                defaultValue={settings.mapUrl ?? ''}
                placeholder="https://maps.google.com/?q=..."
              />
              {state?.fieldErrors?.mapUrl?.[0] && (
                <FieldError>{state.fieldErrors.mapUrl[0]}</FieldError>
              )}
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="lat">Titik Koordinat Lintang</FieldLabel>
                <Input
                  id="lat"
                  name="lat"
                  type="number"
                  step="any"
                  defaultValue={settings.lat ?? ''}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="lng">Titik Koordinat Bujur</FieldLabel>
                <Input
                  id="lng"
                  name="lng"
                  type="number"
                  step="any"
                  defaultValue={settings.lng ?? ''}
                />
              </Field>
            </div>

            <div className="flex items-center gap-2 border-t border-slate-100 pt-3">
              <ImageIcon className="size-4 text-blue-600" />
              <span className="text-sm font-bold text-slate-900">Fasilitas &amp; Galeri</span>
            </div>

            <Field>
              <FieldLabel htmlFor="facilities">Daftar Fasilitas (Satu per Baris)</FieldLabel>
              <textarea
                id="facilities"
                name="facilities"
                rows={4}
                defaultValue={settings.facilities.join('\n')}
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="photos">Tautan Foto Venue (Satu per Baris)</FieldLabel>
              <textarea
                id="photos"
                name="photos"
                rows={3}
                defaultValue={settings.photos.join('\n')}
                placeholder="https://..."
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm"
              />
            </Field>
          </FieldGroup>
        </div>
      </div>

      <Button type="submit" size="lg" className="rounded-xl shadow-sm" disabled={isPending}>
        <Save className="mr-2 size-4" />
        {isPending ? 'Menyimpan...' : 'Simpan Profil Venue'}
      </Button>
    </motion.form>
  );
}
