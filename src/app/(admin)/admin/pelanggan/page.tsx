import { Suspense } from 'react';
import { listAdminCustomers } from '@/modules/admin/booking-service';
import { requirePageRole } from '@/modules/auth/guards';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { CustomerPasswordResetPanel } from '@/components/admin/customer-password-reset-panel';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';

async function PelangganContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ q?: string }>;
}) {
  const check = await requirePageRole(['admin'], '/admin/pelanggan');
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const sp = await searchParamsPromise;
  const q = (sp.q ?? '').trim();
  const res = await listAdminCustomers(check.user, q);
  if (!res.ok) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {res.error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow="Database Pelanggan Terdaftar"
        title="Daftar Pelanggan"
        description="Cari akun pelanggan, lihat riwayat pemesanan, buat kata sandi sementara, atau hapus akun pelanggan yang sudah tidak terpakai."
      />

      <CustomerPasswordResetPanel customers={res.data} initialQuery={q} />
    </div>
  );
}

export default function AdminPelangganPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
    >
      <PelangganContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
