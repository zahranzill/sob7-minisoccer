'use client';

import { useActionState } from 'react';
import { changePasswordAction, type ActionState } from '@/modules/auth/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';

export function ChangePasswordForm({ mustChangePassword }: { mustChangePassword: boolean }) {
  const [state, formAction, isPending] = useActionState<ActionState | undefined, FormData>(
    changePasswordAction,
    undefined,
  );

  return (
    <form action={formAction} className="space-y-5 max-w-md">
      {mustChangePassword && !state?.ok && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          Password Anda baru saja direset atau wajib diperbarui. Silakan ganti password terlebih
          dahulu sebelum mengakses halaman lain.
        </div>
      )}

      {state?.error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {state.error}
        </div>
      )}

      {state?.ok && state.message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {state.message}
        </div>
      )}

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="currentPassword">Password Saat Ini</FieldLabel>
          <Input
            id="currentPassword"
            name="currentPassword"
            type="password"
            required
            autoComplete="current-password"
          />
          {state?.fieldErrors?.currentPassword?.[0] && (
            <FieldError>{state.fieldErrors.currentPassword[0]}</FieldError>
          )}
        </Field>

        <Field>
          <FieldLabel htmlFor="newPassword">Password Baru</FieldLabel>
          <Input
            id="newPassword"
            name="newPassword"
            type="password"
            required
            autoComplete="new-password"
            placeholder="Minimal 8 karakter (huruf & angka)"
          />
          {state?.fieldErrors?.newPassword?.[0] && (
            <FieldError>{state.fieldErrors.newPassword[0]}</FieldError>
          )}
        </Field>

        <Field>
          <FieldLabel htmlFor="confirmNewPassword">Konfirmasi Password Baru</FieldLabel>
          <Input
            id="confirmNewPassword"
            name="confirmNewPassword"
            type="password"
            required
            autoComplete="new-password"
          />
          {state?.fieldErrors?.confirmNewPassword?.[0] && (
            <FieldError>{state.fieldErrors.confirmNewPassword[0]}</FieldError>
          )}
        </Field>
      </FieldGroup>

      <Button type="submit" disabled={isPending}>
        {isPending ? 'Menyimpan...' : 'Simpan Password Baru'}
      </Button>
    </form>
  );
}
