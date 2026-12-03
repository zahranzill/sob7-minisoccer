import { Suspense } from 'react';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { OwnerGuard } from '@/components/auth/route-guards';
import { getVenueSettings } from '@/modules/venue/service';
import { VenueSettingsForm } from '@/components/admin/settings/venue-settings-form';

async function VenueContent() {
  const settings = await getVenueSettings();
  return <VenueSettingsForm settings={settings} />;
}

export default function AdminVenuePage() {
  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow="Identitas Lapangan"
        title="Pengaturan Venue"
        description="Kelola nama, alamat lengkap, nomor WhatsApp Admin, daftar fasilitas, dan lokasi peta SOB.7 Mini Soccer."
      />
      <Suspense fallback={<div className="text-sm text-slate-500">Memuat pengaturan venue...</div>}>
        <OwnerGuard nextPath="/admin/pengaturan/venue">
          <VenueContent />
        </OwnerGuard>
      </Suspense>
    </div>
  );
}
