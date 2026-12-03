'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getRequestMetadata } from '@/lib/request-meta';
import { sanitizeRedirectPath } from '@/lib/redirect';
import { isAuthError, requireAuth, requireRole } from './guards';
import {
  adminResetCustomerPassword,
  authenticateUser,
  changeOwnPassword,
  registerCustomer,
  updateOwnProfile,
} from './service';
import {
  clearSessionCookie,
  readSessionCookie,
  revokeSessionByToken,
  setSessionCookie,
} from './session';

export interface ActionState {
  ok: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[]>;
}

export interface AdminResetActionState extends ActionState {
  temporaryPassword?: string;
  customerName?: string;
  customerPhone?: string;
}

export async function registerAction(
  _prevState: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const meta = await getRequestMetadata();
  const payload = {
    name: String(formData.get('name') ?? ''),
    address: String(formData.get('address') ?? ''),
    phone: String(formData.get('phone') ?? ''),
    phoneConfirm: String(formData.get('phoneConfirm') ?? ''),
    password: String(formData.get('password') ?? ''),
    acceptPolicy: formData.get('acceptPolicy') === 'on',
  };

  const result = await registerCustomer(payload, meta);
  if (!result.ok) {
    return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
  }

  await setSessionCookie(result.session.rawToken, result.session.expiresAt);
  const nextPath = sanitizeRedirectPath(String(formData.get('next') ?? ''), '/');
  redirect(nextPath);
}

export async function loginAction(
  _prevState: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  const meta = await getRequestMetadata();
  const rawNext = String(formData.get('next') ?? '');
  const result = await authenticateUser(
    {
      phone: String(formData.get('phone') ?? ''),
      password: String(formData.get('password') ?? ''),
      next: rawNext,
      rememberMe: formData.get('rememberMe') === 'on',
    },
    meta,
  );

  if (!result.ok) {
    return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
  }

  await setSessionCookie(result.session.rawToken, result.session.expiresAt);

  const isStaff = result.user.role === 'admin' || result.user.role === 'owner';

  if (result.user.mustChangePassword && result.user.role !== 'admin') {
    redirect(
      result.user.role === 'owner'
        ? '/admin/ganti-password?wajib_ganti=1'
        : '/akun/profil?wajib_ganti=1',
    );
  }

  if (isStaff) {
    const staffDestination = sanitizeRedirectPath(rawNext, '/admin');
    redirect(staffDestination.startsWith('/admin') ? staffDestination : '/admin');
  }

  const destination = sanitizeRedirectPath(rawNext, '/');
  redirect(destination);
}

export async function logoutAction(): Promise<void> {
  const token = await readSessionCookie();
  if (token) {
    await revokeSessionByToken(token);
  }
  await clearSessionCookie();
  redirect('/masuk');
}

export async function changePasswordAction(
  _prevState: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const user = await requireAuth({ allowMustChangePassword: true });
    const meta = await getRequestMetadata();
    const result = await changeOwnPassword(
      user,
      {
        currentPassword: String(formData.get('currentPassword') ?? ''),
        newPassword: String(formData.get('newPassword') ?? ''),
        confirmNewPassword: String(formData.get('confirmNewPassword') ?? ''),
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
    }

    await setSessionCookie(result.session.rawToken, result.session.expiresAt);
    revalidatePath('/akun/profil');
    revalidatePath('/admin/ganti-password');
    revalidatePath('/admin/akun');
    return { ok: true, message: 'Password berhasil diperbarui.' };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function updateOwnProfileAction(
  _prevState: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const user = await requireAuth();
    const meta = await getRequestMetadata();
    const result = await updateOwnProfile(
      user,
      {
        name: String(formData.get('name') ?? ''),
        address: String(formData.get('address') ?? ''),
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
    }

    revalidatePath('/akun/profil');
    return { ok: true, message: 'Profil berhasil diperbarui.' };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function adminResetCustomerPasswordAction(
  _prevState: AdminResetActionState | undefined,
  formData: FormData,
): Promise<AdminResetActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();
    const result = await adminResetCustomerPassword(
      actor,
      {
        customerId: String(formData.get('customerId') ?? ''),
        reason: String(formData.get('reason') ?? ''),
      },
      meta,
    );

    if (!result.ok) {
      return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
    }

    revalidatePath('/admin/pelanggan');
    return {
      ok: true,
      message:
        'Password sementara berhasil dibuat. Salin sekarang karena hanya ditampilkan sekali.',
      temporaryPassword: result.temporaryPassword,
      customerName: result.customer.name,
      customerPhone: result.customer.phone,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}
