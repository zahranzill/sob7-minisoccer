import { Suspense } from 'react';
import { KeyRound, ShieldCheck, UserCircle2 } from 'lucide-react';
import { requirePageAuth } from '@/modules/auth/guards';
import { ChangePasswordForm } from '@/components/auth/change-password-form';
import { ProfileEditForm } from '@/components/auth/profile-edit-form';
import { Badge } from '@/components/ui/badge';

async function ProfilContent() {
  const user = await requirePageAuth('/akun/profil', { allowMustChangePassword: true });

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm lg:col-span-7">
        <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 to-sky-400" />
        <div className="space-y-5 p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <UserCircle2 className="size-5" />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">Informasi Akun</h2>
                <p className="text-xs text-slate-500">Data kontak &amp; nama tim pemesan</p>
              </div>
            </div>
            <Badge className="bg-blue-50 font-bold uppercase text-blue-700 hover:bg-blue-100">
              {user.role}
            </Badge>
          </div>
          <ProfileEditForm name={user.name} phone={user.phone} address={user.address} />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm lg:col-span-5">
        <div className="h-1.5 w-full bg-gradient-to-r from-emerald-500 to-blue-600" />
        <div className="space-y-5 p-6">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <KeyRound className="size-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Ubah Password</h2>
              <p className="text-xs text-slate-500">Jaga keamanan akun pemain Anda</p>
            </div>
          </div>
          <ChangePasswordForm mustChangePassword={user.mustChangePassword} />
        </div>
      </div>
    </div>
  );
}

export default function AkunProfilPage() {
  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#020817] via-[#0a1d56] to-[#1d4ed8] p-6 text-white shadow-xl shadow-blue-950/15 sm:p-7">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-200">
              <ShieldCheck className="size-3 text-emerald-300" />
              Akun Pemain SOB.7
            </span>
            <h1 className="font-display text-2xl font-black tracking-tight sm:text-3xl">
              Profil Saya
            </h1>
            <p className="max-w-xl text-xs leading-relaxed text-blue-100/90 sm:text-sm">
              Perbarui data kontak WhatsApp untuk konfirmasi jadwal dan amankan kata sandi Anda.
            </p>
          </div>
        </div>
      </div>

      <Suspense
        fallback={
          <div className="rounded-2xl border border-blue-100 bg-white p-6 text-sm text-slate-500 shadow-sm">
            Memuat profil...
          </div>
        }
      >
        <ProfilContent />
      </Suspense>
    </div>
  );
}
