'use server';

import { revalidatePath } from 'next/cache';
import { getRequestMetadata } from '@/lib/request-meta';
import { isAuthError, requireRole } from '@/modules/auth/guards';
import type { ActionState } from '@/modules/auth/actions';
import {
  deleteHoliday,
  publishPricingSchedule,
  updateDpAndBookingSettings,
  updateOperatingHours,
  updateVenueSettings,
  upsertHoliday,
} from './service';
import { DEFAULT_OWNER_BANK_ACCOUNT } from './types';

function splitLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export async function updateVenueSettingsAction(
  _prevState: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await requireRole(['owner']);
    const meta = await getRequestMetadata();

    const latRaw = String(formData.get('lat') ?? '').trim();
    const lngRaw = String(formData.get('lng') ?? '').trim();

    const result = await updateVenueSettings(
      actor,
      {
        name: String(formData.get('name') ?? ''),
        address: String(formData.get('address') ?? ''),
        description: String(formData.get('description') ?? ''),
        lat: latRaw === '' ? null : Number(latRaw),
        lng: lngRaw === '' ? null : Number(lngRaw),
        mapUrl: String(formData.get('mapUrl') ?? ''),
        photos: splitLines(String(formData.get('photos') ?? '')),
        facilities: splitLines(String(formData.get('facilities') ?? '')),
        whatsappNumber: String(formData.get('whatsappNumber') ?? '6285284661686'),
        bankName: String(formData.get('bankName') ?? DEFAULT_OWNER_BANK_ACCOUNT.bankName),
        bankAccountNumber: String(
          formData.get('bankAccountNumber') ?? DEFAULT_OWNER_BANK_ACCOUNT.accountNumber,
        ),
        bankAccountHolder: String(
          formData.get('bankAccountHolder') ?? DEFAULT_OWNER_BANK_ACCOUNT.accountHolder,
        ),
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
    }

    revalidatePath('/admin/pengaturan/venue');
    revalidatePath('/');
    return { ok: true, message: 'Pengaturan venue berhasil disimpan dan dicatat ke audit log.' };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function updateDpSettingsAction(
  _prevState: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await requireRole(['owner']);
    const meta = await getRequestMetadata();

    const rawNightDp = formData.get('dpNightMinAmount');
    const result = await updateDpAndBookingSettings(
      actor,
      {
        dpMode: String(formData.get('dpMode') ?? 'FIXED'),
        dpMinPercent: Number(formData.get('dpMinPercent') ?? 30),
        dpMinAmount: Number(formData.get('dpMinAmount') ?? 0),
        dpNightMinAmount: rawNightDp ? Number(rawNightDp) : undefined,
        settlementDeadlineHours: Number(formData.get('settlementDeadlineHours') ?? 0),
        holdMinutes: Number(formData.get('holdMinutes') ?? 0),
        minBookingHours: Number(formData.get('minBookingHours') ?? 1),
        maxBookingHours: Number(formData.get('maxBookingHours') ?? 3),
        maxAdvanceDays: Number(formData.get('maxAdvanceDays') ?? 30),
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
    }

    revalidatePath('/admin/pengaturan/dp');
    revalidatePath('/');
    revalidatePath('/jadwal');
    revalidatePath('/kebijakan');
    revalidatePath('/booking/baru');
    return { ok: true, message: 'Pengaturan DP & aturan pemesanan berhasil disimpan.' };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function updateOperatingHoursAction(
  _prevState: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await requireRole(['owner']);
    const meta = await getRequestMetadata();

    const payload = Array.from({ length: 7 }, (_, day) => ({
      dayOfWeek: day,
      isOpen: formData.get(`isOpen_${day}`) === 'on',
      openTime: String(formData.get(`openTime_${day}`) ?? '07:00'),
      closeTime: String(formData.get(`closeTime_${day}`) ?? '23:00'),
    }));

    const result = await updateOperatingHours(actor, payload, meta);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    revalidatePath('/admin/pengaturan/harga');
    return { ok: true, message: 'Jam operasional berhasil diperbarui.' };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function publishPricingScheduleAction(
  _prevState: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await requireRole(['owner']);
    const meta = await getRequestMetadata();

    const rawRulesJson = String(formData.get('rulesJson') ?? '[]');
    let parsedRules: unknown = [];
    try {
      parsedRules = JSON.parse(rawRulesJson);
    } catch {
      return { ok: false, error: 'Format segmen tarif tidak valid.' };
    }

    const result = await publishPricingSchedule(
      actor,
      {
        dayType: String(formData.get('dayType') ?? 'ALL'),
        effectiveFrom: String(formData.get('effectiveFrom') ?? ''),
        rules: parsedRules,
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
    }

    revalidatePath('/admin/pengaturan/harga');
    return {
      ok: true,
      message: 'Jadwal tarif baru berhasil disimpan tanpa mengubah booking yang sudah ada.',
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function upsertHolidayAction(
  _prevState: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await requireRole(['owner']);
    const meta = await getRequestMetadata();

    const result = await upsertHoliday(
      actor,
      {
        holidayDate: String(formData.get('holidayDate') ?? ''),
        name: String(formData.get('name') ?? ''),
        isActive: true,
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
    }

    revalidatePath('/admin/pengaturan/harga');
    return { ok: true, message: 'Hari libur berhasil ditambahkan.' };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function deleteHolidayAction(formData: FormData): Promise<void> {
  const actor = await requireRole(['owner']);
  const meta = await getRequestMetadata();
  const id = String(formData.get('id') ?? '');
  if (id) {
    await deleteHoliday(actor, id, meta);
    revalidatePath('/admin/pengaturan/harga');
  }
}
