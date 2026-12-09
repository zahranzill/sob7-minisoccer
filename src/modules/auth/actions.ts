'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { logger } from '@/lib/logger';
import { getRequestMetadata } from '@/lib/request-meta';
import { sanitizeRedirectPath } from '@/lib/redirect';
import { isAuthError, requireAuth, requireRole } from './guards';
import {
  adminDeleteCustomerAccount,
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

export interface AdminDeleteCustomerActionState extends ActionState {
  deletedCustomerId?: string;
  deletedCustomerName?: string;
}

function isNextRouterSignal(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('digest' in error)) {
    return false;
  }
  const digest = (error as { digest?: unknown }).digest;
  return (
    typeof digest === 'string' &&
    (digest.startsWith('NEXT_REDIRECT') || digest.startsWith('NEXT_HTTP_ERROR_FALLBACK'))
  );
}

function mapAuthActionError(error: unknown, contextLabel: string): ActionState {
  logger.error({ err: error, context: contextLabel }, 'Auth server action failed');

  const errObj = error as { code?: unknown; message?: unknown } | null;
  const code = typeof errObj?.code === 'string' ? errObj.code : '';
  const message =
    error instanceof Error
      ? error.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : '';

  if (
    message.includes('Invalid environment variables') ||
    message.includes('SESSION_SECRET wajib diganti')
  ) {
    return {
      ok: false,
      error:
        'Konfigurasi server belum lengkap. Pastikan DATABASE_URL dan SESSION_SECRET sudah diatur untuk lingkungan production.',
    };
  }

  if (code === '42P01') {
    return {
      ok: false,
      error: 'Tabel database belum tersedia. Jalankan migrasi dan seed database terlebih dahulu.',
    };
  }

  if (code === '28P01' || code === '28000' || code === '42501') {
    return {
      ok: false,
      error: 'Koneksi atau izin akses database ditolak. Periksa kredensial dan role PostgreSQL.',
    };
  }

  if (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ETIMEDOUT' ||
    code === 'EAI_AGAIN' ||
    code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    /timeout|connection terminated|connect econnrefused|certificate|ssl/i.test(message)
  ) {
    return {
      ok: false,
      error:
        'Tidak dapat terhubung ke server database. Periksa DATABASE_URL dan pengaturan SSL database.',
    };
  }

  return {
    ok: false,
    error: 'Terjadi kesalahan pada server saat memproses permintaan. Silakan coba lagi.',
  };
}

export async function registerAction(
  _prevState: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let redirectTarget: string;
  try {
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
    redirectTarget = sanitizeRedirectPath(String(formData.get('next') ?? ''), '/');
  } catch (error) {
    if (isNextRouterSignal(error)) {
      throw error;
    }
    return mapAuthActionError(error, 'registerAction');
  }

  redirect(redirectTarget);
}

export async function loginAction(
  _prevState: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let redirectTarget: string;
  try {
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
      redirectTarget =
        result.user.role === 'owner'
          ? '/admin/ganti-password?wajib_ganti=1'
          : '/akun/profil?wajib_ganti=1';
    } else if (isStaff) {
      const staffDestination = sanitizeRedirectPath(rawNext, '/admin');
      redirectTarget = staffDestination.startsWith('/admin') ? staffDestination : '/admin';
    } else {
      redirectTarget = sanitizeRedirectPath(rawNext, '/');
    }
  } catch (error) {
    if (isNextRouterSignal(error)) {
      throw error;
    }
    return mapAuthActionError(error, 'loginAction');
  }

  redirect(redirectTarget);
}

export async function logoutAction(): Promise<void> {
  try {
    const token = await readSessionCookie();
    if (token) {
      await revokeSessionByToken(token);
    }
    await clearSessionCookie();
  } catch (error) {
    logger.error({ err: error, context: 'logoutAction' }, 'Failed to revoke session cleanly');
  }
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
    if (isNextRouterSignal(error)) {
      throw error;
    }
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    return mapAuthActionError(error, 'changePasswordAction');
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
    if (isNextRouterSignal(error)) {
      throw error;
    }
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    return mapAuthActionError(error, 'updateOwnProfileAction');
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
    if (isNextRouterSignal(error)) {
      throw error;
    }
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    return mapAuthActionError(error, 'adminResetCustomerPasswordAction');
  }
}

export async function adminDeleteCustomerAction(
  _prevState: AdminDeleteCustomerActionState | undefined,
  formData: FormData,
): Promise<AdminDeleteCustomerActionState> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();
    const customerId = String(formData.get('customerId') ?? '').trim();
    const result = await adminDeleteCustomerAccount(actor, { customerId }, meta);

    if (!result.ok) {
      return { ok: false, error: result.error, fieldErrors: result.fieldErrors };
    }

    revalidatePath('/admin/pelanggan');
    revalidatePath(`/admin/pelanggan/${encodeURIComponent(result.deletedCustomer.id)}`);
    revalidatePath('/admin');
    revalidatePath('/admin/booking');
    return {
      ok: true,
      deletedCustomerId: result.deletedCustomer.id,
      deletedCustomerName: result.deletedCustomer.name,
      message: `Akun pelanggan "${result.deletedCustomer.name}" berhasil dihapus.`,
    };
  } catch (error) {
    if (isNextRouterSignal(error)) {
      throw error;
    }
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    return mapAuthActionError(error, 'adminDeleteCustomerAction');
  }
}
