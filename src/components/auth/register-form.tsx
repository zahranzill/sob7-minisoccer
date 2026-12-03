'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { registerAction, type ActionState } from '@/modules/auth/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';

export function RegisterForm({ nextPath }: { nextPath?: string }) {
  const [state, formAction, isPending] = useActionState<ActionState | undefined, FormData>(
    registerAction,
    undefined,
  );

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="next" value={nextPath ?? '/'} />

      {state?.error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {state.error}
        </div>
      )}

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="name">Nama Lengkap *</FieldLabel>
          <Input
            id="name"
            name="name"
            type="text"
            required
            autoComplete="name"
            placeholder="Masukan Nama Lengkap Anda"
          />
          {state?.fieldErrors?.name?.[0] && <FieldError>{state.fieldErrors.name[0]}</FieldError>}
        </Field>

        <Field>
          <FieldLabel htmlFor="address">Alamat *</FieldLabel>
          <Input
            id="address"
            name="address"
            type="text"
            required
            autoComplete="street-address"
            placeholder="Masukan Alamat Anda"
          />
          {state?.fieldErrors?.address?.[0] && (
            <FieldError>{state.fieldErrors.address[0]}</FieldError>
          )}
        </Field>

        <Field>
          <FieldLabel htmlFor="phone">Nomor HP (WhatsApp) *</FieldLabel>
          <Input
            id="phone"
            name="phone"
            type="tel"
            required
            autoComplete="tel"
            placeholder="081234567890"
          />
          {state?.fieldErrors?.phone?.[0] && <FieldError>{state.fieldErrors.phone[0]}</FieldError>}
        </Field>

        <Field>
          <FieldLabel htmlFor="phoneConfirm">Konfirmasi Ulang Nomor HP *</FieldLabel>
          <Input
            id="phoneConfirm"
            name="phoneConfirm"
            type="tel"
            required
            autoComplete="tel"
            placeholder="Ketik ulang nomor HP Anda"
          />
          {state?.fieldErrors?.phoneConfirm?.[0] && (
            <FieldError>{state.fieldErrors.phoneConfirm[0]}</FieldError>
          )}
        </Field>

        <Field>
          <FieldLabel htmlFor="password">Password *</FieldLabel>
          <Input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="new-password"
            placeholder="Minimal 8 karakter (huruf & angka)"
          />
          {state?.fieldErrors?.password?.[0] && (
            <FieldError>{state.fieldErrors.password[0]}</FieldError>
          )}
        </Field>

        <div className="flex items-start gap-2.5">
          <input
            id="acceptPolicy"
            name="acceptPolicy"
            type="checkbox"
            required
            className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <label htmlFor="acceptPolicy" className="text-sm text-slate-600">
            Saya menyetujui{' '}
            <Link href="/kebijakan" className="font-medium text-blue-600 hover:underline">
              Kebijakan Privasi &amp; Ketentuan SOB.7 Mini Soccer
            </Link>
            .
          </label>
        </div>
        {state?.fieldErrors?.acceptPolicy?.[0] && (
          <FieldError>{state.fieldErrors.acceptPolicy[0]}</FieldError>
        )}
      </FieldGroup>

      <Button type="submit" disabled={isPending} className="w-full h-10">
        {isPending ? 'Memproses...' : 'Daftar Akun'}
      </Button>

      <p className="text-center text-sm text-slate-600">
        Sudah punya akun?{' '}
        <Link href="/masuk" className="font-medium text-blue-600 hover:underline">
          Masuk di sini
        </Link>
      </p>
    </form>
  );
}
