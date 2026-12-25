'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getRequestMetadata } from '@/lib/request-meta';
import { isNoRefereeValue } from '@/lib/labels';
import { isAuthError, requireRole } from '@/modules/auth/guards';
import type { SuggestedSlot } from '@/modules/booking/schedule';
import {
  cancelBookingByAdmin,
  checkInBooking,
  completeBookingByAdmin,
  confirmManualTransferPayment,
  createBlackoutSlot,
  createWalkinBooking,
  deleteBlackoutSlot,
  markNoShowBooking,
  recordCashPayment,
  rejectManualTransferProof,
  rescheduleBookingByAdmin,
  settleCashAndCheckIn,
  updateBookingReferee,
  updatePaymentMethodByAdmin,
  type AdminBookingItem,
  type CashierPaymentChannel,
} from './booking-service';

export interface AdminActionState {
  ok: boolean;
  error?: string;
  message?: string;
  bookingCode?: string;
  updatedBooking?: AdminBookingItem;
  fieldErrors?: Record<string, string[]>;
  suggestions?: SuggestedSlot[];
}

function revalidateAdminPaths(bookingCode?: string) {
  revalidatePath('/admin');
  revalidatePath('/admin/jadwal');
  revalidatePath('/admin/booking');
  revalidatePath('/admin/checkin');
  revalidatePath('/admin/laporan');
  revalidatePath('/admin/pemeliharaan');
  revalidatePath('/admin/wasit');
  revalidatePath('/admin/pelanggan');
  revalidatePath('/admin/kantin');
  revalidatePath('/admin/stok-air');
  revalidatePath('/');
  revalidatePath('/jadwal');
  revalidatePath('/akun/booking');
  if (bookingCode) {
    revalidatePath(`/admin/booking/${encodeURIComponent(bookingCode)}`);
    revalidatePath(`/booking/${encodeURIComponent(bookingCode)}`);
    revalidatePath(`/booking/${encodeURIComponent(bookingCode)}/bayar`);
  }
}

function parseCashierMethod(raw: FormDataEntryValue | null): CashierPaymentChannel {
  const value = String(raw ?? 'cash').trim();
  if (value === 'transfer') return 'transfer';
  if (value === 'qris') return 'qris';
  return 'cash';
}

export async function createWalkinBookingAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();
    const rawMethod = String(formData.get('paymentMethod') ?? '').trim();
    if (rawMethod !== 'cash' && rawMethod !== 'transfer' && rawMethod !== 'qris') {
      return {
        ok: false,
        error:
          'Pilih metode pembayaran terlebih dahulu (Tunai di Kasir atau Transfer Bank Manual).',
      };
    }

    const result = await createWalkinBooking(
      actor,
      {
        date: String(formData.get('date') ?? ''),
        startHour: formData.get('startHour'),
        hours: formData.get('hours'),
        customerName: String(formData.get('customerName') ?? ''),
        customerPhone: String(formData.get('customerPhone') ?? ''),
        paymentChoice: String(formData.get('paymentChoice') ?? 'FULL'),
        paymentMethod: rawMethod,
        cashAmount: formData.get('cashAmount'),
        notes: String(formData.get('notes') ?? '').trim() || undefined,
      },
      meta,
    );

    if (!result.ok) {
      return {
        ok: false,
        error: result.error,
        fieldErrors: result.fieldErrors,
        suggestions: result.suggestions,
      };
    }

    revalidateAdminPaths(result.data.code);
    redirect(
      `/admin/booking/${encodeURIComponent(result.data.code)}?created=walkin&method=${rawMethod}`,
    );
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function createBlackoutAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();

    const result = await createBlackoutSlot(
      actor,
      {
        date: String(formData.get('date') ?? ''),
        startHour: formData.get('startHour'),
        hours: formData.get('hours'),
        reason: String(formData.get('reason') ?? ''),
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
    }

    revalidateAdminPaths();
    return { ok: true, message: 'Slot berhasil diblokir.' };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function deleteBlackoutAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();
    const blackoutId = String(formData.get('blackoutId') ?? '').trim();

    const result = await deleteBlackoutSlot(actor, blackoutId, meta);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    revalidateAdminPaths();
    return { ok: true, message: 'Blokir slot berhasil dibuka.' };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function recordCashPaymentAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();
    const bookingCode = String(formData.get('bookingCode') ?? '').trim();
    const markFull = formData.get('markFull') === '1' || formData.get('markFull') === 'true';
    const paymentMethod = parseCashierMethod(formData.get('paymentMethod'));

    const result = await recordCashPayment(
      actor,
      {
        bookingCode,
        paymentMethod,
        amount: formData.get('amount'),
        markFull,
        notes: String(formData.get('notes') ?? '').trim() || undefined,
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    const methodText =
      paymentMethod === 'transfer' ? 'transfer bank' : paymentMethod === 'qris' ? 'QRIS' : 'tunai';
    revalidateAdminPaths(result.data.booking.code);
    return {
      ok: true,
      bookingCode: result.data.booking.code,
      updatedBooking: result.data.booking,
      message: `Pembayaran ${methodText} untuk ${result.data.booking.code} berhasil dicatat (${result.data.booking.paymentStatus}).`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function checkInBookingAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();
    const bookingCode = String(formData.get('bookingCode') ?? '').trim();
    const refereeName = String(formData.get('refereeName') ?? '').trim() || undefined;

    const result = await checkInBooking(actor, bookingCode, meta, undefined, refereeName);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    revalidateAdminPaths(result.data.code);
    return {
      ok: true,
      bookingCode: result.data.code,
      updatedBooking: result.data,
      message: result.data.refereeName
        ? isNoRefereeValue(result.data.refereeName)
          ? `Booking ${result.data.code} berhasil check-in (Tanpa Wasit).`
          : `Booking ${result.data.code} berhasil check-in (Wasit: ${result.data.refereeName}).`
        : `Booking ${result.data.code} berhasil check-in.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function settleAndCheckInAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();
    const bookingCode = String(formData.get('bookingCode') ?? '').trim();
    const rawAmount = formData.get('cashAmount');
    const parsedAmount = rawAmount ? Number(rawAmount) : undefined;
    const paymentMethod = parseCashierMethod(formData.get('paymentMethod'));
    const refereeName = String(formData.get('refereeName') ?? '').trim() || undefined;

    const result = await settleCashAndCheckIn(
      actor,
      bookingCode,
      Number.isFinite(parsedAmount) && parsedAmount! > 0 ? Math.trunc(parsedAmount!) : undefined,
      meta,
      undefined,
      paymentMethod,
      refereeName,
    );
    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    const methodText =
      paymentMethod === 'transfer' ? 'transfer bank' : paymentMethod === 'qris' ? 'QRIS' : 'tunai';
    revalidateAdminPaths(result.data.code);
    return {
      ok: true,
      bookingCode: result.data.code,
      updatedBooking: result.data,
      message: result.data.refereeName
        ? isNoRefereeValue(result.data.refereeName)
          ? `Pelunasan ${methodText} dicatat dan booking ${result.data.code} berhasil check-in (Tanpa Wasit).`
          : `Pelunasan ${methodText} dicatat dan booking ${result.data.code} berhasil check-in (Wasit: ${result.data.refereeName}).`
        : `Pelunasan ${methodText} dicatat dan booking ${result.data.code} berhasil check-in.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function updateBookingRefereeAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();
    const bookingCode = String(formData.get('bookingCode') ?? '').trim();
    const refereeName = String(formData.get('refereeName') ?? '').trim();

    const result = await updateBookingReferee(actor, bookingCode, refereeName, meta);
    if (!result.ok) {
      return {
        ok: false,
        error: result.error,
        fieldErrors: result.fieldErrors,
      };
    }

    revalidateAdminPaths(result.data.code);
    return {
      ok: true,
      bookingCode: result.data.code,
      updatedBooking: result.data,
      message: result.data.refereeName
        ? isNoRefereeValue(result.data.refereeName)
          ? `Booking ${result.data.code} dicatat tidak memakai wasit.`
          : `Wasit pertandingan ${result.data.code} diperbarui menjadi ${result.data.refereeName}.`
        : `Nama wasit untuk booking ${result.data.code} dikosongkan.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function markNoShowAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();
    const bookingCode = String(formData.get('bookingCode') ?? '').trim();
    const reason = String(formData.get('reason') ?? 'Pelanggan tidak hadir').trim();

    const result = await markNoShowBooking(actor, bookingCode, reason, meta);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    revalidateAdminPaths(result.data.code);
    return {
      ok: true,
      bookingCode: result.data.code,
      message: `Booking ${result.data.code} ditandai NO_SHOW.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function completeBookingAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();
    const bookingCode = String(formData.get('bookingCode') ?? '').trim();

    const result = await completeBookingByAdmin(actor, bookingCode, meta);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    revalidateAdminPaths(result.data.code);
    return {
      ok: true,
      bookingCode: result.data.code,
      message: `Booking ${result.data.code} ditandai selesai (COMPLETED).`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function cancelBookingAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();

    const result = await cancelBookingByAdmin(
      actor,
      {
        bookingCode: String(formData.get('bookingCode') ?? ''),
        reason: String(formData.get('reason') ?? ''),
        confirmNoRefund: formData.get('confirmNoRefund') === 'on',
      },
      meta,
    );

    if (!result.ok) {
      return {
        ok: false,
        error: result.error,
        fieldErrors: result.fieldErrors,
      };
    }

    revalidateAdminPaths(result.data.code);
    return {
      ok: true,
      bookingCode: result.data.code,
      message: `Booking ${result.data.code} dibatalkan (tanpa refund) dan slot dibuka kembali.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function confirmManualTransferAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();

    const result = await confirmManualTransferPayment(
      actor,
      {
        bookingCode: String(formData.get('bookingCode') ?? '').trim(),
        paymentId: String(formData.get('paymentId') ?? '').trim(),
        notes: String(formData.get('notes') ?? '').trim() || undefined,
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    revalidateAdminPaths(result.data.booking.code);
    return {
      ok: true,
      bookingCode: result.data.booking.code,
      updatedBooking: result.data.booking,
      message: `Bukti transfer untuk ${result.data.booking.code} telah dikonfirmasi (${result.data.booking.paymentStatus}).`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function rejectManualTransferAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();

    const result = await rejectManualTransferProof(
      actor,
      {
        bookingCode: String(formData.get('bookingCode') ?? '').trim(),
        paymentId: String(formData.get('paymentId') ?? '').trim(),
        reason: String(formData.get('reason') ?? '').trim(),
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    revalidateAdminPaths(result.data.booking.code);
    return {
      ok: true,
      bookingCode: result.data.booking.code,
      updatedBooking: result.data.booking,
      message: `Bukti transfer untuk ${result.data.booking.code} ditolak dan pelanggan diminta mengunggah ulang.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function rescheduleBookingAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin']);
    const meta = await getRequestMetadata();

    const result = await rescheduleBookingByAdmin(
      actor,
      {
        bookingCode: String(formData.get('bookingCode') ?? '').trim(),
        date: String(formData.get('date') ?? '').trim(),
        startHour: formData.get('startHour'),
        hours: formData.get('hours'),
        reason: String(formData.get('reason') ?? '').trim() || undefined,
      },
      meta,
    );

    if (!result.ok) {
      return {
        ok: false,
        error: result.error,
        fieldErrors: result.fieldErrors,
      };
    }

    revalidateAdminPaths(result.data.code);
    return {
      ok: true,
      bookingCode: result.data.code,
      updatedBooking: result.data,
      message: `Jadwal booking ${result.data.code} berhasil dipindahkan.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function updatePaymentMethodAction(
  _prevState: AdminActionState | undefined,
  formData: FormData,
): Promise<AdminActionState> {
  try {
    const actor = await requireRole(['admin']);
    const meta = await getRequestMetadata();
    const paymentMethod = parseCashierMethod(formData.get('paymentMethod'));

    const result = await updatePaymentMethodByAdmin(
      actor,
      {
        bookingCode: String(formData.get('bookingCode') ?? '').trim(),
        paymentId: String(formData.get('paymentId') ?? '').trim(),
        paymentMethod,
        reason: String(formData.get('reason') ?? '').trim() || undefined,
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    const methodText =
      paymentMethod === 'transfer' ? 'Transfer Bank' : paymentMethod === 'qris' ? 'QRIS' : 'Tunai';
    revalidateAdminPaths(result.data.booking.code);
    return {
      ok: true,
      bookingCode: result.data.booking.code,
      updatedBooking: result.data.booking,
      message: `Metode pembayaran ${result.data.booking.code} berhasil diubah menjadi ${methodText}. Laporan otomatis disinkronkan.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}
