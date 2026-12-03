import { Suspense } from 'react';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { OwnerGuard } from '@/components/auth/route-guards';
import { getVenueSettings } from '@/modules/venue/service';
import { DpSettingsForm } from '@/components/admin/settings/dp-settings-form';

async function DpContent() {
  const settings = await getVenueSettings();
  return <DpSettingsForm settings={settings} />;
}

export default function AdminDpPage() {
  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow="Kebijakan Pembayaran"
        title="Pengaturan DP & Aturan Booking"
        description="Atur batas minimum DP, waktu tunggu pembayaran otomatis, batas pelunasan, serta durasi maksimal pemesanan."
      />
      <Suspense fallback={<div className="text-sm text-slate-500">Memuat pengaturan DP...</div>}>
        <OwnerGuard nextPath="/admin/pengaturan/dp">
          <DpContent />
        </OwnerGuard>
      </Suspense>
    </div>
  );
}
