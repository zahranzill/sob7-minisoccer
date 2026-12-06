import { Suspense } from 'react';
import Image from 'next/image';
import { DisallowStaffOnCustomerGuard } from '@/components/auth/route-guards';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <Suspense fallback={null}>
        <DisallowStaffOnCustomerGuard />
      </Suspense>
      <Image
        src="/images/lapangan-sob7-arena.jpg"
        alt="Latar belakang lapangan SOB.7 Mini Soccer"
        fill
        className="object-cover object-center"
        sizes="100vw"
        priority
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-br from-slate-950/75 via-blue-950/65 to-slate-900/75 backdrop-blur-[2px]"
      />
      <div className="relative z-10 w-full max-w-md">{children}</div>
    </div>
  );
}
