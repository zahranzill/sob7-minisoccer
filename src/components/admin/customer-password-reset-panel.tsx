'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Eye, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  adminDeleteCustomerAction,
  adminResetCustomerPasswordAction,
  type AdminDeleteCustomerActionState,
  type AdminResetActionState,
} from '@/modules/auth/actions';
import type { CustomerSummary } from '@/modules/auth/service';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { UserStatusBadge } from '@/components/ui/status-badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';

export interface CustomerRowItem extends CustomerSummary {
  bookingCount?: number;
}

export function CustomerPasswordResetPanel({
  customers,
  initialQuery = '',
}: {
  customers: CustomerRowItem[];
  initialQuery?: string;
}) {
  const router = useRouter();
  const [searchText, setSearchText] = useState(initialQuery);
  const [selected, setSelected] = useState<CustomerRowItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomerRowItem | null>(null);
  const [reason, setReason] = useState('');
  const [state, formAction, isPending] = useActionState<
    AdminResetActionState | undefined,
    FormData
  >(adminResetCustomerPasswordAction, undefined);
  const [deleteState, deleteFormAction, isDeletePending] = useActionState<
    AdminDeleteCustomerActionState | undefined,
    FormData
  >(adminDeleteCustomerAction, undefined);
  const handledDeleteStatesRef = useRef(new WeakSet<AdminDeleteCustomerActionState>());

  useEffect(() => {
    if (deleteState && !handledDeleteStatesRef.current.has(deleteState)) {
      handledDeleteStatesRef.current.add(deleteState);
      if (deleteState.ok) {
        toast.success(deleteState.message ?? 'Akun pelanggan berhasil dihapus.');
        queueMicrotask(() => {
          setDeleteTarget(null);
          router.refresh();
        });
      } else if (deleteState.error) {
        toast.error(deleteState.error);
      }
    }
  }, [deleteState, router]);

  const isResetDoneForSelected =
    Boolean(selected) &&
    Boolean(state?.ok) &&
    Boolean(state?.temporaryPassword) &&
    state?.customerPhone === selected?.phone;

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = searchText.trim();
    router.push(q ? `/admin/pelanggan?q=${encodeURIComponent(q)}` : '/admin/pelanggan');
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-wrap items-center gap-3 rounded-xl border border-blue-100 bg-white p-4 shadow-sm"
      >
        <Input
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Cari nama, nomor HP (08... / +62...), atau alamat pelanggan..."
          className="min-w-[240px] flex-1"
        />
        <Button type="submit">
          <Search className="mr-1.5 size-4" />
          Cari Pelanggan
        </Button>
        {initialQuery ? (
          <Link href="/admin/pelanggan" className={buttonVariants({ variant: 'outline' })}>
            Reset
          </Link>
        ) : null}
      </form>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nama</TableHead>
              <TableHead>Nomor HP</TableHead>
              <TableHead>Alamat</TableHead>
              <TableHead>Booking</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-slate-500">
                  {initialQuery
                    ? `Tidak ditemukan pelanggan yang cocok dengan "${initialQuery}".`
                    : 'Belum ada pelanggan terdaftar.'}
                </TableCell>
              </TableRow>
            ) : (
              customers.map((customer) => (
                <TableRow key={customer.id}>
                  <TableCell className="font-medium text-slate-900">{customer.name}</TableCell>
                  <TableCell className="font-mono text-sm">{customer.phone}</TableCell>
                  <TableCell className="text-slate-600">{customer.address || '-'}</TableCell>
                  <TableCell className="text-sm text-slate-700">
                    {(customer.bookingCount ?? 0) > 0 ? (
                      <Link
                        href={`/admin/pelanggan/${encodeURIComponent(customer.id)}`}
                        className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700 hover:bg-blue-100 transition-colors"
                      >
                        {customer.bookingCount} booking
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-400">0 booking</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <UserStatusBadge status={customer.status} />
                      {customer.mustChangePassword && (
                        <Badge variant="outline">Wajib Ganti Kata Sandi</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-wrap justify-end gap-2">
                      <Link
                        href={`/admin/pelanggan/${encodeURIComponent(customer.id)}`}
                        className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      >
                        <Eye className="mr-1 size-3.5" />
                        Detail
                      </Link>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelected(customer);
                          setReason('');
                        }}
                      >
                        Reset Password
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`Hapus akun ${customer.name}`}
                        className="border-red-200 text-red-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                        onClick={() => setDeleteTarget(customer)}
                      >
                        <Trash2 className="mr-1 size-3.5" />
                        Hapus
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Buat Kata Sandi Sementara</DialogTitle>
            <DialogDescription>
              Kata sandi acak sementara akan dibuat untuk{' '}
              <strong>
                {selected?.name} ({selected?.phone})
              </strong>
              . Semua sesi masuk pelanggan saat ini akan otomatis dikeluarkan demi keamanan akun.
            </DialogDescription>
          </DialogHeader>

          {isResetDoneForSelected ? (
            <div className="space-y-4">
              <div
                role="status"
                className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950"
              >
                <p className="text-sm font-medium">
                  Salin password sementara ini sekarang. Password hanya ditampilkan{' '}
                  <strong>satu kali</strong> dan pelanggan wajib menggantinya saat masuk.
                </p>
                <p className="mt-3 rounded-md border border-amber-400 bg-white px-3 py-2 text-center font-mono text-lg font-bold tracking-wider text-slate-900">
                  {state?.temporaryPassword}
                </p>
              </div>
              <div className="flex justify-end">
                <Button type="button" onClick={() => setSelected(null)}>
                  Selesai
                </Button>
              </div>
            </div>
          ) : (
            <form action={formAction} className="space-y-4">
              <input type="hidden" name="customerId" value={selected?.id ?? ''} />

              {state?.error && !state.ok && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {state.error}
                </div>
              )}

              <Field>
                <FieldLabel htmlFor="reason">Alasan Reset Password *</FieldLabel>
                <Input
                  id="reason"
                  name="reason"
                  type="text"
                  required
                  minLength={5}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Contoh: Pelanggan lupa password saat check-in"
                />
                {state?.fieldErrors?.reason?.[0] && (
                  <FieldError>{state.fieldErrors.reason[0]}</FieldError>
                )}
              </Field>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setSelected(null)}>
                  Batal
                </Button>
                <Button type="submit" disabled={isPending}>
                  {isPending ? 'Memproses...' : 'Buat Password Sementara'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && !isDeletePending && setDeleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="size-5 shrink-0" />
              Hapus Akun Pelanggan
            </DialogTitle>
            <DialogDescription>
              Akun <strong>{deleteTarget?.name}</strong> (
              <span className="font-mono">{deleteTarget?.phone}</span>) akan dihapus permanen dari
              daftar pelanggan dan seluruh sesi masuknya dicabut.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs leading-relaxed text-amber-900">
              {(deleteTarget?.bookingCount ?? 0) > 0 ? (
                <p>
                  Pelanggan ini memiliki <strong>{deleteTarget?.bookingCount} riwayat booking</strong>
                  . Catatan booking &amp; laporan keuangan lama tetap aman tersimpan, namun jika masih
                  ada pemesanan aktif (menunggu bayar atau jadwal belum selesai), penghapusan akan
                  ditolak.
                </p>
              ) : (
                <p>
                  Akun ini belum memiliki riwayat pemesanan (0 booking) sehingga aman dihapus untuk
                  membersihkan akun yang tidak terpakai.
                </p>
              )}
            </div>

            <form action={deleteFormAction} className="space-y-4">
              <input type="hidden" name="customerId" value={deleteTarget?.id ?? ''} />

              {deleteState?.error &&
                !deleteState.ok &&
                deleteTarget !== null && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                  >
                    {deleteState.error}
                  </div>
                )}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isDeletePending}
                  onClick={() => setDeleteTarget(null)}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={isDeletePending}
                  className="bg-red-600 text-white hover:bg-red-700"
                >
                  <Trash2 className="mr-1.5 size-4" />
                  {isDeletePending ? 'Menghapus...' : 'Ya, Hapus Akun'}
                </Button>
              </div>
            </form>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
