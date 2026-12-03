import { redirect } from 'next/navigation';
import { getCurrentUser, requirePageAuth, requirePageRole } from '@/modules/auth/guards';
import { ForbiddenView } from './forbidden-view';

export async function AdminGuard({ children }: { children: React.ReactNode }) {
  const check = await requirePageRole(['admin', 'owner'], '/admin', {
    allowMustChangePassword: true,
  });
  if (!check.authorized) {
    return (
      <div className="py-12">
        <ForbiddenView
          title="Akses Admin Ditolak"
          description="Halaman ini hanya dapat diakses oleh Admin atau Owner SOB.7 Mini Soccer."
          backHref="/"
          backLabel="Kembali ke Beranda"
        />
      </div>
    );
  }
  return <>{children}</>;
}

export async function OwnerGuard({
  children,
  nextPath = '/admin',
}: {
  children: React.ReactNode;
  nextPath?: string;
}) {
  const check = await requirePageRole(['owner'], nextPath);
  if (!check.authorized) {
    return (
      <ForbiddenView
        title="Khusus Pemilik (Owner)"
        description="Pengaturan ini hanya dapat diakses oleh Pemilik (Owner)."
        backHref="/admin"
        backLabel="Kembali ke Dashboard Admin"
      />
    );
  }
  return <>{children}</>;
}

export function AdminOnlyForbidden() {
  return (
    <ForbiddenView
      title="Khusus Operasional Admin"
      description="Halaman ini merupakan fitur operasional lapangan untuk Admin/Kasir. Panel Owner dikhususkan untuk pengawasan perkembangan bisnis, laporan, pengaturan venue, dan manajemen akun staf."
      backHref="/admin"
      backLabel="Kembali ke Dashboard Owner"
    />
  );
}

export async function AdminOnlyGuard({
  children,
  nextPath = '/admin',
}: {
  children: React.ReactNode;
  nextPath?: string;
}) {
  const check = await requirePageRole(['admin'], nextPath);
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }
  return <>{children}</>;
}

export async function CustomerGuard({
  children,
  nextPath = '/akun/booking',
}: {
  children: React.ReactNode;
  nextPath?: string;
}) {
  const user = await requirePageAuth(nextPath);
  if (user.role === 'admin' || user.role === 'owner') {
    redirect('/admin');
  }
  return <>{children}</>;
}

export async function DisallowStaffOnCustomerGuard() {
  const user = await getCurrentUser().catch(() => null);
  if (user?.role === 'owner') {
    redirect(user.mustChangePassword ? '/admin/ganti-password?wajib_ganti=1' : '/admin');
  }
  if (user?.role === 'admin') {
    redirect('/admin');
  }
  return null;
}

export async function MustChangePasswordGate() {
  const user = await getCurrentUser().catch(() => null);
  if (user?.role === 'owner') {
    redirect(user.mustChangePassword ? '/admin/ganti-password?wajib_ganti=1' : '/admin');
  }
  if (user?.role === 'admin') {
    redirect('/admin');
  }
  if (user?.mustChangePassword) {
    redirect('/akun/profil?wajib_ganti=1');
  }
  return null;
}
