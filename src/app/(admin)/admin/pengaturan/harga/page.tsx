import { Suspense } from 'react';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { OwnerGuard } from '@/components/auth/route-guards';
import { getHolidays, getOperatingHours, getPricingRules } from '@/modules/venue/service';
import { PricingSettingsPanel } from '@/components/admin/settings/pricing-settings-panel';

async function HargaContent() {
  const [pricingRules, operatingHours, holidays] = await Promise.all([
    getPricingRules(),
    getOperatingHours(),
    getHolidays(),
  ]);
  return (
    <PricingSettingsPanel
      pricingRules={pricingRules}
      operatingHours={operatingHours}
      holidays={holidays}
    />
  );
}

export default function AdminHargaPage() {
  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow="Pengaturan Tarif & Jam Buka"
        title="Pengaturan Harga & Operasional"
        description="Kelola tarif sewa per jam, jam buka-tutup mingguan, dan daftar hari libur nasional."
      />
      <Suspense fallback={<div className="text-sm text-slate-500">Memuat pengaturan harga...</div>}>
        <OwnerGuard nextPath="/admin/pengaturan/harga">
          <HargaContent />
        </OwnerGuard>
      </Suspense>
    </div>
  );
}
