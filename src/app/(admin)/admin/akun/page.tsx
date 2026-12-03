import { Suspense } from 'react';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { OwnerGuard } from '@/components/auth/route-guards';
import { requirePageRole } from '@/modules/auth/guards';
import { listStaffAccounts } from '@/modules/admin/staff-service';
import { StaffAccountsPanel } from '@/components/admin/staff-accounts-panel';

async function AdminAkunContent() {
  const check = await requirePageRole(['owner'], '/admin/akun');
  if (!check.authorized) {
    return null;
  }

  const res = await listStaffAccounts(check.user);
  if (!res.ok) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {res.error}
      </div>
    );
  }

  return <StaffAccountsPanel accounts={res.data} currentOwnerId={check.user.id} />;
}

export default function AdminAkunPage() {
  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow="Khusus Pemilik"
        title="Manajemen Akun & Password Staf"
        description="Tambah akun kasir atau pemilik baru, ubah password pemilik maupun admin, serta nonaktifkan akses akun."
      />
      <Suspense fallback={<div className="text-sm text-slate-500">Memeriksa akses pemilik...</div>}>
        <OwnerGuard nextPath="/admin/akun">
          <AdminAkunContent />
        </OwnerGuard>
      </Suspense>
    </div>
  );
}
