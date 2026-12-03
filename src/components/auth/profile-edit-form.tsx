'use client';

import { useActionState } from 'react';
import { updateOwnProfileAction, type ActionState } from '@/modules/auth/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';

export function ProfileEditForm({
  name,
  phone,
  address,
}: {
  name: string;
  phone: string;
  address: string | null;
}) {
  const [state, formAction, isPending] = useActionState<ActionState | undefined, FormData>(
    updateOwnProfileAction,
    undefined,
  );

  return (
    <form action={formAction} className="max-w-md space-y-5">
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
          <FieldLabel htmlFor="profilePhone">Nomor HP</FieldLabel>
          <Input
            id="profilePhone"
            value={phone}
            readOnly
            disabled
            className="font-mono bg-slate-50"
          />
          <p className="text-xs text-slate-500">
            Nomor HP tidak dapat diubah langsung. Hubungi admin bila perlu pembaruan.
          </p>
        </Field>

        <Field>
          <FieldLabel htmlFor="profileName">Nama Lengkap</FieldLabel>
          <Input id="profileName" name="name" required defaultValue={name} />
          {state?.fieldErrors?.name?.[0] && <FieldError>{state.fieldErrors.name[0]}</FieldError>}
        </Field>

        <Field>
          <FieldLabel htmlFor="profileAddress">Alamat</FieldLabel>
          <Input
            id="profileAddress"
            name="address"
            defaultValue={address ?? ''}
            placeholder="Alamat domisili"
          />
          {state?.fieldErrors?.address?.[0] && (
            <FieldError>{state.fieldErrors.address[0]}</FieldError>
          )}
        </Field>
      </FieldGroup>

      <Button type="submit" disabled={isPending}>
        {isPending ? 'Menyimpan...' : 'Simpan Profil'}
      </Button>
    </form>
  );
}
