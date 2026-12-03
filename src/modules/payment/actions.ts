'use server';

import { redirect } from 'next/navigation';
import { getRequestMetadata } from '@/lib/request-meta';
import { requireAuth } from '@/modules/auth/guards';
import { createOrGetPaymentCharge } from './service';

export async function startSettlementPaymentAction(formData: FormData): Promise<void> {
  const user = await requireAuth();
  const meta = await getRequestMetadata();
  const bookingCode = String(formData.get('bookingCode') ?? '').trim();

  if (!bookingCode) {
    redirect('/akun/booking');
  }

  const result = await createOrGetPaymentCharge(user, bookingCode, {
    requestedType: 'PELUNASAN',
    meta,
  });

  if (!result.ok) {
    redirect(
      `/booking/${encodeURIComponent(bookingCode)}?payError=${encodeURIComponent(result.error)}`,
    );
  }

  redirect(`/booking/${encodeURIComponent(bookingCode)}/bayar?type=PELUNASAN`);
}
