import { Suspense } from 'react';
import { requirePageRole } from '@/modules/auth/guards';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { ChangePasswordForm } from '@/components/auth/change-password-form';
import { ForbiddenView } from '@/components/auth/forbidden-view';

async function AdminGantiPasswordContent() {
  const check = await requirePageRole(['owner'], '/admin/ganti-password', {
    allowMustChangePassword: true,
  });
  if (!check.authorized) {
    return (
      <ForbiddenView
        title="Khusus Pemilik (Owner)"
        description="Pengelolaan akun dan kata sandi staf dikelola sepenuhnya oleh Pemilik (Owner). Panel Admin dikhususkan untuk operasional lapangan."
        backHref="/admin"
        backLabel="Kembali ke Dashboard Admin"
      />
    );
  }

  return (
    <div className="max-w-xl rounded-2xl border border-blue-100 bg-white p-6 shadow-sm space-y-4">
      <div className="border-b border-slate-100 pb-3">
        <p className="text-sm font-bold text-slate-900">
          Akun: {check.user.name} ({check.user.phone})
        </p>
        <p className="text-xs text-slate-500">Peran: Pemilik (Owner)</p>
      </div>
      <ChangePasswordForm mustChangePassword={check.user.mustChangePassword} />
    </div>
  );
}

export default function AdminGantiPasswordPage() {
  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow="Keamanan Akun Pemilik"
        title="Ubah Password Pemilik"
        description="Perbarui kata sandi akun Pemilik (Owner) secara berkala atau atur melalui Manajemen Akun Staf."
        backHref="/admin"
        backLabel="Kembali ke Dashboard"
      />
      <Suspense
        fallback={
          <div className="h-48 max-w-xl animate-pulse rounded-2xl border border-slate-200 bg-white" />
        }
      >
        <AdminGantiPasswordContent />
      </Suspense>
    </div>
  );
}
