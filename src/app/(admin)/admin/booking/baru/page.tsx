import { Suspense } from 'react';
import { requirePageRole } from '@/modules/auth/guards';
import { getJakartaParts } from '@/modules/booking/pricing';
import { getDayScheduleFromDb } from '@/modules/booking/schedule';
import { getVenueSettings } from '@/modules/venue/service';
import { DEFAULT_OWNER_BANK_ACCOUNT } from '@/modules/venue/types';
import { AdminPageBanner } from '@/components/admin/admin-page-banner';
import { WalkinBookingForm } from '@/components/admin/walkin-booking-form';
import { AdminOnlyForbidden } from '@/components/auth/route-guards';

async function AdminBookingBaruContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ date?: string; hour?: string }>;
}) {
  const check = await requirePageRole(['admin'], '/admin/booking/baru');
  if (!check.authorized) {
    return <AdminOnlyForbidden />;
  }

  const sp = await searchParamsPromise;
  const now = new Date();
  const todayDate = getJakartaParts(now).localDate;
  const initialDate = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayDate;
  const parsedHour = sp.hour !== undefined ? Number(sp.hour) : NaN;
  const initialHour =
    Number.isInteger(parsedHour) && parsedHour >= 0 && parsedHour <= 23 ? parsedHour : null;

  const [initialSchedule, venueSettings] = await Promise.all([
    getDayScheduleFromDb(initialDate, undefined, now),
    getVenueSettings().catch(() => null),
  ]);

  const ownerBankAccount = {
    bankName: venueSettings?.bankName?.trim() || DEFAULT_OWNER_BANK_ACCOUNT.bankName,
    bankAccountNumber:
      venueSettings?.bankAccountNumber?.trim() || DEFAULT_OWNER_BANK_ACCOUNT.accountNumber,
    bankAccountHolder:
      venueSettings?.bankAccountHolder?.trim() || DEFAULT_OWNER_BANK_ACCOUNT.accountHolder,
  };

  return (
    <div className="space-y-6">
      <AdminPageBanner
        eyebrow="Transaksi Langsung di Lokasi"
        title="Booking di Tempat (Kasir)"
        description="Catat pemesanan pelanggan langsung di kasir lengkap dengan pencarian nomor HP, pilih slot per sesi waktu, serta pembayaran Tunai, Transfer Bank, atau QRIS otomatis."
        backHref="/admin/jadwal"
        backLabel="Kembali ke Kalender Jadwal"
      />

      <WalkinBookingForm
        initialDate={initialDate}
        initialHour={initialHour}
        initialSchedule={initialSchedule}
        todayDate={todayDate}
        ownerBankAccount={ownerBankAccount}
      />
    </div>
  );
}

export default function AdminBookingBaruPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; hour?: string }>;
}) {
  return (
    <Suspense
      fallback={<div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />}
    >
      <AdminBookingBaruContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
