import { Suspense } from 'react';
import { AuthCardShell } from '@/components/auth/auth-card-shell';
import { RegisterForm } from '@/components/auth/register-form';
import { sanitizeRedirectPath } from '@/lib/redirect';

async function DaftarContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawNext = typeof params.next === 'string' ? params.next : undefined;
  const safeNext = rawNext ? sanitizeRedirectPath(rawNext, '/') : undefined;
  return <RegisterForm nextPath={safeNext} />;
}

export default function DaftarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <AuthCardShell
      title="Daftar Akun Baru"
      subtitle="Buat akun untuk memesan lapangan di SOB.7 Mini Soccer"
    >
      <Suspense fallback={<div className="text-sm text-slate-500">Memuat formulir...</div>}>
        <DaftarContent searchParams={searchParams} />
      </Suspense>
    </AuthCardShell>
  );
}
