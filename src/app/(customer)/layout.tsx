import { Suspense } from 'react';
import { DisallowStaffOnCustomerGuard } from '@/components/auth/route-guards';
import { PublicHeader } from '@/components/layout/public-header';
import { PublicFooter } from '@/components/layout/public-footer';

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(ellipse_at_top,_rgba(219,234,254,0.45),_transparent_55%),_linear-gradient(to_bottom,#f8fafc,#ffffff)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(30,58,138,0.28),_transparent_55%),_linear-gradient(to_bottom,#060d1c,#0b1326)]">
      <Suspense fallback={null}>
        <DisallowStaffOnCustomerGuard />
      </Suspense>
      <PublicHeader />
      <main className="container mx-auto flex-1 px-3 py-5 sm:px-4 sm:py-8">{children}</main>
      <PublicFooter />
    </div>
  );
}
