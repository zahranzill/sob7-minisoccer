import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { formatIdr, formatJakartaDateTime, formatJakartaSchedule } from '@/lib/format';
import { getBookingSourceLabel } from '@/lib/labels';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import { requirePageRole } from '@/modules/auth/guards';
import { getAdminCustomerDetail } from '@/modules/admin/booking-service';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';
import { buttonVariants } from '@/components/ui/button';
import {
  BookingStatusBadge,
  PaymentStatusBadge,
  UserStatusBadge,
} from '@/components/ui/status-badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

async function AdminPelangganDetailContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ id: string }>;
}) {
  const { id } = await paramsPromise;
  const check = await requirePageRole(['admin'], `/admin/pelanggan/${encodeURIComponent(id)}`);
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const res = await getAdminCustomerDetail(check.user, id);
  if (!res.ok) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {res.error}
      </div>
    );
  }
  if (!res.data) {
    notFound();
  }

  const { customer, bookings } = res.data;
  const waUrl = buildWhatsAppUrl(
    customer.phone,
    `Halo ${customer.name}, kami dari Admin SOB.7 Mini Soccer.`,
  );

  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow="Profil Pelanggan"
        title="Detail &amp; Riwayat Pelanggan"
        description="Lihat data kontak dan seluruh riwayat pemesanan lapangan milik pelanggan ini."
        backHref="/admin/pelanggan"
        backLabel="Kembali ke Daftar Pelanggan"
      />

      <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <h2 className="text-2xl font-extrabold text-slate-900">{customer.name}</h2>
              <UserStatusBadge status={customer.status} />
            </div>
            <p className="font-mono text-sm font-medium text-slate-700">{customer.phone}</p>
            <p className="text-sm text-slate-600">Alamat: {customer.address || '-'}</p>
            <p className="text-xs text-slate-400">
              Terdaftar sejak: {formatJakartaDateTime(customer.createdAt)}
            </p>
          </div>
          <a
            href={waUrl}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: 'outline' })}
          >
            <MessageCircle className="mr-1.5 size-4 text-emerald-600" />
            Hubungi via WhatsApp
          </a>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="text-base font-extrabold text-slate-900">
            Riwayat Pemesanan Pelanggan ({bookings.length})
          </h3>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Kode</TableHead>
              <TableHead>Jadwal Main</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Pembayaran</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bookings.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-sm text-slate-500">
                  Pelanggan ini belum memiliki riwayat pemesanan.
                </TableCell>
              </TableRow>
            ) : (
              bookings.map((b) => (
                <TableRow key={b.id}>
                  <TableCell>
                    <span className="font-mono font-bold text-slate-900">{b.code}</span>
                    <p className="text-xs text-slate-400">{getBookingSourceLabel(b.source)}</p>
                  </TableCell>
                  <TableCell className="text-xs text-slate-700">
                    {formatJakartaSchedule(b.startAt, b.endAt)}
                  </TableCell>
                  <TableCell>
                    <BookingStatusBadge status={b.status} />
                  </TableCell>
                  <TableCell className="text-xs">
                    <PaymentStatusBadge status={b.paymentStatus} />
                    <p className="mt-1 text-slate-600">
                      {formatIdr(b.paidAmount)} / {formatIdr(b.totalAmount)}
                    </p>
                  </TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={`/admin/booking/${encodeURIComponent(b.code)}`}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                    >
                      Detail
                    </Link>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export default function AdminPelangganDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
    >
      <AdminPelangganDetailContent paramsPromise={params} />
    </Suspense>
  );
}
