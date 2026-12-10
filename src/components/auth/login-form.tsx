'use client';

import { useActionState, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Eye, EyeOff } from 'lucide-react';
import { loginAction, type ActionState } from '@/modules/auth/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';

const REMEMBERED_PHONE_STORAGE_KEY = 'sob7-remembered-phone';
const REMEMBER_EVENT_NAME = 'sob7-remember-phone-change';

function subscribeRememberedPhone(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback();
  window.addEventListener('storage', handler);
  window.addEventListener(REMEMBER_EVENT_NAME, handler);
  return () => {
    window.removeEventListener('storage', handler);
    window.removeEventListener(REMEMBER_EVENT_NAME, handler);
  };
}

function getRememberedPhoneSnapshot(): string {
  try {
    return window.localStorage.getItem(REMEMBERED_PHONE_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function LoginForm({ nextPath }: { nextPath?: string }) {
  const [state, formAction, isPending] = useActionState<ActionState | undefined, FormData>(
    loginAction,
    undefined,
  );

  const savedPhone = useSyncExternalStore(
    subscribeRememberedPhone,
    getRememberedPhoneSnapshot,
    () => '',
  );

  const [phoneOverride, setPhoneOverride] = useState<string | null>(null);
  const [rememberOverride, setRememberOverride] = useState<boolean | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const phoneValue = phoneOverride ?? savedPhone;
  const rememberChecked = rememberOverride ?? Boolean(savedPhone);

  function persistRememberedPhone(remember: boolean, phone: string) {
    try {
      const clean = phone.trim();
      if (remember && clean) {
        window.localStorage.setItem(REMEMBERED_PHONE_STORAGE_KEY, clean);
      } else {
        window.localStorage.removeItem(REMEMBERED_PHONE_STORAGE_KEY);
      }
      window.dispatchEvent(new Event(REMEMBER_EVENT_NAME));
    } catch {
      // Abaikan jika browser memblokir akses localStorage
    }
  }

  return (
    <form
      action={formAction}
      onSubmit={() => persistRememberedPhone(rememberChecked, phoneValue)}
      className="space-y-5"
    >
      <input type="hidden" name="next" value={nextPath ?? ''} />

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
          <FieldLabel htmlFor="phone">Nomor HP</FieldLabel>
          <Input
            id="phone"
            name="phone"
            type="tel"
            required
            autoComplete="tel"
            placeholder="Masukan Nomor HP"
            value={phoneValue}
            onChange={(e) => setPhoneOverride(e.target.value)}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              placeholder="Masukkan password Anda"
              className="pr-10"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 transition-colors hover:text-slate-700 focus-visible:text-slate-700 focus-visible:outline-none"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </Field>
      </FieldGroup>

      <div className="flex items-center justify-between gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-600 select-none">
          <input
            id="rememberMe"
            name="rememberMe"
            type="checkbox"
            checked={rememberChecked}
            onChange={(e) => {
              const checked = e.target.checked;
              setRememberOverride(checked);
              if (!checked) {
                persistRememberedPhone(false, '');
              }
            }}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>Ingat saya</span>
        </label>
        <span className="text-xs text-slate-400">Simpan nomor HP</span>
      </div>

      <Button type="submit" disabled={isPending} className="w-full h-10">
        {isPending ? 'Memeriksa...' : 'Masuk'}
      </Button>

      <p className="text-center text-sm text-slate-600">
        Belum punya akun?{' '}
        <Link
          href={nextPath ? `/daftar?next=${encodeURIComponent(nextPath)}` : '/daftar'}
          className="font-medium text-blue-600 hover:underline"
        >
          Daftar sekarang
        </Link>
      </p>
    </form>
  );
}
