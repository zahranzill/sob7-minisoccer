import { Suspense } from 'react';
import Link from 'next/link';
import { Plus, Search } from 'lucide-react';
import type { BookingStatus, PaymentStatus } from '@/db/types';
import { formatIdr, formatJakartaSchedule } from '@/lib/format';
import {
  formatRefereeDisplayLabel,
  getBookingSourceLabel,
  getBookingStatusMeta,
  getPaymentStatusMeta,
  isNoRefereeValue,
} from '@/lib/labels';
import { requirePageRole } from '@/modules/auth/guards';
import { listAdminBookings } from '@/modules/admin/booking-service';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { QuickThermalReceiptButton } from '@/components/admin/quick-thermal-receipt-button';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BookingStatusBadge, PaymentStatusBadge } from '@/components/ui/status-badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const BOOKING_STATUS_OPTIONS: BookingStatus[] = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'CHECKED_IN',
  'COMPLETED',
  'EXPIRED',
  'CANCELLED',
  'NO_SHOW',
];

const PAYMENT_STATUS_OPTIONS: PaymentStatus[] = ['UNPAID', 'PARTIAL', 'PAID'];

async function AdminBookingListContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{
    q?: string;
    date?: string;
    status?: string;
    paymentStatus?: string;
  }>;
}) {
  const check = await requirePageRole(['admin'], '/admin/booking');
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const sp = await searchParamsPromise;
  const q = sp.q ?? '';
  const date = sp.date ?? '';
  const status = BOOKING_STATUS_OPTIONS.includes(sp.status as BookingStatus)
    ? (sp.status as BookingStatus)
    : '';
  const paymentStatus = PAYMENT_STATUS_OPTIONS.includes(sp.paymentStatus as PaymentStatus)
    ? (sp.paymentStatus as PaymentStatus)
    : '';

  const res = await listAdminBookings(check.user, { q, date, status, paymentStatus });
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
        eyebrow="Riwayat &amp; Pengelolaan Pesanan"
        title="Daftar Booking"
        description="Cari dan kelola seluruh pemesanan online maupun langsung di lokasi (kasir) berdasarkan tanggal, status, dan nomor HP."
        actions={
          <Link
            href="/admin/booking/baru"
            className={buttonVariants({
              variant: 'secondary',
              size: 'sm',
              className: 'bg-white text-blue-700 hover:bg-blue-50 font-bold shadow-sm',
            })}
          >
            <Plus className="mr-1.5 size-4" />
            Booking di Tempat
          </Link>
        }
      />

      <form
        method="GET"
        action="/admin/booking"
        className="grid gap-3 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5"
      >
        <Input name="q" defaultValue={q} placeholder="Cari kode / nama / no HP..." />
        <Input name="date" type="date" defaultValue={date} aria-label="Filter tanggal" />
        <select
          name="status"
          defaultValue={status}
          aria-label="Filter status booking"
          className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="">Semua Status Pesanan</option>
          {BOOKING_STATUS_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {getBookingStatusMeta(opt).label}
            </option>
          ))}
        </select>
        <select
          name="paymentStatus"
          defaultValue={paymentStatus}
          aria-label="Filter status pembayaran"
          className="h-9 rounded-lg border border-input bg-background px-3 text-sm"
        >
          <option value="">Semua Status Pembayaran</option>
          {PAYMENT_STATUS_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {getPaymentStatusMeta(opt).label}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <Button type="submit" className="flex-1">
            <Search className="mr-1.5 size-4" />
            Tampilkan
          </Button>
          <Link href="/admin/booking" className={buttonVariants({ variant: 'outline' })}>
            Reset
          </Link>
        </div>
      </form>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Kode</TableHead>
              <TableHead>Jadwal Main</TableHead>
              <TableHead>Pelanggan</TableHead>
              <TableHead>Status Pesanan</TableHead>
              <TableHead>Pembayaran</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {res.data.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-sm text-slate-500">
                  Tidak ada booking yang sesuai dengan pencarian saat ini.
                </TableCell>
              </TableRow>
            ) : (
              res.data.map((b) => (
                <TableRow key={b.id}>
                  <TableCell>
                    <span className="font-mono font-bold text-slate-900">{b.code}</span>
                    <p className="text-xs text-slate-400">{getBookingSourceLabel(b.source)}</p>
                  </TableCell>
                  <TableCell className="text-xs text-slate-700">
                    {formatJakartaSchedule(b.startAt, b.endAt)}
                  </TableCell>
                  <TableCell>
                    <p className="font-semibold text-slate-900">{b.customerName}</p>
                    <p className="font-mono text-xs text-slate-500">{b.customerPhone}</p>
                    {b.refereeName ? (
                      <p
                        className={`mt-0.5 text-[11px] font-semibold ${
                          isNoRefereeValue(b.refereeName) ? 'text-slate-500' : 'text-blue-700'
                        }`}
                      >
                        {formatRefereeDisplayLabel(b.refereeName)}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      <BookingStatusBadge status={b.status} />
                      {b.needsAdminReview ? (
                        <p className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          Perlu Konfirmasi Transfer
                        </p>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1 text-xs">
                      <PaymentStatusBadge status={b.paymentStatus} />
                      <p className="text-slate-600">
                        {formatIdr(b.paidAmount)} / {formatIdr(b.totalAmount)}
                      </p>
                      {b.remainingAmount > 0 ? (
                        <p className="font-bold text-amber-700">
                          Sisa {formatIdr(b.remainingAmount)}
                        </p>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      {b.paidAmount > 0 || b.paymentStatus === 'PAID' ? (
                        <QuickThermalReceiptButton
                          booking={b}
                          className="border-emerald-300 bg-emerald-50/70 font-semibold text-emerald-800 hover:bg-emerald-100"
                        />
                      ) : null}
                      <Link
                        href={`/admin/booking/${encodeURIComponent(b.code)}`}
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      >
                        Rincian
                      </Link>
                    </div>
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

export default function AdminBookingPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    date?: string;
    status?: string;
    paymentStatus?: string;
  }>;
}) {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
    >
      <AdminBookingListContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
