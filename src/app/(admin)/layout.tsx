import { Suspense } from 'react';
import { getCurrentUser } from '@/modules/auth/guards';
import { AdminGuard } from '@/components/auth/route-guards';
import { AdminFooter } from '@/components/layout/admin-footer';
import { AdminHeader } from '@/components/layout/admin-header';
import { AdminSidebar, type StaffPanelRole } from '@/components/layout/admin-sidebar';

async function AdminRoleShell({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser().catch(() => null);
  const userRole: StaffPanelRole = user?.role === 'owner' ? 'owner' : 'admin';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#060d1c] flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Lewati ke konten utama
      </a>
      <AdminSidebar userRole={userRole} />
      <div className="flex-1 md:ml-64 flex flex-col min-h-screen">
        <AdminHeader userRole={userRole} />
        <main id="main-content" tabIndex={-1} className="flex-1 p-4 md:p-6 focus:outline-none">
          <AdminGuard>{children}</AdminGuard>
        </main>
        <AdminFooter />
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 dark:bg-[#060d1c] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
          Memuat panel...
        </div>
      }
    >
      <AdminRoleShell>{children}</AdminRoleShell>
    </Suspense>
  );
}
