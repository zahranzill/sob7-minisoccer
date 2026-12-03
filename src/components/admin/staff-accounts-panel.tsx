'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, KeyRound, ShieldCheck, UserCheck, UserPlus, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { formatJakartaDateTime } from '@/lib/format';
import { changePasswordAction, type ActionState } from '@/modules/auth/actions';
import {
  changeStaffPasswordByOwnerAction,
  createStaffAccountAction,
  updateStaffStatusAction,
  type StaffActionState,
} from '@/modules/admin/staff-actions';
import type { StaffAccountItem } from '@/modules/admin/staff-service';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { UserStatusBadge } from '@/components/ui/status-badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export function StaffAccountsPanel({
  accounts,
  currentOwnerId,
}: {
  accounts: StaffAccountItem[];
  currentOwnerId: string;
}) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [createRole, setCreateRole] = useState<'admin' | 'owner'>('admin');
  const [ownPasswordOpen, setOwnPasswordOpen] = useState(false);
  const [staffPasswordTarget, setStaffPasswordTarget] = useState<StaffAccountItem | null>(null);
  const [showOwnPw, setShowOwnPw] = useState(false);
  const [showStaffPw, setShowStaffPw] = useState(false);
  const handledStatesRef = useRef(new WeakSet<object>());

  const [createState, createAction, isCreating] = useActionState<
    StaffActionState | undefined,
    FormData
  >(createStaffAccountAction, undefined);
  const [statusState, statusAction, isStatusPending] = useActionState<
    StaffActionState | undefined,
    FormData
  >(updateStaffStatusAction, undefined);
  const [staffPwState, staffPwAction, isUpdatingStaffPw] = useActionState<
    StaffActionState | undefined,
    FormData
  >(changeStaffPasswordByOwnerAction, undefined);
  const [ownPwState, ownPwAction, isUpdatingOwnPw] = useActionState<
    ActionState | undefined,
    FormData
  >(changePasswordAction, undefined);

  useEffect(() => {
    const unhandled = [createState, statusState, staffPwState, ownPwState].filter(
      (s): s is StaffActionState | ActionState => Boolean(s && !handledStatesRef.current.has(s)),
    );
    if (unhandled.length === 0) return;
    for (const s of unhandled) {
      handledStatesRef.current.add(s);
    }

    const ok = unhandled.find((s) => s.ok && s.message);
    const err = unhandled.find((s) => !s.ok && s.error);
    if (ok?.message) {
      toast.success(ok.message);
      queueMicrotask(() => {
        setCreateOpen(false);
        setOwnPasswordOpen(false);
        setStaffPasswordTarget(null);
        router.refresh();
      });
    } else if (err?.error) {
      toast.error(err.error);
    }
  }, [createState, statusState, staffPwState, ownPwState, router]);

  const activeCount = accounts.filter((a) => a.status === 'ACTIVE').length;
  const ownerCount = accounts.filter((a) => a.role === 'owner').length;
  const adminCount = accounts.filter((a) => a.role === 'admin').length;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-blue-100 bg-white px-4 py-3 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Total Akun Staf</p>
          <p className="mt-1 text-2xl font-black text-slate-900">{accounts.length}</p>
        </div>
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 px-4 py-3 shadow-sm">
          <p className="text-xs font-medium text-emerald-700">Akun Aktif</p>
          <p className="mt-1 text-2xl font-black text-emerald-800">{activeCount}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 px-4 py-3 shadow-sm">
          <p className="text-xs font-medium text-amber-800">Komposisi Peran</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {ownerCount} Pemilik · {adminCount} Kasir / Admin
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <ShieldCheck className="size-4 shrink-0 text-blue-600" />
          <span>
            Pemilik dapat menambah akun Kasir / Admin, mengubah password pemilik maupun password
            admin, serta menonaktifkan akun.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="rounded-xl border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100"
            onClick={() => setOwnPasswordOpen(true)}
          >
            <KeyRound className="mr-1.5 size-4" />
            Ubah Password Pemilik (Saya)
          </Button>
          <Button
            type="button"
            className="rounded-xl shadow-sm"
            onClick={() => setCreateOpen(true)}
          >
            <UserPlus className="mr-1.5 size-4" />
            Tambah Akun Admin / Kasir
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm">
        <Table>
          <TableHeader className="bg-slate-50/80">
            <TableRow>
              <TableHead>Nama</TableHead>
              <TableHead>Nomor HP</TableHead>
              <TableHead>Peran</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Dibuat</TableHead>
              <TableHead className="text-right">Pengaturan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts.map((acc) => {
              const isSelf = acc.id === currentOwnerId;
              const nextStatus = acc.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';

              return (
                <TableRow key={acc.id} className="hover:bg-blue-50/30">
                  <TableCell className="font-medium text-slate-900">
                    {acc.name}{' '}
                    {isSelf ? (
                      <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        Anda
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="font-mono text-sm">{acc.phone}</TableCell>
                  <TableCell>
                    <Badge
                      variant={acc.role === 'owner' ? 'default' : 'secondary'}
                      className={
                        acc.role === 'owner'
                          ? 'bg-amber-600 text-white hover:bg-amber-700'
                          : undefined
                      }
                    >
                      {acc.role === 'owner' ? 'Pemilik (Owner)' : 'Kasir / Admin'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      <UserStatusBadge status={acc.status} />
                      {acc.mustChangePassword ? (
                        <Badge variant="outline">Wajib Ganti Password</Badge>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-slate-500">
                    {formatJakartaDateTime(acc.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          if (isSelf) {
                            setOwnPasswordOpen(true);
                          } else {
                            setStaffPasswordTarget(acc);
                          }
                        }}
                      >
                        <KeyRound className="mr-1 size-3.5" />
                        Ubah Password
                      </Button>

                      {!isSelf ? (
                        <form action={statusAction}>
                          <input type="hidden" name="staffId" value={acc.id} />
                          <input type="hidden" name="status" value={nextStatus} />
                          <Button
                            type="submit"
                            variant={acc.status === 'ACTIVE' ? 'destructive' : 'outline'}
                            size="sm"
                            disabled={isStatusPending}
                          >
                            {acc.status === 'ACTIVE' ? (
                              <>
                                <UserX className="mr-1 size-3.5" />
                                Nonaktifkan
                              </>
                            ) : (
                              <>
                                <UserCheck className="mr-1 size-3.5" />
                                Aktifkan
                              </>
                            )}
                          </Button>
                        </form>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Dialog Tambah Staf */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Akun Staf Baru</DialogTitle>
            <DialogDescription>
              Password staf langsung tersimpan aman secara terenkripsi dan bisa langsung digunakan
              untuk login.
            </DialogDescription>
          </DialogHeader>
          <form action={createAction} className="space-y-4">
            {createState?.error && !createState.ok ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {createState.error}
              </div>
            ) : null}

            <Field>
              <FieldLabel htmlFor="staffName">Nama Lengkap *</FieldLabel>
              <Input
                id="staffName"
                name="name"
                required
                minLength={2}
                placeholder="Nama kasir/admin"
              />
              {createState?.fieldErrors?.name?.[0] ? (
                <FieldError>{createState.fieldErrors.name[0]}</FieldError>
              ) : null}
            </Field>

            <Field>
              <FieldLabel htmlFor="staffPhone">Nomor HP *</FieldLabel>
              <Input id="staffPhone" name="phone" required placeholder="0812... atau +62812..." />
              {createState?.fieldErrors?.phone?.[0] ? (
                <FieldError>{createState.fieldErrors.phone[0]}</FieldError>
              ) : null}
            </Field>

            <Field>
              <FieldLabel htmlFor="staffPassword">Password Awal *</FieldLabel>
              <Input
                id="staffPassword"
                name="password"
                type="password"
                required
                minLength={8}
                placeholder="Minimal 8 karakter (huruf & angka)"
              />
              {createState?.fieldErrors?.password?.[0] ? (
                <FieldError>{createState.fieldErrors.password[0]}</FieldError>
              ) : null}
            </Field>

            <Field>
              <FieldLabel htmlFor="staffRole">Peran</FieldLabel>
              <select
                id="staffRole"
                name="role"
                value={createRole}
                onChange={(e) => setCreateRole(e.target.value as 'admin' | 'owner')}
                className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="admin">Kasir / Admin (Operasional &amp; Check-in)</option>
                <option value="owner">Pemilik (Akses Penuh)</option>
              </select>
            </Field>

            {createRole === 'owner' ? (
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input type="checkbox" name="mustChangePassword" defaultChecked />
                <span>Wajibkan pemilik ini mengganti password saat login pertama kali</span>
              </label>
            ) : (
              <p className="rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2 text-xs text-slate-600">
                Password akun Kasir / Admin diatur sepenuhnya oleh Pemilik (Owner) melalui halaman
                ini.
              </p>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={isCreating}>
                {isCreating ? 'Menyimpan...' : 'Buat Akun'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Ubah Password Akun Pemilik Sendiri */}
      <Dialog open={ownPasswordOpen} onOpenChange={setOwnPasswordOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ubah Password Pemilik (Akun Anda)</DialogTitle>
            <DialogDescription>
              Masukkan password Anda saat ini lalu buat password baru (minimal 8 karakter dengan
              kombinasi huruf dan angka).
            </DialogDescription>
          </DialogHeader>
          <form action={ownPwAction} className="space-y-4">
            {ownPwState?.error && !ownPwState.ok ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {ownPwState.error}
              </div>
            ) : null}

            <Field>
              <FieldLabel htmlFor="ownerCurrentPw">Password Saat Ini *</FieldLabel>
              <div className="relative">
                <Input
                  id="ownerCurrentPw"
                  name="currentPassword"
                  type={showOwnPw ? 'text' : 'password'}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowOwnPw((v) => !v)}
                  aria-label={showOwnPw ? 'Sembunyikan password' : 'Lihat password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showOwnPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {ownPwState?.fieldErrors?.currentPassword?.[0] ? (
                <FieldError>{ownPwState.fieldErrors.currentPassword[0]}</FieldError>
              ) : null}
            </Field>

            <Field>
              <FieldLabel htmlFor="ownerNewPw">Password Baru *</FieldLabel>
              <Input
                id="ownerNewPw"
                name="newPassword"
                type={showOwnPw ? 'text' : 'password'}
                required
                minLength={8}
                placeholder="Minimal 8 karakter (huruf & angka)"
              />
              {ownPwState?.fieldErrors?.newPassword?.[0] ? (
                <FieldError>{ownPwState.fieldErrors.newPassword[0]}</FieldError>
              ) : null}
            </Field>

            <Field>
              <FieldLabel htmlFor="ownerConfirmPw">Ulangi Password Baru *</FieldLabel>
              <Input
                id="ownerConfirmPw"
                name="confirmNewPassword"
                type={showOwnPw ? 'text' : 'password'}
                required
                minLength={8}
              />
              {ownPwState?.fieldErrors?.confirmNewPassword?.[0] ? (
                <FieldError>{ownPwState.fieldErrors.confirmNewPassword[0]}</FieldError>
              ) : null}
            </Field>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOwnPasswordOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={isUpdatingOwnPw}>
                {isUpdatingOwnPw ? 'Menyimpan...' : 'Simpan Password Baru'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Ubah Password Akun Staf (Admin / Kasir) oleh Owner */}
      <Dialog
        open={staffPasswordTarget !== null}
        onOpenChange={(open) => !open && setStaffPasswordTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ubah Password untuk {staffPasswordTarget?.name}</DialogTitle>
            <DialogDescription>
              Atur password baru untuk akun{' '}
              {staffPasswordTarget?.role === 'owner' ? 'Pemilik' : 'Kasir / Admin'} (
              {staffPasswordTarget?.phone}). Sesi login lama staf tersebut akan otomatis keluar demi
              keamanan.
            </DialogDescription>
          </DialogHeader>
          {staffPasswordTarget ? (
            <form action={staffPwAction} className="space-y-4">
              <input type="hidden" name="staffId" value={staffPasswordTarget.id} />

              {staffPwState?.error && !staffPwState.ok ? (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {staffPwState.error}
                </div>
              ) : null}

              <Field>
                <FieldLabel htmlFor="targetNewPw">Password Baru *</FieldLabel>
                <div className="relative">
                  <Input
                    id="targetNewPw"
                    name="newPassword"
                    type={showStaffPw ? 'text' : 'password'}
                    required
                    minLength={8}
                    placeholder="Minimal 8 karakter (huruf & angka)"
                  />
                  <button
                    type="button"
                    onClick={() => setShowStaffPw((v) => !v)}
                    aria-label={showStaffPw ? 'Sembunyikan password' : 'Lihat password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showStaffPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {staffPwState?.fieldErrors?.newPassword?.[0] ? (
                  <FieldError>{staffPwState.fieldErrors.newPassword[0]}</FieldError>
                ) : null}
              </Field>

              <Field>
                <FieldLabel htmlFor="targetConfirmPw">Ulangi Password Baru *</FieldLabel>
                <Input
                  id="targetConfirmPw"
                  name="confirmNewPassword"
                  type={showStaffPw ? 'text' : 'password'}
                  required
                  minLength={8}
                />
                {staffPwState?.fieldErrors?.confirmNewPassword?.[0] ? (
                  <FieldError>{staffPwState.fieldErrors.confirmNewPassword[0]}</FieldError>
                ) : null}
              </Field>

              {staffPasswordTarget.role === 'owner' ? (
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" name="mustChangePassword" />
                  <span>Minta akun Pemilik mengganti password ini saat login berikutnya</span>
                </label>
              ) : null}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStaffPasswordTarget(null)}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={isUpdatingStaffPw}>
                  {isUpdatingStaffPw ? 'Menyimpan...' : 'Simpan Password Staf'}
                </Button>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
