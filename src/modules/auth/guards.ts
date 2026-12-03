import { redirect } from 'next/navigation';
import type { UserRole } from '@/db/types';
import { sanitizeRedirectPath } from '@/lib/redirect';
import { findSessionUserByToken, readSessionCookie, type AuthUser } from './session';

export type AuthErrorCode =
  'UNAUTHORIZED' | 'FORBIDDEN' | 'PASSWORD_CHANGE_REQUIRED' | 'RATE_LIMITED';

export class AuthError extends Error {
  readonly code: AuthErrorCode;
  readonly statusCode: number;

  constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.statusCode = code === 'UNAUTHORIZED' ? 401 : code === 'RATE_LIMITED' ? 429 : 403;
  }
}

export function isAuthError(error: unknown): error is AuthError {
  return error instanceof AuthError;
}

export interface GuardOptions {
  allowMustChangePassword?: boolean;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const token = await readSessionCookie();
  if (!token) {
    return null;
  }
  return findSessionUserByToken(token);
}

/**
 * Memastikan request terautentikasi (untuk Server Actions & Route Handlers).
 */
export async function requireAuth(
  options: GuardOptions = {},
  resolver: () => Promise<AuthUser | null> = getCurrentUser,
): Promise<AuthUser> {
  const user = await resolver();
  if (!user) {
    throw new AuthError('UNAUTHORIZED', 'Silakan masuk terlebih dahulu.');
  }
  if (user.mustChangePassword && user.role !== 'admin' && !options.allowMustChangePassword) {
    throw new AuthError(
      'PASSWORD_CHANGE_REQUIRED',
      'Anda wajib mengganti password terlebih dahulu di halaman profil.',
    );
  }
  return user;
}

/**
 * Memastikan pengguna memiliki salah satu peran yang diizinkan (untuk Server Actions & Route Handlers).
 */
export async function requireRole(
  allowedRoles: UserRole[],
  options: GuardOptions = {},
  resolver: () => Promise<AuthUser | null> = getCurrentUser,
): Promise<AuthUser> {
  const user = await requireAuth(options, resolver);
  if (!allowedRoles.includes(user.role)) {
    throw new AuthError('FORBIDDEN', 'Anda tidak memiliki izin untuk mengakses fitur ini.');
  }
  return user;
}

/**
 * Memastikan aktor adalah pemilik resource atau ber-role admin/owner.
 */
export function requireOwnership(ownerUserId: string | null, actor: AuthUser): void {
  if (actor.role === 'admin' || actor.role === 'owner') {
    return;
  }
  if (!ownerUserId || ownerUserId !== actor.id) {
    throw new AuthError('FORBIDDEN', 'Anda tidak berhak mengakses data milik pengguna lain.');
  }
}

/**
 * Guard untuk halaman Server Component: redirect ke /masuk atau /akun/profil bila diperlukan.
 */
export async function requirePageAuth(
  nextPath = '/',
  options: GuardOptions = {},
): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    const safeNext = sanitizeRedirectPath(nextPath, '/');
    redirect(`/masuk?next=${encodeURIComponent(safeNext)}`);
  }
  if (user.mustChangePassword && user.role !== 'admin' && !options.allowMustChangePassword) {
    if (user.role === 'owner') {
      redirect('/admin/ganti-password?wajib_ganti=1');
    }
    redirect('/akun/profil?wajib_ganti=1');
  }
  return user;
}

export type PageRoleCheckResult =
  { authorized: true; user: AuthUser } | { authorized: false; user: AuthUser };

/**
 * Guard peran untuk halaman Server Component (mengembalikan status authorized: false bila role ditolak).
 */
export async function requirePageRole(
  allowedRoles: UserRole[],
  nextPath = '/',
  options: GuardOptions = {},
): Promise<PageRoleCheckResult> {
  const user = await requirePageAuth(nextPath, options);
  if (!allowedRoles.includes(user.role)) {
    return { authorized: false, user };
  }
  return { authorized: true, user };
}
