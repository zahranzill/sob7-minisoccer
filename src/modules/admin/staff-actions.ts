'use server';

import { revalidatePath } from 'next/cache';
import { getRequestMetadata } from '@/lib/request-meta';
import { isAuthError, requireRole } from '@/modules/auth/guards';
import {
  changeStaffPasswordByOwner,
  createStaffAccount,
  updateStaffRole,
  updateStaffStatus,
} from './staff-service';

export interface StaffActionState {
  ok: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[]>;
}

export async function createStaffAccountAction(
  _prevState: StaffActionState | undefined,
  formData: FormData,
): Promise<StaffActionState> {
  try {
    const owner = await requireRole(['owner']);
    const meta = await getRequestMetadata();

    const result = await createStaffAccount(
      owner,
      {
        name: String(formData.get('name') ?? ''),
        phone: String(formData.get('phone') ?? ''),
        password: String(formData.get('password') ?? ''),
        role: String(formData.get('role') ?? 'admin'),
        mustChangePassword: formData.get('mustChangePassword') === 'on',
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
    }

    revalidatePath('/admin/akun');
    return {
      ok: true,
      message: `Akun ${result.data.role === 'owner' ? 'Pemilik' : 'Admin / Kasir'} atas nama ${result.data.name} berhasil ditambahkan.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function updateStaffRoleAction(
  _prevState: StaffActionState | undefined,
  formData: FormData,
): Promise<StaffActionState> {
  try {
    const owner = await requireRole(['owner']);
    const meta = await getRequestMetadata();

    const result = await updateStaffRole(
      owner,
      {
        staffId: String(formData.get('staffId') ?? ''),
        role: String(formData.get('role') ?? ''),
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    revalidatePath('/admin/akun');
    return {
      ok: true,
      message: `Peran ${result.data.name} diperbarui.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function updateStaffStatusAction(
  _prevState: StaffActionState | undefined,
  formData: FormData,
): Promise<StaffActionState> {
  try {
    const owner = await requireRole(['owner']);
    const meta = await getRequestMetadata();

    const result = await updateStaffStatus(
      owner,
      {
        staffId: String(formData.get('staffId') ?? ''),
        status: String(formData.get('status') ?? ''),
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error };
    }

    revalidatePath('/admin/akun');
    return {
      ok: true,
      message: `Status akun ${result.data.name} diubah menjadi ${result.data.status === 'ACTIVE' ? 'Aktif' : 'Nonaktif'}.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function changeStaffPasswordByOwnerAction(
  _prevState: StaffActionState | undefined,
  formData: FormData,
): Promise<StaffActionState> {
  try {
    const owner = await requireRole(['owner']);
    const meta = await getRequestMetadata();

    const result = await changeStaffPasswordByOwner(
      owner,
      {
        staffId: String(formData.get('staffId') ?? ''),
        newPassword: String(formData.get('newPassword') ?? ''),
        confirmNewPassword: String(formData.get('confirmNewPassword') ?? ''),
        mustChangePassword: formData.get('mustChangePassword') === 'on',
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
    }

    revalidatePath('/admin/akun');
    return {
      ok: true,
      message: `Password untuk ${result.data.name} berhasil diperbarui.`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}
