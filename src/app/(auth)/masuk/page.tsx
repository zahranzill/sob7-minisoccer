import { Suspense } from 'react';
import { AuthCardShell } from '@/components/auth/auth-card-shell';
import { LoginForm } from '@/components/auth/login-form';
import { sanitizeRedirectPath } from '@/lib/redirect';

async function MasukContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawNext = typeof params.next === 'string' ? params.next : undefined;
  const safeNext = rawNext ? sanitizeRedirectPath(rawNext, '/') : undefined;
  return <LoginForm nextPath={safeNext} />;
}

export default function MasukPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <AuthCardShell title="Masuk" subtitle="Masuk dengan nomor HP dan password Anda">
      <Suspense fallback={<div className="text-sm text-slate-500">Memuat formulir...</div>}>
        <MasukContent searchParams={searchParams} />
      </Suspense>
    </AuthCardShell>
  );
}
