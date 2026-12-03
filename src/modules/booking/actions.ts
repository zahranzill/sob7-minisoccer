'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getRequestMetadata } from '@/lib/request-meta';
import { isAuthError, requireAuth } from '@/modules/auth/guards';
import { createCustomerBooking } from './service';
import type { SuggestedSlot } from './schedule';

export interface CreateBookingActionState {
  ok: boolean;
  error?: string;
  code?: string;
  suggestions?: SuggestedSlot[];
}

export async function createBookingAction(
  _prevState: CreateBookingActionState | undefined,
  formData: FormData,
): Promise<CreateBookingActionState> {
  let bookingCode: string | null = null;

  try {
    const user = await requireAuth();
    const meta = await getRequestMetadata();

    const result = await createCustomerBooking(
      user,
      {
        date: String(formData.get('date') ?? ''),
        startHour: Number(formData.get('startHour') ?? -1),
        hours: Number(formData.get('hours') ?? 0),
        paymentChoice: String(formData.get('paymentChoice') ?? 'DP'),
        dpAmount: formData.get('dpAmount') ? Number(formData.get('dpAmount')) : undefined,
        acceptNoRefundPolicy: formData.get('acceptNoRefundPolicy') === 'on',
      },
      meta,
    );

    if (!result.ok) {
      return {
        ok: false,
        error: result.error,
        code: result.code,
        suggestions: result.suggestions,
      };
    }

    bookingCode = result.booking.code;
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message, code: error.code };
    }
    throw error;
  }

  revalidatePath('/jadwal');
  revalidatePath('/akun/booking');
  revalidatePath('/admin');
  revalidatePath('/admin/booking');
  revalidatePath('/admin/checkin');
  revalidatePath('/admin/pelanggan');
  redirect(`/booking/${bookingCode}/bayar`);
}
